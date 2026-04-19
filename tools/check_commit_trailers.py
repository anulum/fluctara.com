#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# FLUCTARA.COM — Commit trailer verifier
"""Verify commit-message hygiene for FLUCTARA.COM.

Two roles:

1. **commit-msg hook** — invoked with a single path argument (the file
   holding the pending commit message). Blocks commits that:
     * omit a `Co-Authored-By: Arcane Sapience <protoscience@anulum.li>`
       trailer;
     * include a second `Co-Authored-By: Claude …` / `Codex` / `Gemini`
       trailer (banned by the 2026-04-17 agent-name-hygiene broadcast);
     * include banned quality / slop words in the commit subject.

2. **CI auditor** — invoked with `--audit` (or `--range <spec>`). Walks
   the commit range and reports violations. Exits non-zero on any.
   Default range is `origin/main..HEAD` so it audits only the commits a
   push would actually publish.

Rule sources:
- `agentic-shared/BROADCAST_2026-04-17_agent_name_hygiene.md`
- `agentic-shared/CLAUDE_RULES.md` (Single Co-Authored-By + No Agent Names)
- `feedback_no_internal_quality_labels`
- `feedback_anti_slop_policy`
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

REQUIRED_TRAILER = "Co-Authored-By: Arcane Sapience <protoscience@anulum.li>"
REQUIRED_TRAILER_RE = re.compile(
    r"^Co-Authored-By:\s+Arcane\s+Sapience\s+<protoscience@anulum\.li>\s*$",
    re.MULTILINE,
)

# Any Co-Authored-By that is NOT the required one is banned (dual-trailer
# pattern from older Claude/Codex tooling).
ANY_TRAILER_RE = re.compile(r"^Co-Authored-By:\s+(.+?)\s*$", re.MULTILINE)

# Agent identity tokens banned in commit messages per 2026-04-17 broadcast.
BANNED_IDENTITY = [
    "Claude Opus",
    "Claude Code",
    "claude.ai",
    "noreply@anthropic.com",
    "noreply@openai.com",
    "Anthropic",
    "OpenAI",
    # Standalone "Claude" / "Codex" / "Gemini" are ambiguous — they appear
    # in legitimate prose like "claude code review". We match them only
    # when they show up in trailer-like positions or paired with a stack
    # indicator. Subject-line standalone matches still caught via
    # ANY_TRAILER_RE (which rejects any non-Arcane-Sapience trailer).
]
BANNED_IDENTITY_RE = re.compile(
    r"(" + "|".join(re.escape(w) for w in BANNED_IDENTITY) + r")"
)

# Internal quality labels + anti-slop tells. Subject-only check — bodies
# can legitimately quote these when removing them.
BANNED_SUBJECT_WORDS = [
    "elite",
    "Elite",
    "ELITE",
    "SUPERIOR",
    "Superior",
    "ETALON",
    "Etalon",
    "STRONG",  # quality label; "STRONG correlation" in docs is separately exempt
    "comprehensive",
    "Comprehensive",
    "robust",
    "Robust",
    "leveraging",
    "Leveraging",
    "world-class",
    "World-Class",
    "best-in-class",
    "Best-in-Class",
    "parity-grade",
    "Parity-Grade",
]
BANNED_SUBJECT_RE = re.compile(
    r"\b(" + "|".join(re.escape(w) for w in BANNED_SUBJECT_WORDS) + r")\b"
)

# Forward-only compliance — commits authored before the 2026-04-17
# agent-name-hygiene broadcast cannot be rewritten without destroying
# downstream refs. Twelve Codex-authored commits on
# codex/fluctara-com-parity-apr15 predate the policy and stay exempt.
HISTORICAL_EXEMPT_SHAS: frozenset[str] = frozenset(
    {
        "1cdef5f",
        "ad8fc0c",
        "d4e0844",
        "b4c251a",
        "91b16d6",
        "9595c34",
        "c83c89a",
        "e4a4026",
        "57e5836",
        "5c68c1c",
        "ff81d85",
        "0d9d7a3",
    }
)


def _message_violations(msg: str) -> list[str]:
    violations: list[str] = []

    # Required trailer presence
    if not REQUIRED_TRAILER_RE.search(msg):
        violations.append(
            f"missing required trailer: `{REQUIRED_TRAILER}`"
        )

    # No extra Co-Authored-By trailers
    trailers = ANY_TRAILER_RE.findall(msg)
    for t in trailers:
        if not t.strip().startswith("Arcane Sapience"):
            violations.append(
                f"extra Co-Authored-By trailer not permitted: `{t.strip()}`"
            )

    # Banned identity tokens anywhere in the message
    identity_hits = BANNED_IDENTITY_RE.findall(msg)
    if identity_hits:
        unique = sorted(set(identity_hits))
        violations.append(
            "banned identity token(s) in commit message: "
            + ", ".join(unique)
        )

    # Banned quality / slop words in the subject line
    subject = next((line for line in msg.splitlines() if line.strip()), "")
    subject_hits = BANNED_SUBJECT_RE.findall(subject)
    if subject_hits:
        unique = sorted(set(subject_hits))
        violations.append(
            "banned word(s) in subject: " + ", ".join(unique)
        )

    return violations


def _commit_msg_hook(path: Path) -> int:
    msg = path.read_text(encoding="utf-8")
    violations = _message_violations(msg)
    if violations:
        print("\nCommit message rejected:", file=sys.stderr)
        for v in violations:
            print(f"  - {v}", file=sys.stderr)
        print(
            "\nFix the message and retry. Required trailer:\n"
            f"  {REQUIRED_TRAILER}\n",
            file=sys.stderr,
        )
        return 1
    return 0


def _ci_audit(range_spec: str) -> int:
    try:
        sha_result = subprocess.run(
            ["git", "rev-list", range_spec],
            capture_output=True,
            text=True,
            check=True,
        )
    except subprocess.CalledProcessError as exc:
        print(f"git rev-list failed: {exc.stderr}", file=sys.stderr)
        return 2
    shas = [line.strip() for line in sha_result.stdout.splitlines() if line.strip()]
    fails: list[str] = []
    exempt_hits: list[str] = []
    for sha in shas:
        short = sha[:7]
        if short in HISTORICAL_EXEMPT_SHAS:
            exempt_hits.append(short)
            continue
        msg_result = subprocess.run(
            ["git", "log", "-1", "--format=%B", sha],
            capture_output=True,
            text=True,
            check=True,
        )
        violations = _message_violations(msg_result.stdout)
        if violations:
            fails.append(f"{short}: {'; '.join(violations)}")
    print(f"Audited {len(shas)} commits in {range_spec}")
    print(f"  Exempt (historical): {len(exempt_hits)}")
    print(f"  Violations: {len(fails)}")
    for f in fails:
        print(f"  - {f}")
    return 1 if fails else 0


def main(argv: list[str]) -> int:
    if "--help" in argv or "-h" in argv:
        print(__doc__)
        return 0
    if "--audit" in argv or "--range" in argv:
        range_spec = "origin/main..HEAD"
        if "--range" in argv:
            idx = argv.index("--range")
            if idx + 1 < len(argv):
                range_spec = argv[idx + 1]
        return _ci_audit(range_spec)
    if len(argv) >= 2:
        return _commit_msg_hook(Path(argv[1]))
    return _ci_audit("origin/main..HEAD")


if __name__ == "__main__":
    sys.exit(main(sys.argv))
