# Astro Starter Kit!

## Licensing

OUSPG's site code and developer documentation use the [MIT License](./LICENSE). Its original website content uses [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), including prose stored alongside code in Astro and MDX files.

For example, the [About page](./src/pages/about.mdx) contains MIT-licensed component code, original prose under CC BY-NC 4.0, and archive quotations credited under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

## Checks

Run `vp run check` locally or in CI to validate MDX frontmatter, check TypeScript and Astro components, run Vitest, and check university news for review. `vp run typecheck` checks types and frontmatter alone.

The project uses stable TypeScript 7.0 for TypeScript files. Astro templates need the content mapper API from 7.1, so the second pass uses Vite+’s bundled `tsrs` compiler with `tsconfig.astro.json`. It checks component props, template expressions, and browser scripts. Vite+’s built-in `vp check` runs its own formatter and linter.

## MDX frontmatter

Sections in `src/content/` require a `title`. Pages in `src/pages/` also require `layout` and `description`, and can supply `headingSuffix`. Each field takes a nonempty string. Both `vp run typecheck` and `vp run build` validate the MDX files and reject unknown fields.

For a new page type, extend `pageFrontmatter` in `src/lib/frontmatter.ts` with `.extend({ ... })`. Give that type its own collection in `src/content.config.ts` and exclude its matching files from the general pages glob. This keeps its extra fields specific to those pages.

## Build-time listings

The Astro build and `vp run news:check` search the University's English and Finnish news for cybersecurity headlines and OUSPG mentions. An unreviewed match fails the check with the pending count. Finnish and English translations share the English URL when the university provides one.

Run `vp run news:check --review` in a terminal to see one headline and link at a time, newest first. Press **s** to show it on Studying, **r** to approve it for a future research page, **n** to exclude it, or **q** to quit. Each choice is saved immediately to `src/data/news-review.json`. Run the same command to resume, and commit the file so CI uses your decisions. You can edit a decision or add an optional `reason` there later.

Each production build fetches the current Peppi curriculum and writes a shared snapshot to `/data/courses.json`. The course directory, pathway map, and homepage figures use this snapshot. The curriculum year starts on 1 August in Helsinki. Local development fetches on first use and shares the result until the server or module restarts.

To add a course, add its code to `courseCodes` in `src/lib/peppi/config.ts`. On each build, the importer uses the study plan or an exact Peppi code lookup to find the course. Once Peppi supplies an English title, credits, and enough information to determine its degree, it appears in the sidebar and course map. Courses without semester allocations appear in the unscheduled section. The importer resolves the Cyber Security paths for the selected year and joins semester allocations by course code. The prerequisite matcher reads English qualifications and recognizes catalogue codes, titles, and configured aliases. Each connection in the snapshot includes its supporting Peppi wording in `evidence`. A heading can qualify a list, and individual clauses can specify different requirements. External prerequisites remain visible in the course details. A failed request, invalid required record, or ambiguous plan stops the build. Missing seat limits remain unknown and are excluded from the homepage estimate.

The static build writes `/data/listings.json`. List each person once in `src/lib/listings/config.ts` with their publication or thesis roles. An optional `thesisSince` date (YYYY-MM-DD) includes thesis records from that day onward. Use the repository’s spelling, including accents and surname order. Multiple names in a category match any of those names.

Blocklist is the default for thesis contributors. Every role- and date-eligible match is included automatically unless its handle appears in that person’s `thesisHandles` in `src/data/thesis-review.json`. People with no exclusions need no entry in that file.

Only `allowlist` contributors require review. For these people, `thesisHandles` records approvals and `reviewedHandles` records exclusions. A new eligible match stops the build even if a co-supervisor already includes it. Run `vp run theses:review` to record a decision, or add `--check` for a read-only check. The separate listings baseline tracks changes to the published IDs in both modes.

Each academic source implements the query categories it supports. Sources are consulted in priority order. Matching handles or normalized DOIs identify duplicate works. Works without a common identifier stay separate. Results are sorted by issue date, newest first, with undated works last and stable IDs breaking ties.

The GitHub repository allowlist and topic list both start empty. Add repository names and topic names in the same config file. The build fetches descriptions, URLs and topics directly from the configured organization. A repository may appear in several topic lists.

When new listings arrive, run `vp run listings:update`, review the ID changes in `src/data/listings-baseline.json`, and commit them with the site. This makes the baseline available to clean CI builds. The build and the default update command reject missing entries or changes in their relative order. If only positions changed, run `vp run listings:update --review` in an interactive terminal. It shows the old and new positions and writes the reviewed order only after you confirm. Reorder review rejects additions, removals, and duplicates; intentional removals still require a reviewed baseline edit.
