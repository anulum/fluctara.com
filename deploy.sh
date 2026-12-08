#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Verified atomic frontend release deployment to app.fluctara.com.
# Requires FLUCTARA_RELEASE_SHA (full green-CI commit ID) and TMPDIR (existing
# scratch directory on a separate persistent local volume).
set -euo pipefail

release_scratch_root() {
  local scratch source device filesystem root_source root_device
  if [[ "${TMPDIR:-}" != /* ]] || ! scratch="$(realpath -e -- "${TMPDIR}")" \
    || [[ ! -d "${scratch}" ]]; then
    echo "ABORT: TMPDIR must name an existing absolute release scratch directory." >&2
    return 1
  fi

  if ! read -r source device filesystem < <(findmnt -nro SOURCE,MAJ:MIN,FSTYPE -T "${scratch}") \
    || ! read -r root_source root_device < <(findmnt -nro SOURCE,MAJ:MIN -T /); then
    echo "ABORT: could not identify the TMPDIR and root filesystems with findmnt." >&2
    return 1
  fi
  # Btrfs subvolumes can have different device IDs on the same root filesystem.
  if [[ "${device}" == "${root_device}" || "${source%%\[*}" == "${root_source%%\[*}" ]]; then
    echo "ABORT: TMPDIR must be on a separate work volume from the root filesystem." >&2
    return 1
  fi
  case "${filesystem}" in
    ext2|ext3|ext4|xfs|btrfs|f2fs|zfs) ;;
    *)
      echo "ABORT: TMPDIR must be on a persistent local filesystem." >&2
      return 1
      ;;
  esac
  if [[ ! -w "${scratch}" || ! -x "${scratch}" ]]; then
    echo "ABORT: TMPDIR must be writable and searchable." >&2
    return 1
  fi
  printf '%s\n' "${scratch}"
}

cd "$(dirname "$0")"
release_sha="${FLUCTARA_RELEASE_SHA:-}"
if [[ ! "${release_sha}" =~ ^[0-9a-f]{40}$ ]]; then
    echo "ABORT: FLUCTARA_RELEASE_SHA must be a full lowercase 40-character commit SHA." >&2
    exit 1
fi
if [[ "$(git symbolic-ref --quiet --short HEAD)" != main ]] \
    || [[ -n "$(git status --porcelain --untracked-files=all)" ]]; then
    echo "ABORT: deployment checkout must be clean and on main." >&2
    exit 1
fi
if [[ "$(git rev-parse HEAD)" != "${release_sha}" ]]; then
    echo "ABORT: checkout HEAD differs from FLUCTARA_RELEASE_SHA." >&2
    exit 1
fi

scratch_root="$(release_scratch_root)"
export TMPDIR="${scratch_root}" TMP="${scratch_root}" TEMP="${scratch_root}"

# Empty means the app calls the API on its own origin, which is how production serves it.
API_BASE="${NEXT_PUBLIC_API_BASE-}"
APP_URL="${FLUCTARA_APP_URL:-https://app.fluctara.com}"
# Production host since 2026-11-16: netcup VPS behind Caddy, which serves the
# symlink TARGET; immutable releases are kept in RELEASE_ROOT beside it.
HOST="${FLUCTARA_FRONTEND_HOST:-root@62.83.128.131}"
SSH_KEY="${FLUCTARA_SSH_KEY:-$HOME/.ssh/anulum_netcup_vps1000_ed25519}"
TARGET="${FLUCTARA_FRONTEND_DIR:-/srv/fluctara-app/current}"
RELEASE_ROOT="${FLUCTARA_FRONTEND_RELEASE_ROOT:-/srv/fluctara-app/releases}"
ASSET_RETENTION_DAYS="${FLUCTARA_FRONTEND_ASSET_RETENTION_DAYS:-30}"
RELEASE_RETENTION_COUNT="${FLUCTARA_FRONTEND_RELEASE_RETENTION_COUNT:-5}"
# The reviewed Caddy site imports the active-release snippet that the release helper writes beside
# TARGET; scripts/activate-static-release.sh uses the same path.
CADDY_SITE="${FLUCTARA_CADDY_SITE:-/etc/caddy/sites/fluctara.caddy}"
ACTIVE_SNIPPET="$(dirname "${TARGET}")/.active-release.caddy"
REQUIRED_ROUTES=(verify-email reset-password unsubscribe mail/preferences login membership session)

SSH=(ssh -i "${SSH_KEY}" -o BatchMode=yes -o ConnectTimeout=15)
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RELEASE="${RELEASE_ROOT}/${STAMP}"
HELPER="scripts/activate-static-release.sh"
MANIFEST="$(mktemp -- "${scratch_root}/fluctara-frontend-manifest.XXXXXXXX")"
LEGACY_QUALIFY_DIR=""
trap 'rm -rf -- "${MANIFEST}" "${LEGACY_QUALIFY_DIR}"' EXIT

remote_command() {
    local command="$1"
    shift
    local argument quoted
    for argument in "$@"; do
        printf -v quoted '%q' "${argument}"
        command+=" ${quoted}"
    done
    "${SSH[@]}" "${HOST}" "${command}"
}

expected_base_csp() {
    node -e 'const fs = require("node:fs"); const cfg = JSON.parse(fs.readFileSync("config/web-baseline.json", "utf8")); const csp = cfg?.securityHeaders?.["Content-Security-Policy"]; if (!csp || typeof csp !== "string") process.exit(1); process.stdout.write(csp);'
}

remote_helper() {
    local command base_csp
    base_csp="${EXPECTED_BASE_CSP:-$(expected_base_csp)}"
    printf -v command 'RELEASE_ROOT=%q EXPECTED_BASE_CSP=%q bash -s --' "${RELEASE_ROOT}" "${base_csp}"
    local argument quoted
    for argument in "$@"; do
        printf -v quoted '%q' "${argument}"
        command+=" ${quoted}"
    done
    "${SSH[@]}" "${HOST}" "${command}" < "${HELPER}"
}

echo "==> Build and finalize offline manifest (NEXT_PUBLIC_API_BASE=${API_BASE:-<same origin>})"
NEXT_PUBLIC_API_BASE="${API_BASE}" pnpm run build

echo "==> Guard exported routes, assets, service worker, budgets, and policy"
pnpm web:gate
missing=0
for route in "${REQUIRED_ROUTES[@]}"; do
    if [[ -e "out/${route}.html" || -e "out/${route}/index.html" ]]; then
        echo "    ok: /${route}"
    else
        echo "    MISSING: /${route}" >&2
        missing=1
    fi
done
[[ "${missing}" -eq 0 ]] || {
    echo "ABORT: build is missing routes referenced by the backend." >&2
    exit 1
}
if [[ -n "${API_BASE}" ]]; then
    grep -rq "${API_BASE}" out/_next/static/ || {
        echo "ABORT: ${API_BASE} not found in build output." >&2
        exit 1
    }
else
    grep -rq "/api/v1/auth/" out/_next/static/ || {
        echo "ABORT: no API paths found in build output." >&2
        exit 1
    }
    if grep -rq "https://api\.fluctara\.com" out/_next/static/; then
        echo "ABORT: same-origin build still addresses the api host." >&2
        exit 1
    fi
fi

echo "==> Check host prerequisites before transfer"
# The helper verifies every release with node on the host before cutover and rollback, and the live
# header check after activation fails against a Caddy site that does not import the active-release
# snippet. A host without a snippet has never had a verified activation; its first deployment
# writes one, so that bootstrap case passes here.
printf -v snippet_quoted '%q' "${ACTIVE_SNIPPET}"
printf -v site_quoted '%q' "${CADDY_SITE}"
printf -v import_quoted '%q' "import ${ACTIVE_SNIPPET}"
host_check="$("${SSH[@]}" "${HOST}" "if ! command -v node >/dev/null 2>&1; then echo no-node; elif [ -e ${snippet_quoted} ] && ! grep -qxF -- ${import_quoted} ${site_quoted} 2>/dev/null; then echo no-import; else echo ok; fi")" || {
    echo "ABORT: could not check the host prerequisites on ${HOST}." >&2
    exit 1
}
case "${host_check}" in
    ok)
        echo "    ok: node on the host; the Caddy site imports ${ACTIVE_SNIPPET} or no snippet exists yet"
        ;;
    no-node)
        echo "ABORT: ${HOST} has no node, which scripts/activate-static-release.sh needs to verify releases before cutover and rollback (README, Host prerequisites)." >&2
        exit 1
        ;;
    no-import)
        echo "ABORT: ${CADDY_SITE} does not import ${ACTIVE_SNIPPET}; install the reviewed operations/caddy/fluctara.caddy before ./deploy.sh (README, Host prerequisites)." >&2
        exit 1
        ;;
    *)
        echo "ABORT: unexpected answer from the host prerequisite check: ${host_check}" >&2
        exit 1
        ;;
esac

echo "==> Transfer immutable candidate ${STAMP}"
remote_command "mkdir -p" "${RELEASE}"
printf -v RSYNC_SSH 'ssh -i %q -o BatchMode=yes -o ConnectTimeout=15' "${SSH_KEY}"
rsync -a --chmod=D755,F644 --delete --protect-args -e "${RSYNC_SSH}" \
    out/ "${HOST}:${RELEASE}/"
(cd out && find . -type f -print0 | sort -z | xargs -0 sha256sum) > "${MANIFEST}"
printf -v release_quoted '%q' "${RELEASE}"
diff -u "${MANIFEST}" <(
    "${SSH[@]}" "${HOST}" "cd ${release_quoted} && find . -type f -print0 | sort -z | xargs -0 sha256sum"
) || {
    echo "ABORT: transferred release differs from the local candidate." >&2
    exit 1
}
remote_command "printf '%s\\n' ${release_sha} >" "${RELEASE}/DEPLOYED_SHA"

echo "==> Verify or qualify retained live release CSP artefacts before cutover"
printf -v target_quoted '%q' "${TARGET}"
current_remote="$("${SSH[@]}" "${HOST}" "if [ -L ${target_quoted} ]; then readlink -f ${target_quoted}; elif [ -d ${target_quoted} ]; then printf %s ${target_quoted}; fi" || true)"
if [[ -n "${current_remote}" ]]; then
    LEGACY_QUALIFY_DIR="$(mktemp -d -- "${scratch_root}/fluctara-legacy-csp.XXXXXXXX")"
    rsync -a --protect-args -e "${RSYNC_SSH}" \
        --include="*/" --include="*.html" --include="ui-init.js" \
        --include=".csp-manifest.json" --include=".csp-headers.caddy" --exclude="*" \
        "${HOST}:${current_remote}/" "${LEGACY_QUALIFY_DIR}/"
    if [[ ! -e "${LEGACY_QUALIFY_DIR}/.csp-manifest.json" && ! -e "${LEGACY_QUALIFY_DIR}/.csp-headers.caddy" ]]; then
        echo "    qualifying pre-CSP retained release ${current_remote} for verified rollback"
        node scripts/generate-csp-hashes.mjs --qualify-legacy "${LEGACY_QUALIFY_DIR}" >/dev/null
        rsync -a --chmod=F644 --protect-args -e "${RSYNC_SSH}" \
            "${LEGACY_QUALIFY_DIR}/.csp-manifest.json" \
            "${LEGACY_QUALIFY_DIR}/.csp-headers.caddy" \
            "${HOST}:${current_remote}/"
    else
        echo "    verifying existing CSP artefacts on retained release ${current_remote}"
        node scripts/generate-csp-hashes.mjs --verify-release "${LEGACY_QUALIFY_DIR}" >/dev/null
    fi
fi

echo "==> Atomically activate candidate and retain recent hashed assets"
activation="$(remote_helper activate "${TARGET}" "${RELEASE}" "${ASSET_RETENTION_DAYS}")"
printf '%s\n' "${activation}"
previous="$(printf '%s\n' "${activation}" | sed -n 's/^PREVIOUS_RELEASE=//p')"

echo "==> Verify public routes, worker, and a hashed asset"
fail=0
for route in "${REQUIRED_ROUTES[@]}"; do
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 12 "${APP_URL}/${route}" || true)"
    title="$(curl -sS --max-time 12 "${APP_URL}/${route}" 2>/dev/null | grep -oiE '<title>[^<]*</title>' | head -1 || true)"
    if [[ "${code}" = "200" ]] && ! printf '%s' "${title}" | grep -qi "could not be found"; then
        echo "    ok: /${route} (${code})"
    else
        echo "    FAIL: /${route} (${code} ${title})" >&2
        fail=1
    fi
done
hashed_asset="$(find out/_next/static -type f -print -quit | sed 's#^out##')"
for asset in "/sw.js" "${hashed_asset}"; do
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 12 "${APP_URL}${asset}" || true)"
    if [[ "${code}" = "200" ]]; then
        echo "    ok: ${asset} (${code})"
    else
        echo "    FAIL: ${asset} (${code})" >&2
        fail=1
    fi
done
# The live origin must name the commit just activated, not a cached or earlier release.
served="$(curl -fsS --max-time 12 "${APP_URL}/DEPLOYED_SHA" 2>/dev/null | head -c 64 || true)"
if [[ "${served}" = "${release_sha}" ]]; then
    echo "    ok: /DEPLOYED_SHA (${release_sha})"
else
    echo "    FAIL: /DEPLOYED_SHA reports ${served:-nothing}, not ${release_sha}" >&2
    fail=1
fi

if [[ "${fail}" -eq 0 ]]; then
    if node scripts/verify-live-web-headers.mjs "${APP_URL}"; then
        echo "    ok: live CSP & security headers verified (${APP_URL})"
    else
        echo "    FAIL: live CSP/header verification failed (${APP_URL})" >&2
        fail=1
    fi
fi

if [[ "${fail}" -ne 0 ]]; then
    if [[ -n "${previous}" ]]; then
        echo "DEPLOY VERIFICATION FAILED: atomically restoring ${previous}." >&2
        remote_helper rollback "${TARGET}" "${previous}"
    else
        echo "DEPLOY VERIFICATION FAILED: no previous release pointer exists." >&2
    fi
    exit 1
fi

echo "==> Prune only superseded governed release directories"
remote_helper prune "${TARGET}" "${RELEASE_RETENTION_COUNT}" "${previous}"
echo "==> Frontend ${STAMP} is active and verified; rollback pointer: ${previous}"
