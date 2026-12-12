# Firecrawl Docs 🔥

Welcome to the Firecrawl documentation repository! This repo contains the source files for [docs.firecrawl.dev](https://docs.firecrawl.dev), powered by [Mintlify](https://mintlify.com/).

## About Firecrawl

Firecrawl is the knowledge infrastructure to make your agents smarter. It connects your agents to the web, and to Alexandria, our library of everything else. On the web, your agent can search, read any page and act on it. In Alexandria, it calls data providers for company filings, court records, research papers and more, and gets the answer from the source. It's one account and one key, and it works in the tools you already use.

## Getting Started

To get started with the Firecrawl documentation, follow the steps below:

### Prerequisites

- Node.js LTS (version 19 or higher). **Node 25+ is not supported** by the Mintlify CLI (see [mintlify/starter#116](https://github.com/mintlify/starter/issues/116)). If you're on Node 25+, please use an [LTS version](https://nodejs.org/en/about/previous-releases#looking-for-the-latest-release-of-a-version-branch) of Node.js.


### Installation

1. Install the Mintlify CLI globally:

   ```bash
   npm i -g mint
   ```

2. Clone this repository and navigate to the directory:

   ```bash
   git clone https://github.com/firecrawl/firecrawl-docs.git
   cd firecrawl-docs
   ```

3. Start the Mintlify development server:

   ```bash
   mint dev
   ```

   > Note: the CLI was renamed from `mintlify` to `mint`. The old `mintlify dev` command is deprecated.

4. Open your web browser and visit [http://localhost:3000](http://localhost:3000) to see a local preview of the documentation.

## Page review dates

The most visited pages carry a `last-reviewed` date in their frontmatter, for example `last-reviewed: "2026-12-07"`. It records when someone last checked the whole page against the product: parameters, defaults, examples and links. It is not shown on the page. Mintlify's own last-modified date tracks commits, so a typo fix moves it even when nobody checked the content.

Update `last-reviewed` to the current date when you have verified a page end to end, not for every edit. The first values were set from each page's last commit on 2026-12-10.

## Contributing

We welcome contributions to improve the Firecrawl documentation! If you find any issues or want to suggest enhancements, please open an issue or submit a pull request to this repository.

When contributing, please follow these guidelines:

- Keep the documentation clear, concise, and easy to understand.
- Use proper formatting and adhere to the existing document structure.
- Test your changes locally before submitting a pull request.

## Pull request checks

Every pull request runs `scripts/check-changed-pages.mjs` on the English pages it adds or edits. It checks internal and external links, parses the Python, JavaScript, TypeScript, JSON and shell samples, and applies the Vale rules in `.vale/`. Run it locally with the paths you changed:

```bash
node scripts/check-changed-pages.mjs features/scrape.mdx
```

Install `typescript` to parse JavaScript and TypeScript samples, and `vale` to run the style rules; the script skips each one when it is missing. A sample that is deliberately partial can opt out with `{/* check-samples: skip */}` on the line directly above its code fence.

## Contact

If you have any questions or need further assistance, please reach out to us at [help@firecrawl.dev](mailto:help@firecrawl.dev).

Happy building with Firecrawl! 🔥
