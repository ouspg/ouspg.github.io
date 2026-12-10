# Website maintenance

## Data sources

The [Peppi importer](../src/lib/peppi/catalogue.ts) selects the curriculum year that starts on 1 August in Helsinki. The course directory, pathway map and homepage figures all use `courses.json`. The importer matches prerequisites by course code, title or configured alias and records the original Peppi wording in `evidence`. Courses with no published seat limit do not contribute to the capacity estimate.

The [listings configuration](../src/lib/listings/config.ts) also accepts the `publicationAuthor` role, GitHub repository names and topics. The [importer](../src/lib/listings/model.ts) identifies duplicate works by handle or normalized DOI. It sorts by issue date, newest first, with undated works last and IDs breaking ties. If repository metadata is unavailable, tool cards use saved descriptions or, failing that, the editorial text.

## Content validation

TypeScript 7.0 checks TypeScript files. Vite+’s `tsrs` checks Astro templates using `tsconfig.astro.json`. MDX frontmatter fields must be nonempty strings; pages may also set `headingSuffix`. Unknown fields fail validation. For a new page type, extend `pageFrontmatter` and give the type its own collection, excluding those pages from the general collection.

## GitHub Pages setup

1. Merge the Astro workflows with `publish=false` in [`.github/pages.env`](../.github/pages.env). Leave the existing `gh-pages` source and domain unchanged until launch. CI still runs `vp run check` and builds whenever a listings snapshot is available. Only before launch, if `public/data/listings.json` is missing, CI reports the skipped build instead of blocking the merge.
2. Allow Actions to create and update `site-data`. This branch holds the three validated JSON files under `public/data/`; it is not the Pages source. Code releases use the committed snapshots only until `site-data` exists.
3. In Settings → Actions → General, enable “Allow GitHub Actions to create and approve pull requests.” The snapshot workflow opens PRs but does not approve or merge them. Require human review and the `checks` status check on `main`. If GitHub prompts you to approve a bot PR’s workflow run, select “Approve workflows to run.” No personal access token is required.

4. At launch, confirm a production build passes with real snapshots. Select **GitHub Actions** in Settings → Pages, keep `ouspg.org`, and allow unattended `main` deployments to the `github-pages` environment. Change the single line in `.github/pages.env` to `publish=true` and merge. That push deploys; subsequent successful refreshes deploy before the backport PR.

From the Actions tab, run **Refresh snapshots** on `main` to fetch data, or **CI** to build with saved data. Neither can publish while the switch is off. Backport PRs omit timestamp-only differences; the built JSON retains its actual retrieval times. Dependabot groups minor and patch updates by ecosystem and proposes major updates separately. No updates are auto-merged.

## Recovering an interrupted run

A successful build copies `public/data/` unchanged to `dist/data/`. Both refresh and build stage their output under `.site-work/`. Before removing a leftover staging directory, confirm neither command is running. If the target directory is missing, move `.site-work/previous/` back to `public/data/` for an interrupted refresh or `dist/` for an interrupted build. Only then remove the staging directory and retry.
