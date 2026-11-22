#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Prove the secret scan fails on a planted secret, inside and outside tests/
#
# Usage: scripts/secret-scan-negative-control.sh <gitleaks binary> <config>
# Builds a throw-away repository and commits values generated now (never stored in this repository): a GitHub
# token shape at the top level, under tests/ and in a colocated src/*.test.ts file, and a generic key under src/.
# Fails unless the scan with <config> reports the three tokens as github-pat and the key as generic-api-key, so
# neither test-path exception of the generic heuristic hides a provider token or reaches other source files.
set -euo pipefail

scanner=${1:?usage: secret-scan-negative-control.sh <gitleaks binary> <config>}
config=${2:?usage: secret-scan-negative-control.sh <gitleaks binary> <config>}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

git -C "$work" init -q
git -C "$work" config user.email negative-control@example.invalid
git -C "$work" config user.name "secret scan negative control"
mkdir "$work/tests" "$work/src"
# Values from the digits 1-9 and the consonants other than h, m, p, x and y, in both cases (41 symbols): none of the
# generic rule's stop-words can form from them (a hit on one drops the finding), and the entropy stays far above
# both rules' floors on every run (a hex value falls under the generic floor of 3.5 about once in twenty).
random_value() {
  openssl rand -base64 192 | tr -dc '1-9bcdfgjklnqrstvwzBCDFGJKLNQRSTVWZ' | cut -c "1-$1"
}
token_top=$(random_value 36)
token_tests=$(random_value 36)
token_colocated=$(random_value 36)
generic_key=$(random_value 40)
for value in "$token_top" "$token_tests" "$token_colocated"; do
  [ "${#value}" -eq 36 ] || { echo "negative control: a generated token is not 36 characters" >&2; exit 1; }
done
[ "${#generic_key}" -eq 40 ] || { echo "negative control: the generated key is not 40 characters" >&2; exit 1; }
printf 'GITHUB_TOKEN=ghp_%s\n' "$token_top" > "$work/planted.env"
printf 'export const token = "ghp_%s";\n' "$token_tests" > "$work/tests/planted.ts"
printf 'export const token = "ghp_%s";\n' "$token_colocated" > "$work/src/planted.test.ts"
printf 'export const clientApiKey = "%s";\n' "$generic_key" > "$work/src/planted.ts"
git -C "$work" add planted.env tests/planted.ts src/planted.test.ts src/planted.ts
git -C "$work" commit -q -m "planted tokens"

status=0
"$scanner" git --no-banner --redact --exit-code 1 --config "$config" \
  --report-format json --report-path "$work/report.json" "$work" > /dev/null 2>&1 || status=$?
if [ "$status" -ne 1 ]; then
  echo "negative control: the scan exited $status on planted tokens (expected 1)" >&2
  exit 1
fi
for expected in planted.env:github-pat tests/planted.ts:github-pat src/planted.test.ts:github-pat src/planted.ts:generic-api-key; do
  if ! python3 -c 'import json, sys
rows = json.load(open(sys.argv[1]))
file, rule = sys.argv[2].rsplit(":", 1)
sys.exit(0 if any(r["File"] == file and r["RuleID"] == rule for r in rows) else 1)' \
    "$work/report.json" "$expected"; then
    echo "negative control: expected finding ${expected} was not reported" >&2
    exit 1
  fi
done
echo "negative control: the planted tokens and the planted key failed the scan as expected"
