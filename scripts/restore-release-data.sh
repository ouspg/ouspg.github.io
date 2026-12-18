#!/usr/bin/env bash
set -euo pipefail

# Backport PRs can carry an earlier retrieval date even when merged today.
retrieved_at() {
  git show "$1:$2" | node -e '
    const data = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    console.log(Date.parse(data.fetchedAt ?? data.checkedAt) || 0);
  '
}

# The branch contains validated release inputs, never executable site code.
ref=refs/heads/site-data
remote=$(git ls-remote --heads origin "$ref")
revision=none
if [[ -n "$remote" ]]; then
  git fetch --no-tags --depth=1 origin "$ref"
  revision=$(git rev-parse FETCH_HEAD)
  # Compare against the main commit the refresh used, even in a shallow checkout.
  # Comparing only the last push would lose overrides on the next code-only push.
  base=
  subject=$(git log -1 --format=%s "$revision")
  if [[ "$subject" =~ ^Validated\ site\ data\ for\ ([0-9a-f]{40})$ ]]; then
    base=${BASH_REMATCH[1]}
    if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
      git fetch --no-tags --depth=1 origin "$base"
    fi
  fi

  files=(public/data/{listings,courses,tool-metadata}.json)
  # Generations saved before the publications archive use the seed from main.
  if [[ -n "$(git ls-tree "$revision" -- public/data/publications.json)" ]]; then
    files+=(public/data/publications.json)
  else
    test -f public/data/publications.json || { echo 'Missing publications seed' >&2; exit 1; }
  fi
  for file in "${files[@]}"; do
    mode=$(git ls-tree --format='%(objectmode)' "$revision" -- "$file")
    [[ "$mode" == 100644 ]] || { echo "Missing or invalid release snapshot: $file" >&2; exit 1; }
  done
  for file in "${files[@]}"; do
    source=$revision
    pushed=$(git ls-tree --format='%(objectmode)' HEAD -- "$file")
    [[ -z "$pushed" || "$pushed" == 100644 ]] || { echo "Invalid pushed snapshot: $file" >&2; exit 1; }
    if [[ -n "$base" ]]; then
      changed=$(git diff --name-only --diff-filter=AM "$base" HEAD -- "$file")
      if [[ -n "$changed" ]]; then source=HEAD; fi
    fi
    if [[ -n "$pushed" && ( "$file" == public/data/listings.json || "$file" == public/data/courses.json ) ]]; then
      committed=$(retrieved_at HEAD "$file")
      saved=$(retrieved_at "$revision" "$file")
      if (( committed > saved )); then source=HEAD; fi
      if (( committed < saved )); then source=$revision; fi
    fi
    git restore --source="$source" --worktree -- "$file"
    echo "Using $file from $source."
  done
else
  echo 'No site-data branch yet; using the committed seed.'
fi
printf 'revision=%s\n' "$revision" >> "$GITHUB_OUTPUT"
