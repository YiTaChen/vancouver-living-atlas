#!/usr/bin/env bash
# Run on a trusted, isolated GPU runner. Both revisions execute build scripts.
set -euo pipefail
if [[ $# -ne 2 ]]; then
  echo 'Usage: bash tools/check-startup-commits.sh BASELINE_COMMIT CANDIDATE_COMMIT' >&2
  exit 2
fi
cd "$(git rev-parse --show-toplevel)"
baseline=$(git rev-parse --verify --end-of-options "$1^{commit}")
candidate=$(git rev-parse --verify --end-of-options "$2^{commit}")
if [[ "$baseline" == "$candidate" ]]; then
  echo 'Expected two different revisions' >&2
  exit 2
fi
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
for rev in "$baseline" "$candidate"; do
  echo "Building committed snapshot $rev"
  mkdir "$tmp/$rev"
  git archive --format=tar "$rev" | tar -xf - -C "$tmp/$rev"
  (cd "$tmp/$rev" && npm ci && npm run build:firebase)
done
# Use one harness and Chrome installation for both static snapshots.
node "$tmp/$candidate/tools/check-startup-regression.mjs" \
  --baseline "$tmp/$baseline/dist/client" --candidate "$tmp/$candidate/dist/client" \
  --pairs 5 --out "outputs/startup-$baseline-$candidate.json"
