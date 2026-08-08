#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Product frontend build + deploy to app.fluctara.com
#
# One vetted command for the otherwise-manual build+rsync. Its purpose is to make
# frontend/backend drift impossible: it refuses to deploy a build that is missing
# any route the backend links to from transactional email (verify-email,
# reset-password, unsubscribe, mail/preferences). On 2026-06-29 the live frontend
# was 3 days behind and lacked /verify-email, so real verification links 404'd —
# this guard would have aborted that deploy.
set -euo pipefail

API_BASE="${NEXT_PUBLIC_API_BASE:-https://api.fluctara.com}"
APP_URL="${FLUCTARA_APP_URL:-https://app.fluctara.com}"
HOST="${FLUCTARA_FRONTEND_HOST:-root@46.62.242.10}"
SSH_KEY="${FLUCTARA_SSH_KEY:-$HOME/.ssh/id_ed25519_hetzner}"
TARGET="${FLUCTARA_FRONTEND_DIR:-/opt/fluctara-next}"

# Routes the backend references in transactional email or core navigation.
# Keep in sync with the backend's email templates: a missing route here is a
# drift bug that breaks real users, so the deploy aborts rather than ships it.
REQUIRED_ROUTES=(verify-email reset-password unsubscribe mail/preferences login membership session)

cd "$(dirname "$0")"
SSH="ssh -i ${SSH_KEY} -o BatchMode=yes -o ConnectTimeout=15"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

echo "==> Build (NEXT_PUBLIC_API_BASE=${API_BASE})"
NEXT_PUBLIC_API_BASE="${API_BASE}" pnpm run build

echo "==> Guard: every backend-linked route is present in out/"
missing=0
for r in "${REQUIRED_ROUTES[@]}"; do
    if [ -e "out/${r}.html" ] || [ -e "out/${r}/index.html" ] || [ -d "out/${r}" ]; then
        echo "    ok: /${r}"
    else
        echo "    MISSING: /${r}" >&2
        missing=1
    fi
done
[ "${missing}" -eq 0 ] || {
    echo "ABORT: build is missing routes the backend links to — fix before deploying." >&2
    exit 1
}

echo "==> Guard: production API base is baked into the bundle"
grep -rq "${API_BASE}" out/_next/static/ || {
    echo "ABORT: ${API_BASE} not found in build output." >&2
    exit 1
}

echo "==> Backup current live frontend"
${SSH} "${HOST}" "tar czf /var/backups/fluctara/frontend-${STAMP}.tgz -C '$(dirname "${TARGET}")' '$(basename "${TARGET}")'" || true

echo "==> rsync out/ -> ${HOST}:${TARGET}/"
# Next.js can inherit a restrictive local umask (700 directories, 600 files).
# Normalize the public static tree explicitly so the unprivileged nginx worker
# can traverse directories and read assets after every deployment.
rsync -a --chmod=D755,F644 --delete -e "${SSH}" out/ "${HOST}:${TARGET}/"

echo "==> Verify the live site serves every required route (200, not the soft-404 page)"
fail=0
for r in "${REQUIRED_ROUTES[@]}"; do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 12 "${APP_URL}/${r}")"
    title="$(curl -s --max-time 12 "${APP_URL}/${r}" | grep -oiE '<title>[^<]*</title>' | head -1 || true)"
    if [ "${code}" = "200" ] && ! printf '%s' "${title}" | grep -qi "could not be found"; then
        echo "    ok: /${r} (${code})"
    else
        echo "    FAIL: /${r} (${code} ${title})" >&2
        fail=1
    fi
done
[ "${fail}" -eq 0 ] || {
    echo "DEPLOY VERIFICATION FAILED. Rollback:" >&2
    echo "  ${SSH} ${HOST} \"tar xzf /var/backups/fluctara/frontend-${STAMP}.tgz -C $(dirname "${TARGET}")\"" >&2
    exit 1
}

echo "==> Frontend deployed and verified (${STAMP}). Rollback backup: frontend-${STAMP}.tgz"
