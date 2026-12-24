#!/usr/bin/env bash
# This pull request together with the other open ones, against the rules on the
# base branch. Files are read out of git. Nothing from a pull request is run.
# Needs CLI, BASE_REF, NUMBER, MODE, GH_TOKEN, GITHUB_REPOSITORY, GITHUB_STEP_SUMMARY.
set -euo pipefail
MOST=50

git fetch --quiet --no-tags origin "+refs/heads/$BASE_REF:refs/contextcourt/base"
page="$(gh api -X GET "repos/$GITHUB_REPOSITORY/pulls" -f state=open -f base="$BASE_REF" \
  -f sort=updated -f direction=desc -F per_page=100 --jq '.[].number')"
others="$(grep -vx "$NUMBER" <<< "$page" || true)"
count="$(grep -c . <<< "$others" || true)"
if [ "$count" -gt "$MOST" ]; then
  echo "Checked with the $MOST pull requests updated last, of at least $count." | tee -a "$GITHUB_STEP_SUMMARY"
  others="$(head -n "$MOST" <<< "$others")"
fi

# Tried twice, because one failed request is not a reason to leave a change out.
fetch() {
  local ref="+refs/pull/$1/head:refs/contextcourt/pr-$1"
  git fetch --quiet --no-tags origin "$ref" || { sleep 2; git fetch --quiet --no-tags origin "$ref"; }
}

names=()
left=()
for n in "$NUMBER" $others; do
  if fetch "$n"; then
    names+=("pr-$n=refs/contextcourt/pr-$n")
  elif [ "$n" = "$NUMBER" ]; then
    echo "This pull request could not be fetched."
    exit 1
  else
    # Without it nothing can be called clear, and the answer says so.
    left+=(--left-out "pr-$n")
  fi
done

code=0
node "$CLI" release compose --base refs/contextcourt/base "${names[@]}" ${left[@]+"${left[@]}"} --of "pr-$NUMBER" --markdown \
  >> "$GITHUB_STEP_SUMMARY" || code=$?
node "$CLI" release compose --base refs/contextcourt/base "${names[@]}" ${left[@]+"${left[@]}"} --of "pr-$NUMBER" || true
if [ "$MODE" = report ] && [ "$code" -ge 2 ]; then exit 0; fi
exit "$code"
