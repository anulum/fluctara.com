#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Atomic static-release activation, rollback, and bounded retention.
set -euo pipefail

DEFAULT_EXPECTED_BASE_CSP="default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'wasm-unsafe-eval'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob: https://api.fluctara.com; connect-src 'self' https://api.fluctara.com wss://api.fluctara.com; worker-src 'self'; manifest-src 'self'; trusted-types default nextjs#bundler; require-trusted-types-for 'script'; upgrade-insecure-requests"

die() {
    printf 'ERROR: %s\n' "$*" >&2
    exit 1
}

# The same inventory governs the local export, staged candidate and live origin.
REQUIRED_ROUTES=(
    verify-email reset-password account/email-change unsubscribe mail/preferences
    login membership session
)

check_routes() {
    local root="$1" route page missing=0
    for route in "${REQUIRED_ROUTES[@]}"; do
        page="${root}/${route}.html"
        if [[ ! -e "${page}" && ! -L "${page}" ]]; then
            page="${root}/${route}/index.html"
        fi
        if [[ -f "${page}" && -s "${page}" && ! -L "${page}" ]]; then
            echo "    ok: /${route}"
        else
            echo "    MISSING: /${route}" >&2
            missing=1
        fi
    done
    [[ "${missing}" -eq 0 ]] || die "release is missing routes referenced by the backend"
}

check_public() {
    local origin="${1%/}" route response code body title failed=0
    for route in "${REQUIRED_ROUTES[@]}"; do
        # Check status and content from the same request, including soft 404 pages.
        if ! response="$(curl -sS --max-time 12 -w '\n%{http_code}' "${origin}/${route}")"; then
            echo "    FAIL: /${route} (request failed)" >&2
            failed=1
            continue
        fi
        code="${response##*$'\n'}"
        body="${response%$'\n'*}"
        title="$(grep -oiE '<title>[^<]*</title>' <<< "${body}" | head -1 || true)"
        if [[ "${code}" = "200" && -n "${body}" && "${title,,}" != *"could not be found"* ]]; then
            echo "    ok: /${route} (${code})"
        else
            echo "    FAIL: /${route} (${code} ${title})" >&2
            failed=1
        fi
    done
    return "${failed}"
}

validate_target() {
    local target="$1"
    [[ "${target}" = /* && "${target}" != "/" ]] || die "target must be a specific absolute path"
}

# Releases live beside the target by default (TARGET-releases); RELEASE_ROOT names
# another absolute directory, as on hosts that keep releases/ next to current.
release_root_for() {
    local target="$1"
    local root="${RELEASE_ROOT:-${target}-releases}"
    [[ "${root}" = /* && "${root}" != "/" && "${root}" != "${target}" ]] || \
        die "release root must be a specific absolute path other than the target"
    printf '%s\n' "${root%/}"
}

active_caddy_for() {
    local target="$1"
    local cfg="${ACTIVE_RELEASE_CADDY:-$(dirname "${target}")/.active-release.caddy}"
    [[ "${cfg}" = /* && "${cfg}" != "/" ]] || die "active release Caddy snippet path must be absolute"
    printf '%s\n' "${cfg}"
}

validate_release() {
    local release_root="$1"
    local release="$2"
    [[ "$(dirname "${release}")" = "${release_root}" ]] || die "release must be a direct child of ${release_root}"
    [[ "$(basename "${release}")" =~ ^([0-9]{8}T[0-9]{6}Z|legacy-[0-9]{8}T[0-9]{6}Z-[0-9]+)$ ]] || \
        die "release name is not governed"
}

script_dir_if_file() {
    local src="${BASH_SOURCE[0]:-}"
    if [[ -n "${src}" && -f "${src}" ]]; then
        cd "$(dirname "${src}")" && pwd
    fi
}

verify_release_csp_pair() {
    local release="$1"
    local label="$2"
    command -v node >/dev/null 2>&1 || \
        die "node is required to verify ${label} HTML and CSP policy integrity before cutover or rollback"
    local script_dir
    script_dir="$(script_dir_if_file || true)"
    local verifier="${CSP_VERIFIER:-}"
    if [[ -z "${verifier}" && -n "${script_dir}" && -f "${script_dir}/generate-csp-hashes.mjs" ]]; then
        verifier="${script_dir}/generate-csp-hashes.mjs"
    fi
    local expected_base="${EXPECTED_BASE_CSP:-${DEFAULT_EXPECTED_BASE_CSP}}"
    [[ -n "${expected_base}" ]] || die "configured EXPECTED_BASE_CSP must not be empty"
    if [[ -n "${verifier}" && -f "${verifier}" ]]; then
        node "${verifier}" --verify-release "${release}" --base-policy "${expected_base}" >/dev/null || \
            die "${label} CSP artefacts do not match its served HTML or configured policy"
        return 0
    fi
    # Self-contained cryptographic verifier when script is streamed over SSH (bash -s) without repo checkout
    node - "${release}" "${expected_base}" << "EOF_NODE_VERIFY" || die "${label} CSP artefacts do not match its served HTML or configured policy"
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(process.argv[2]);
const configuredPolicy = process.argv[3] || "";
if (!configuredPolicy) {
  process.stderr.write("missing deployment-controlled base CSP policy\n");
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(path.join(root, ".csp-manifest.json"), "utf8"));
const actualCaddy = fs.readFileSync(path.join(root, ".csp-headers.caddy"), "utf8");
if (manifest.schema !== "fluctara.csp-manifest.v1" || !manifest.routes || typeof manifest.routes !== "object") {
  process.stderr.write("invalid CSP manifest schema\n");
  process.exit(1);
}
const stripTrustedTypes = (policy) =>
  policy
    .split(";")
    .map((part) => part.trim())
    .filter((part) => {
      if (!part) return false;
      const name = part.split(/\s+/)[0].toLowerCase();
      return name !== "trusted-types" && name !== "require-trusted-types-for";
    })
    .join("; ");
// Same rule as shipsTrustedTypesPolicy() in generate-csp-hashes.mjs: the first script carries the policy.
const uiInit = path.join(root, "ui-init.js");
const hasTrustedTypesAsset =
  fs.existsSync(uiInit) && fs.readFileSync(uiInit, "utf8").includes("fluctara-trusted-types-default-policy");
const allowLegacyFallback = manifest.legacyTrustedTypesFallback === true && !hasTrustedTypesAsset;
if (manifest.legacyTrustedTypesFallback === true && hasTrustedTypesAsset) {
  process.stderr.write("legacy Trusted Types fallback is forbidden when the release ships the Trusted Types policy\n");
  process.exit(1);
}
const expectedBasePolicy = allowLegacyFallback
  ? stripTrustedTypes(configuredPolicy)
  : configuredPolicy;
if (manifest.basePolicy !== expectedBasePolicy) {
  process.stderr.write("CSP manifest basePolicy differs from configured deployment baseline\n");
  process.exit(1);
}
const walkHtml = (dir) => {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkHtml(full));
    else if (entry.isFile() && entry.name.endsWith(".html")) out.push(full);
  }
  return out;
};
const JAVASCRIPT_MIME =
  /^(?:(?:application|text)\/(?:x-)?(?:java|ecma)script|text\/(?:javascript1\.[0-5]|jscript|livescript))$/;
const SCRIPT_TYPE_ENTITIES = { sol: "/", period: ".", Tab: "\t", NewLine: "\n" };
// Chromium checks module scripts, import maps and speculation rules against script-src, as it does
// classic scripts. It matches these types case-insensitively but untrimmed.
const CSP_CHECKED_TYPES = new Set(["module", "importmap", "speculationrules"]);
const extractInline = (html) => {
  const bodies = [];
  const pattern = /<script(?=[\t\n\f\r />])((?:[^"'<>]|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script[\t\n\f\r ]*>/gi;
  for (const match of html.matchAll(pattern)) {
    const attrs = new Map();
    const attribute = /([^\t\n\f\r "'<>/=]+)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^\t\n\f\r "'=<>`]+)))?/g;
    for (const attr of match[1].matchAll(attribute)) {
      const name = attr[1].toLowerCase();
      if (!attrs.has(name)) attrs.set(name, attr[2] ?? attr[3] ?? attr[4] ?? "");
    }
    if (attrs.has("src")) continue;
    // Only ASCII references can produce a member of the script-type allowlist.
    const type = (attrs.get("type") ?? "").replace(
      /&#(?:[xX]([0-9a-fA-F]+)|([0-9]+));?|&(sol|period|Tab|NewLine);/g,
      (reference, hex, decimal, named) => {
        if (named) return SCRIPT_TYPE_ENTITIES[named];
        const code = Number.parseInt(hex ?? decimal, hex === undefined ? 10 : 16);
        return code < 128 ? String.fromCharCode(code) : reference;
      },
    ).toLowerCase();
    // https://html.spec.whatwg.org/multipage/scripting.html#prepare-the-script-element
    const classicType = type.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");
    if (type && !CSP_CHECKED_TYPES.has(type) && !JAVASCRIPT_MIME.test(classicType)) continue;
    if (match[2].length > 0) bodies.push(match[2]);
  }
  return bodies;
};

const routePatterns = (rel) => {
  if (rel === "index.html") return ["/", "/index.html"];
  const stem = rel.slice(0, -5);
  return [`/${stem}`, `/${rel}`, `/${stem}/`];
};
const hashOf = (s) => `'sha256-${crypto.createHash("sha256").update(s, "utf8").digest("base64")}'`;
const buildHeader = (base, hashes) => {
  const parts = base.split(";").map((s) => s.trim()).filter(Boolean);
  let saw = false;
  const out = parts.map((p) => {
    const toks = p.split(/\s+/);
    if (toks[0].toLowerCase() !== "script-src") return p;
    saw = true;
    const cleaned = toks.filter((t) => t !== "'unsafe-inline'");
    return [...cleaned, ...hashes].join(" ");
  });
  if (!saw) throw new Error("basePolicy missing script-src");
  return out.join("; ");
};
const renderCaddy = (routes) => {
  const lines = [
    "# Auto-generated at static export build time by scripts/generate-csp-hashes.mjs.",
    "# Imported by operations/caddy/fluctara.caddy to serve per-route SHA-256 script hashes.",
  ];
  let idx = 0;
  for (const rel of Object.keys(routes).sort()) {
    const r = routes[rel];
    const name = `@csp_route_${idx++}`;
    lines.push(`${name} path ${r.paths.join(" ")}`);
    lines.push(`header ${name} Content-Security-Policy ${JSON.stringify(r.header)}`);
  }
  return lines.join("\n") + "\n";
};
const htmlFiles = walkHtml(root).sort();
if (htmlFiles.length === 0) process.exit(1);
const seen = new Set();
const expectedRoutes = {};
for (const f of htmlFiles) {
  const rel = path.relative(root, f).split(path.sep).join("/");
  seen.add(rel);
  const html = fs.readFileSync(f, "utf8");
  const hashes = [...new Set(extractInline(html).map(hashOf))].sort();
  const paths = routePatterns(rel);
  const header = buildHeader(expectedBasePolicy, hashes);
  expectedRoutes[rel] = { paths, hashes, header };
  const entry = manifest.routes[rel];
  if (!entry || JSON.stringify(entry.hashes) !== JSON.stringify(hashes) ||
      JSON.stringify(entry.paths) !== JSON.stringify(paths) || entry.header !== header) {
    process.stderr.write(`CSP mismatch for ${rel}\n`);
    process.exit(1);
  }
}
for (const k of Object.keys(manifest.routes)) {
  if (!seen.has(k)) {
    process.stderr.write(`CSP manifest references absent HTML ${k}\n`);
    process.exit(1);
  }
}
if (actualCaddy !== renderCaddy(expectedRoutes)) {
  process.stderr.write("Caddy CSP snippet differs from HTML-computed policy\n");
  process.exit(1);
}
EOF_NODE_VERIFY
}

require_release_csp_policy() {
    local release="$1"
    local label="$2"
    local manifest="${release}/.csp-manifest.json"
    local caddy_snippet="${release}/.csp-headers.caddy"
    [[ -d "${release}" && -f "${release}/index.html" && ! -L "${release}/index.html" ]] || \
        die "${label} is incomplete"
    [[ -f "${manifest}" && ! -L "${manifest}" && -s "${manifest}" ]] || \
        die "${label} lacks verified .csp-manifest.json; qualify its per-route CSP policy before cutover or rollback"
    [[ -f "${caddy_snippet}" && ! -L "${caddy_snippet}" && -s "${caddy_snippet}" ]] || \
        die "${label} lacks verified .csp-headers.caddy; qualify its per-route CSP policy before cutover or rollback"
    grep -Fq "Content-Security-Policy" "${caddy_snippet}" || \
        die "${label} .csp-headers.caddy contains no Content-Security-Policy directive"
    verify_release_csp_pair "${release}" "${label}"
}

write_active_release_caddy() {
    local active_cfg="$1"
    local release="$2"
    local tmp_cfg="${active_cfg}.next.$$"
    mkdir -p "$(dirname "${active_cfg}")"
    cat > "${tmp_cfg}" <<EOF
(fluctara_active_root) {
	root * ${release}
}
(fluctara_active_csp) {
	import ${release}/.csp-headers.caddy
}
EOF
    chmod a+r "${tmp_cfg}"
    mv -Tf "${tmp_cfg}" "${active_cfg}"
}

restore_active_release_caddy() {
    local active_cfg="$1"
    local backup_cfg="$2"
    local had_backup="$3"
    if [[ "${had_backup}" -eq 1 && -f "${backup_cfg}" ]]; then
        mv -Tf "${backup_cfg}" "${active_cfg}" && chmod a+r "${active_cfg}"
        return $?
    fi
    rm -f -- "${active_cfg}" "${backup_cfg}"
    [[ ! -e "${active_cfg}" ]]
}

reload_web_policy() {
    local target="$1"
    local release="$2"
    local active_cfg="$3"
    local reload_cmd="${CADDY_RELOAD_CMD:-}"
    if [[ -n "${reload_cmd}" ]]; then
        [[ "${reload_cmd}" = "none" ]] && return 0
        FLUCTARA_TARGET="${target}" \
        FLUCTARA_CANDIDATE_RELEASE="${release}" \
        FLUCTARA_ACTIVE_RELEASE_CADDY="${active_cfg}" \
            bash -c "${reload_cmd}"
        return $?
    fi
    if [[ "${target}" = "/srv/fluctara-app/current" && -f /etc/caddy/Caddyfile ]] && command -v caddy >/dev/null 2>&1; then
        caddy validate --config /etc/caddy/Caddyfile >/dev/null
        if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet caddy; then
            systemctl reload caddy
        else
            caddy reload --config /etc/caddy/Caddyfile >/dev/null
        fi
    fi
}

activate() {
    local target="$1"
    local release="$2"
    local retention_days="${3:-30}"
    local release_root
    local active_cfg
    local previous=""
    local migrated=0
    local had_active_cfg=0
    local backup_cfg=""
    local temporary_link="${target}.next.$$"

    validate_target "${target}"
    release_root="$(release_root_for "${target}")"
    active_cfg="$(active_caddy_for "${target}")"
    backup_cfg="${active_cfg}.bak.$$"
    validate_release "${release_root}" "${release}"
    [[ "${retention_days}" =~ ^[0-9]+$ ]] || die "retention days must be a non-negative integer"
    [[ -d "${release}" && -f "${release}/index.html" && -d "${release}/_next/static" ]] || \
        die "candidate release is incomplete"
    require_release_csp_policy "${release}" "candidate release"
    check_routes "${release}"

    mkdir -p "${release_root}"
    if [[ -L "${target}" ]]; then
        previous="$(readlink -f "${target}")"
        validate_release "${release_root}" "${previous}"
        require_release_csp_policy "${previous}" "previous release"
    elif [[ -d "${target}" ]]; then
        require_release_csp_policy "${target}" "legacy target release"
        previous="${release_root}/legacy-$(date -u +%Y%m%dT%H%M%SZ)-$$"
        mv "${target}" "${previous}"
        migrated=1
    elif [[ -e "${target}" ]]; then
        die "target exists but is not a directory or symlink"
    fi

    cleanup_activate_failure() {
        rm -f -- "${temporary_link}" "${active_cfg}.next.$$"
        restore_active_release_caddy "${active_cfg}" "${backup_cfg}" "${had_active_cfg}" || true
        if [[ "${migrated}" -eq 1 && ! -e "${target}" && ! -L "${target}" && -d "${previous}" ]]; then
            mv "${previous}" "${target}" || true
        fi
    }
    trap cleanup_activate_failure ERR

    if [[ -n "${previous}" && -d "${previous}/_next/static" ]]; then
        mkdir -p "${release}/_next/static"
        cp -a -n "${previous}/_next/static/." "${release}/_next/static/"
    fi
    find "${release}/_next/static" -type f -mtime "+${retention_days}" -delete
    find "${release}/_next/static" -mindepth 1 -type d -empty -delete
    chmod -R a+rX "${release}"

    if [[ -f "${active_cfg}" ]]; then
        cp -a "${active_cfg}" "${backup_cfg}"
        had_active_cfg=1
    fi

    # Stage immutable generation root + CSP include BEFORE reload while live Caddy
    # continues serving the previous immutable generation untouched.
    write_active_release_caddy "${active_cfg}" "${release}"

    if ! reload_web_policy "${target}" "${release}" "${active_cfg}"; then
        trap - ERR
        rm -f -- "${temporary_link}" "${active_cfg}.next.$$"
        local restored_cfg=0
        if restore_active_release_caddy "${active_cfg}" "${backup_cfg}" "${had_active_cfg}"; then
            restored_cfg=1
        fi
        if [[ "${migrated}" -eq 1 && ! -e "${target}" && ! -L "${target}" && -d "${previous}" ]]; then
            mv "${previous}" "${target}"
            if [[ "${restored_cfg}" -eq 1 && -d "${target}" ]]; then
                die "web policy reload failed; candidate release was not activated and legacy target remains intact"
            fi
            die "web policy reload failed; candidate release was not activated (legacy target restored, active snippet restore unverified)"
        fi
        if [[ -n "${previous}" ]]; then
            if [[ "${restored_cfg}" -eq 1 && -L "${target}" && "$(readlink -f "${target}")" = "${previous}" ]]; then
                die "web policy reload failed; active release remains ${previous}"
            fi
            die "web policy reload failed; candidate release was not activated (previous state restore unverified)"
        fi
        if [[ "${restored_cfg}" -eq 1 && ! -e "${target}" && ! -L "${target}" ]]; then
            die "web policy reload failed on first deployment; candidate release was not activated"
        fi
        die "web policy reload failed on first deployment; candidate release was not activated (cleanup unverified)"
    fi

    # Caddy cut over atomically to the new immutable generation; now advance the pointer symlink.
    rm -f -- "${backup_cfg}" "${temporary_link}"
    ln -s "${release}" "${temporary_link}"
    mv -Tf "${temporary_link}" "${target}"
    trap - ERR
    printf 'ACTIVE_RELEASE=%s\nPREVIOUS_RELEASE=%s\n' "${release}" "${previous}"
}

rollback() {
    local target="$1"
    local release="$2"
    local release_root
    local active_cfg
    local current_before=""
    local had_active_cfg=0
    local backup_cfg=""
    local temporary_link="${target}.rollback.$$"

    validate_target "${target}"
    release_root="$(release_root_for "${target}")"
    active_cfg="$(active_caddy_for "${target}")"
    backup_cfg="${active_cfg}.bak.$$"
    validate_release "${release_root}" "${release}"
    require_release_csp_policy "${release}" "rollback release"

    if [[ -L "${target}" ]]; then
        current_before="$(readlink -f "${target}")"
    fi
    if [[ -f "${active_cfg}" ]]; then
        cp -a "${active_cfg}" "${backup_cfg}"
        had_active_cfg=1
    fi

    cleanup_rollback_failure() {
        rm -f -- "${temporary_link}" "${active_cfg}.next.$$"
        restore_active_release_caddy "${active_cfg}" "${backup_cfg}" "${had_active_cfg}" || true
    }
    trap cleanup_rollback_failure ERR

    # Stage immutable rollback generation root + CSP include BEFORE reload; keep pointer
    # untouched until Caddy accepts the reload.
    write_active_release_caddy "${active_cfg}" "${release}"

    if ! reload_web_policy "${target}" "${release}" "${active_cfg}"; then
        trap - ERR
        rm -f -- "${temporary_link}" "${active_cfg}.next.$$"
        local restored_cfg=0
        if restore_active_release_caddy "${active_cfg}" "${backup_cfg}" "${had_active_cfg}"; then
            restored_cfg=1
        fi
        if [[ -n "${current_before}" && "${restored_cfg}" -eq 1 && -L "${target}" && "$(readlink -f "${target}")" = "${current_before}" ]]; then
            die "web policy reload failed during rollback; active release remains ${current_before}"
        fi
        die "web policy reload failed during rollback; rollback release was not activated"
    fi

    rm -f -- "${backup_cfg}" "${temporary_link}"
    ln -s "${release}" "${temporary_link}"
    mv -Tf "${temporary_link}" "${target}"
    trap - ERR
    printf 'ACTIVE_RELEASE=%s\n' "${release}"
}

prune() {
    local target="$1"
    local keep="${2:-5}"
    local protected="${3:-}"
    local release_root
    local active=""
    local retained=0

    validate_target "${target}"
    release_root="$(release_root_for "${target}")"
    [[ "${keep}" =~ ^[1-9][0-9]*$ ]] || die "release retention count must be positive"
    [[ -d "${release_root}" ]] || return 0
    if [[ -L "${target}" ]]; then active="$(readlink -f "${target}")"; fi
    if [[ -n "${protected}" ]]; then validate_release "${release_root}" "${protected}"; fi

    while IFS= read -r release; do
        [[ -n "${release}" ]] || continue
        validate_release "${release_root}" "${release}"
        if [[ "${release}" = "${active}" || "${release}" = "${protected}" || "${retained}" -lt "${keep}" ]]; then
            retained=$((retained + 1))
            continue
        fi
        rm -rf -- "${release}"
        printf 'PRUNED_RELEASE=%s\n' "${release}"
    done < <(find "${release_root}" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended \
        -regex '.*/[0-9]{8}T[0-9]{6}Z' -print | sort -r)
}

[[ "$#" -ge 1 ]] || die "usage: $0 check-routes|check-public|activate|rollback|prune ..."
command="$1"
shift
case "${command}" in
    check-routes) [[ "$#" -eq 1 ]] || die "check-routes requires DIRECTORY"; check_routes "$1" ;;
    check-public) [[ "$#" -eq 1 ]] || die "check-public requires ORIGIN"; check_public "$1" ;;
    activate) [[ "$#" -ge 2 && "$#" -le 3 ]] || die "activate requires TARGET RELEASE [RETENTION_DAYS]"; activate "$@" ;;
    rollback) [[ "$#" -eq 2 ]] || die "rollback requires TARGET RELEASE"; rollback "$@" ;;
    prune) [[ "$#" -ge 1 && "$#" -le 3 ]] || die "prune requires TARGET [KEEP] [PROTECTED]"; prune "$@" ;;
    *) die "unknown command: ${command}" ;;
esac
