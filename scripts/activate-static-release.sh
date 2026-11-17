#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Atomic static-release activation, rollback, and bounded retention.
set -euo pipefail

die() {
    printf 'ERROR: %s\n' "$*" >&2
    exit 1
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

validate_release() {
    local release_root="$1"
    local release="$2"
    [[ "$(dirname "${release}")" = "${release_root}" ]] || die "release must be a direct child of ${release_root}"
    [[ "$(basename "${release}")" =~ ^([0-9]{8}T[0-9]{6}Z|legacy-[0-9]{8}T[0-9]{6}Z-[0-9]+)$ ]] || \
        die "release name is not governed"
}

activate() {
    local target="$1"
    local release="$2"
    local retention_days="${3:-30}"
    local release_root
    local previous=""
    local migrated=0
    local temporary_link="${target}.next.$$"

    validate_target "${target}"
    release_root="$(release_root_for "${target}")"
    validate_release "${release_root}" "${release}"
    [[ "${retention_days}" =~ ^[0-9]+$ ]] || die "retention days must be a non-negative integer"
    [[ -d "${release}" && -f "${release}/index.html" && -d "${release}/_next/static" ]] || \
        die "candidate release is incomplete"

    mkdir -p "${release_root}"
    if [[ -L "${target}" ]]; then
        previous="$(readlink -f "${target}")"
        validate_release "${release_root}" "${previous}"
    elif [[ -d "${target}" ]]; then
        previous="${release_root}/legacy-$(date -u +%Y%m%dT%H%M%SZ)-$$"
        mv "${target}" "${previous}"
        migrated=1
    elif [[ -e "${target}" ]]; then
        die "target exists but is not a directory or symlink"
    fi

    restore_migrated_target() {
        rm -f -- "${temporary_link}"
        if [[ "${migrated}" -eq 1 && ! -e "${target}" && ! -L "${target}" && -d "${previous}" ]]; then
            mv "${previous}" "${target}"
        fi
    }
    trap restore_migrated_target ERR

    if [[ -n "${previous}" && -d "${previous}/_next/static" ]]; then
        mkdir -p "${release}/_next/static"
        cp -a -n "${previous}/_next/static/." "${release}/_next/static/"
    fi
    find "${release}/_next/static" -type f -mtime "+${retention_days}" -delete
    find "${release}/_next/static" -mindepth 1 -type d -empty -delete
    chmod -R a+rX "${release}"

    rm -f -- "${temporary_link}"
    ln -s "${release}" "${temporary_link}"
    mv -Tf "${temporary_link}" "${target}"
    trap - ERR
    printf 'ACTIVE_RELEASE=%s\nPREVIOUS_RELEASE=%s\n' "${release}" "${previous}"
}

rollback() {
    local target="$1"
    local release="$2"
    local release_root
    local temporary_link="${target}.rollback.$$"

    validate_target "${target}"
    release_root="$(release_root_for "${target}")"
    validate_release "${release_root}" "${release}"
    [[ -d "${release}" && -f "${release}/index.html" ]] || die "rollback release is incomplete"
    rm -f -- "${temporary_link}"
    trap 'rm -f -- "${temporary_link}"' EXIT
    ln -s "${release}" "${temporary_link}"
    mv -Tf "${temporary_link}" "${target}"
    trap - EXIT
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

[[ "$#" -ge 1 ]] || die "usage: $0 activate|rollback|prune ..."
command="$1"
shift
case "${command}" in
    activate) [[ "$#" -ge 2 && "$#" -le 3 ]] || die "activate requires TARGET RELEASE [RETENTION_DAYS]"; activate "$@" ;;
    rollback) [[ "$#" -eq 2 ]] || die "rollback requires TARGET RELEASE"; rollback "$@" ;;
    prune) [[ "$#" -ge 1 && "$#" -le 3 ]] || die "prune requires TARGET [KEEP] [PROTECTED]"; prune "$@" ;;
    *) die "unknown command: ${command}" ;;
esac
