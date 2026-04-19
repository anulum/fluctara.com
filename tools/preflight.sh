#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# FLUCTARA.COM — pre-push preflight
#
# Runs the SvelteKit equivalents of the `ruff / mypy / bandit / pytest`
# gate that Python repos use:
#
#   1. svelte-check          — types + a11y + unused-props
#   2. vitest                — runtime tests under serial jsdom
#   3. trailer audit         — every commit on the current branch
#                              must carry a single Arcane Sapience trailer
#
# Invoke manually before `git push`, or wire as a pre-push hook:
#
#     git config core.hooksPath .githooks
#     ln -s ../../tools/preflight.sh .githooks/pre-push
#
# Exits non-zero on any failure so the push is blocked.
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "${ROOT}"

# Colour helpers — graceful fallback when NO_COLOR is set.
if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then
	RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[0;33m'; RESET='\033[0m'
else
	RED=''; GREEN=''; YELLOW=''; RESET=''
fi

fail=0

print_step() {
	printf "%b==▶%b %s\n" "${YELLOW}" "${RESET}" "$1"
}

print_ok() {
	printf "%b ✓%b %s\n" "${GREEN}" "${RESET}" "$1"
}

print_fail() {
	printf "%b ✗%b %s\n" "${RED}" "${RESET}" "$1"
	fail=1
}

# ---- 1. svelte-check ----
print_step "svelte-check"
if node node_modules/svelte-check/dist/src/index.js --threshold error --output human > /tmp/fluctara-preflight-svelte-check.log 2>&1; then
	print_ok "svelte-check passed"
else
	print_fail "svelte-check failed — see /tmp/fluctara-preflight-svelte-check.log"
fi

# ---- 2. vitest ----
print_step "vitest (runtime suites)"
if node node_modules/vitest/dist/cli.js run --no-file-parallelism \
	src/lib/ccw/runtime \
	src/lib/stores \
	src/lib/audio \
	> /tmp/fluctara-preflight-vitest.log 2>&1; then
	print_ok "vitest passed"
else
	print_fail "vitest failed — see /tmp/fluctara-preflight-vitest.log"
fi

# ---- 3. trailer audit ----
print_step "commit trailer audit"
base="$(git merge-base origin/main HEAD 2>/dev/null || echo '')"
if [[ -z "${base}" ]]; then
	print_ok "no origin/main baseline — skipped"
else
	if python3 tools/check_commit_trailers.py --range "${base}..HEAD" \
		> /tmp/fluctara-preflight-trailers.log 2>&1; then
		print_ok "trailer audit passed"
	else
		print_fail "trailer audit failed — see /tmp/fluctara-preflight-trailers.log"
	fi
fi

if [[ "${fail}" -ne 0 ]]; then
	printf "\n%bPreflight failed — push blocked.%b\n" "${RED}" "${RESET}" >&2
	exit 1
fi

printf "\n%bPreflight passed.%b\n" "${GREEN}" "${RESET}"
