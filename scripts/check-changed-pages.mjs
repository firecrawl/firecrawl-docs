#!/usr/bin/env node
// Checks only the pages a pull request adds or edits: internal and external
// links, the syntax of python, JavaScript/TypeScript, JSON and shell code
// samples, and the Vale style rules in .vale/ when the vale binary is on PATH. Run from the repository root with the changed paths as arguments:
//
//   node scripts/check-changed-pages.mjs features/scrape.mdx sdks/python.mdx
//
// Samples are parsed, never executed, so the check needs no API key and costs
// no credits. A sample that is intentionally partial opts out with the MDX
// comment {/* check-samples: skip */} on the line directly above its fence.
//
// External links fail only on 404, 410 or a host that does not resolve. Other
// statuses (403, 429, 5xx, timeouts) are printed as warnings, because many
// sites refuse requests from CI runners while working for readers.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const localeDir = /^(es|fr|ja|pt-BR|zh)\/|^snippets\/(es|fr|ja|pt-BR|zh)\//;
const files = process.argv
  .slice(2)
  .map((f) => f.replace(/^\.\//, ""))
  .filter((f) => /\.mdx?$/.test(f) && !localeDir.test(f) && existsSync(f));

if (files.length === 0) {
  console.log("No English pages changed.");
  process.exit(0);
}

const errors = [];
const warnings = [];
const error = (file, line, msg) => errors.push({ file, line, msg });
const warn = (file, line, msg) => warnings.push({ file, line, msg });

const redirects = JSON.parse(readFileSync("docs.json", "utf8")).redirects ?? [];
const redirectPatterns = redirects.map(({ source }) => {
  const pattern = source
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\/:[A-Za-z]+\*/g, "(?:/.*)?")
    .replace(/:[A-Za-z]+/g, "[^/]+");
  return new RegExp(`^${pattern}/?$`);
});

const skipHosts = new Set([
  "x.com",
  "twitter.com",
  "www.linkedin.com",
  "linkedin.com",
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "example.com",
  "www.example.com",
]);

// Splits a page into prose lines (code removed) and fenced code blocks.
function parse(text) {
  const lines = text.split("\n");
  const prose = [];
  const blocks = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const open = line.match(/^(\s*)(`{3,}|~{3,})\s*([^\s`{]*)/);
    if (!fence && open) {
      const prev = lines.slice(Math.max(0, i - 2), i).join("\n");
      fence = {
        marker: open[2],
        indent: open[1].length,
        lang: open[3].toLowerCase(),
        start: i + 1,
        body: [],
        skip: /check-samples:\s*skip/.test(prev),
      };
      prose.push("");
      continue;
    }
    if (fence) {
      if (line.trim().startsWith(fence.marker) && line.trim().replace(/[`~]/g, "") === "") {
        blocks.push(fence);
        fence = null;
      } else {
        fence.body.push(line.slice(Math.min(fence.indent, line.length - line.trimStart().length)));
      }
      prose.push("");
      continue;
    }
    prose.push(line.replace(/`[^`]*`/g, (m) => " ".repeat(m.length)));
  }
  return { prose, blocks };
}

function extractLinks(prose) {
  const links = [];
  const patterns = [
    /\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g,
    /\b(?:href|src)\s*=\s*["']([^"']+)["']/g,
    /\b(?:href|src)\s*=\s*\{\s*["'`]([^"'`$]+)["'`]\s*\}/g,
  ];
  prose.forEach((line, i) => {
    for (const re of patterns) {
      for (const m of line.matchAll(re)) links.push({ target: m[1], line: i + 1 });
    }
  });
  return links;
}

// Routes Mintlify generates at build time, with no source file in the repo.
const generatedRoutes = new Set(["", "llms.txt", "llms-full.txt", "sitemap.xml", "robots.txt", "mcp"]);

function resolvesInternally(target, file) {
  let p = target.split("#")[0].split("?")[0];
  if (p === "" || generatedRoutes.has(p.replace(/^\/+|\/+$/g, ""))) return true;
  try {
    p = decodeURI(p);
  } catch {}
  const abs = p.startsWith("/") ? p.slice(1) : path.join(path.dirname(file), p);
  const clean = abs.replace(/\/$/, "").replace(/\.md$/, "");
  const candidates = [abs, clean, `${clean}.mdx`, `${clean}.md`, `${clean}/index.mdx`];
  if (candidates.some((c) => c && existsSync(c) && statSync(c).isFile())) return true;
  const route = `/${clean}`;
  return redirectPatterns.some((re) => re.test(route));
}

// Component props such as src="docs-introduction" are attribution ids, not paths.
function isPathLike(target) {
  return /^(\/|\.\.?\/)/.test(target) || /\.[a-z0-9]{2,5}([#?].*)?$/i.test(target);
}

const externalSeen = new Map();
function queueExternal(url, file, line) {
  if (/YOUR_|\{|<|\$|\.\.\./.test(url)) return;
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    error(file, line, `malformed URL: ${url}`);
    return;
  }
  if (skipHosts.has(host) || host.endsWith(".local")) return;
  if (!externalSeen.has(url)) externalSeen.set(url, []);
  externalSeen.get(url).push({ file, line });
}

async function fetchStatus(url) {
  const headers = {
    "user-agent": "Mozilla/5.0 (compatible; firecrawl-docs-link-check; +https://docs.firecrawl.dev)",
    accept: "text/html,application/json;q=0.9,*/*;q=0.8",
  };
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const method of ["HEAD", "GET"]) {
      try {
        const res = await fetch(url, { method, headers, redirect: "follow", signal: AbortSignal.timeout(15000) });
        if (method === "GET") res.body?.cancel();
        if (res.ok) return { ok: true, status: res.status };
        last = { ok: false, status: res.status };
        if (method === "HEAD" && [403, 404, 405, 501].includes(res.status)) continue;
        if (res.status === 404 || res.status === 410) return last;
        break;
      } catch (e) {
        const code = e?.cause?.code;
        if (code === "ENOTFOUND") return { ok: false, status: "ENOTFOUND" };
        last = { ok: false, status: code ?? e.name };
        break;
      }
    }
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
  return last;
}

async function checkExternal() {
  const urls = [...externalSeen.keys()];
  let i = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (i < urls.length) {
        const url = urls[i++];
        const res = await fetchStatus(url);
        if (res.ok) continue;
        const fatal = res.status === 404 || res.status === 410 || res.status === "ENOTFOUND";
        for (const { file, line } of externalSeen.get(url)) {
          (fatal ? error : warn)(file, line, `external link returned ${res.status}: ${url}`);
        }
      }
    }),
  );
}

const sampleLangs = {
  python: "python",
  py: "python",
  javascript: "js",
  js: "js",
  node: "js",
  jsx: "jsx",
  typescript: "ts",
  ts: "ts",
  tsx: "tsx",
  json: "json",
  bash: "shell",
  sh: "shell",
  shell: "shell",
  zsh: "shell",
};

let ts;
function loadTypeScript() {
  if (ts !== undefined) return ts;
  const roots = [process.cwd(), process.env.TS_ROOT].filter(Boolean);
  for (const root of roots) {
    try {
      ts = createRequire(path.join(root, "noop.js"))("typescript");
      return ts;
    } catch {}
  }
  ts = null;
  return ts;
}

function transpileDiagnostics(typescript, code, ext) {
  const out = typescript.transpileModule(code, {
    fileName: `sample.${ext}`,
    reportDiagnostics: true,
    compilerOptions: { target: typescript.ScriptTarget.ESNext, module: typescript.ModuleKind.ESNext, jsx: typescript.JsxEmit.Preserve },
  });
  return out.diagnostics ?? [];
}

// Tries the sample as TypeScript, then with JSX, then, for a printed response
// such as { success: true, data: [ ... ] }, as an object literal.
function parseScript(typescript, code) {
  const first = transpileDiagnostics(typescript, code, "ts");
  if (first.length === 0 || transpileDiagnostics(typescript, code, "tsx").length === 0) return [];
  if (/^\s*[[{]/.test(code)) {
    const literal = code.replace(/^\s*\.\.\.,?\s*$/gm, "").replace(/\[Object\]|\[Array\]/g, "null");
    if (transpileDiagnostics(typescript, `(${literal})`, "ts").length === 0) return [];
  }
  return first;
}

function checkSamples(file, blocks) {
  const pythonBlocks = [];
  for (const block of blocks) {
    const kind = sampleLangs[block.lang];
    if (!kind || block.skip) continue;
    const code = block.body.join("\n");
    if (code.trim() === "") continue;
    const where = (line) => block.start + line;
    if (kind === "python") {
      pythonBlocks.push({ code, start: block.start });
    } else if (kind === "json") {
      if (/\/\/|\/\*|\.\.\.|…|" \| "/.test(code)) continue;
      try {
        JSON.parse(code);
      } catch (e) {
        try {
          JSON.parse(`{${code}}`);
        } catch {
          error(file, where(1), `JSON sample does not parse: ${e.message}`);
        }
      }
    } else if (kind === "shell") {
      try {
        const shell = code.replace(/<[A-Za-z][\w .:/|-]*>/g, "PLACEHOLDER");
        execFileSync("bash", ["-n"], { input: shell, stdio: ["pipe", "pipe", "pipe"] });
      } catch (e) {
        const msg = String(e.stderr).trim().split("\n")[0].replace(/^bash: /, "");
        const m = msg.match(/line (\d+)/);
        error(file, where(m ? Number(m[1]) : 1), `shell sample has a syntax error: ${msg}`);
      }
    } else {
      const typescript = loadTypeScript();
      if (!typescript) {
        warn(file, where(1), "typescript is not installed, JavaScript and TypeScript samples were not parsed");
        continue;
      }
      const diagnostics = parseScript(typescript, code);
      for (const d of diagnostics) {
        const { line } = d.file ? d.file.getLineAndCharacterOfPosition(d.start ?? 0) : { line: 0 };
        error(file, where(line + 1), `${block.lang} sample has a syntax error: ${typescript.flattenDiagnosticMessageText(d.messageText, " ")}`);
      }
    }
  }
  if (pythonBlocks.length === 0) return;
  const script = `
import ast, json, sys, warnings
warnings.simplefilter("ignore")
for b in json.load(sys.stdin):
    try:
        ast.parse(b["code"])
    except SyntaxError as e:
        print(json.dumps({"line": b["start"] + (e.lineno or 1), "msg": e.msg}))
`;
  const out = execFileSync("python3", ["-c", script], { input: JSON.stringify(pythonBlocks) }).toString();
  for (const row of out.trim().split("\n").filter(Boolean)) {
    const { line, msg } = JSON.parse(row);
    error(file, line, `python sample has a syntax error: ${msg}`);
  }
}

for (const file of files) {
  const { prose, blocks } = parse(readFileSync(file, "utf8"));
  for (const { target, line } of extractLinks(prose)) {
    if (/^(mailto|tel|javascript|data):/.test(target) || target.startsWith("#")) continue;
    if (/^https?:\/\//.test(target)) {
      if (/^https?:\/\/docs\.firecrawl\.dev(\/|$)/.test(target)) {
        const internal = target.replace(/^https?:\/\/docs\.firecrawl\.dev/, "") || "/";
        if (!resolvesInternally(internal, file)) error(file, line, `docs link points to a page that does not exist: ${target}`);
      } else {
        queueExternal(target, file, line);
      }
    } else if (!/^[a-z]+:/.test(target) && isPathLike(target) && !resolvesInternally(target, file)) {
      error(file, line, `internal link points to a page or file that does not exist: ${target}`);
    }
  }
  checkSamples(file, blocks);
}

await checkExternal();

function checkStyle() {
  const pages = files.filter((f) => statSync(f).size > 0);
  let out;
  try {
    out = execFileSync("vale", ["--output=JSON", "--no-exit", ...pages], { maxBuffer: 64 * 1024 * 1024 }).toString();
  } catch (e) {
    if (e.code === "ENOENT") {
      console.log("vale is not installed, style rules were not checked.");
      return;
    }
    throw e;
  }
  for (const [file, alerts] of Object.entries(JSON.parse(out || "{}"))) {
    for (const a of alerts) {
      const report = a.Severity === "error" ? error : warn;
      report(file, a.Line, `${a.Message} (${a.Check})`);
    }
  }
}

checkStyle();

const annotate = process.env.GITHUB_ACTIONS === "true";
for (const w of warnings) {
  console.log(annotate ? `::warning file=${w.file},line=${w.line}::${w.msg}` : `warning: ${w.file}:${w.line} ${w.msg}`);
}
for (const e of errors) {
  console.log(annotate ? `::error file=${e.file},line=${e.line}::${e.msg}` : `error: ${e.file}:${e.line} ${e.msg}`);
}
console.log(`Checked ${files.length} page(s), ${externalSeen.size} external link(s): ${errors.length} error(s), ${warnings.length} warning(s).`);
process.exit(errors.length ? 1 : 0);
