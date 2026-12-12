# Firecrawl Docs

Documentation for Firecrawl.

## Guidelines

1. **Do not modify localized files** - When making changes, do not touch localized/translated files. This includes:
   - Files with locale suffixes (e.g., `*.de.mdx`, `*.es.json`)
   - Files in locale-specific directories (e.g., `/[locale]/`, `/en/`, `/de/`, `/es/`)
   - Translation/dictionary JSON files
   - Any i18n-related content files

   Only modify the base/source files. Translations are managed separately.

2. **Never hand-type a data provider's price** - Write `{providerCost["provider/capability"]}` (or `providerCredits` for arithmetic) after importing both from `/snippets/generated/provider-facts.mdx`, then run `node scripts/provider-facts.mjs` to add the key (it reads every English page in the working tree, new ones included). The snippet is generated from the public catalogue facts and refreshed daily by the Refresh provider facts workflow. CI runs provider-facts-lint, which fails a new provider name next to a credit amount or plan claim; `provider-facts-lint.baseline.json` holds the existing ones and only shrinks.
