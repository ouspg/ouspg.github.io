# Astro Starter Kit!

## Checks

Run `vp run check` locally or in CI to validate MDX frontmatter, check TypeScript and Astro components, and run Vitest. `vp run typecheck` runs the same validation without the tests.

The project uses stable TypeScript 7.0 for TypeScript files. Astro templates need the content mapper API from 7.1, so the second pass uses Vite+’s bundled `tsrs` compiler with `tsconfig.astro.json`. It checks component props, template expressions, and browser scripts. Vite+’s built-in `vp check` runs its own formatter and linter.

## MDX frontmatter

Sections in `src/content/` require a `title`. Pages in `src/pages/` also require `layout` and `description`, and can supply `headingSuffix`. Each field takes a nonempty string. Both `vp run typecheck` and `vp run build` validate the MDX files and reject unknown fields.

For a new page type, extend `pageFrontmatter` in `src/lib/frontmatter.ts` with `.extend({ ... })`. Give that type its own collection in `src/content.config.ts` and exclude its matching files from the general pages glob. This keeps its extra fields specific to those pages.

## Build-time listings

The static build writes `/data/listings.json`. Configure OuluREPO names separately for publication authors, thesis instructors, first reviewers and second reviewers in `src/lib/listings/config.ts`. Use the repository’s spelling, including accents and surname order. Multiple names in a category match any of those names.

Each academic source implements the query categories it supports. Sources are consulted in priority order. Matching handles or normalized DOIs identify duplicate works. Works without a common identifier stay separate. Results are sorted by issue date, newest first, with undated works last and stable IDs breaking ties.

The GitHub repository allowlist and topic list both start empty. Add repository names and topic names in the same config file. The build fetches descriptions, URLs and topics directly from the configured organization. A repository may appear in several topic lists.

When new listings arrive, run `vp run listings:update`, review the ID changes in `src/data/listings-baseline.json`, and commit them with the site. This makes the baseline available to clean CI builds. Both the build and the update command reject missing entries or changes in their relative order. An intentional removal or reordering requires a reviewed edit to the baseline.
