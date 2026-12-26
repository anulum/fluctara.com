# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Frontend development container

FROM python:3.14.11-trixie@sha256:1a2244eb9c1f40330594e20bc12c862ec8c3aba4ad6f8d027305f24e5330f561 AS python

FROM node:26.15.1-trixie@sha256:92161bd46fb90ae229ff170d73c37f231bb152f52d2264b72b8ac5d00c760f21
COPY --from=python /usr/local/ /usr/local/

RUN set -eu; \
    ldconfig; \
    case "$(dpkg --print-architecture)" in \
        amd64) platform=linux-x64; checksum=15b5e3cc5c56c51c66360783e8cebf6081d0b80fb3dff872be53ea0afadf7bc68dd2f7a4bfe414a7b16bbad230a9dda2aa1392b995901c24ee95174257f433ea ;; \
        arm64) platform=linux-arm64; checksum=cec1d7bec4ea30373274e63a0c60f825e36a5890fbe0818f93e5287687d7080a814336b504a9dab66249828af2a8fe8cb299dce3e7087465d2972901e26c1b1e ;; \
        *) echo "The development container supports Linux amd64 and arm64." >&2; exit 1 ;; \
    esac; \
    temp_dir="$(mktemp -d)"; \
    curl --fail --silent --show-error --location --retry 3 \
        "https://registry.npmjs.org/@pnpm/exe.${platform}/-/exe.${platform}-12.31.0.tgz" \
        --output "${temp_dir}/pnpm.tgz"; \
    printf '%s  %s\n' "${checksum}" "${temp_dir}/pnpm.tgz" > "${temp_dir}/pnpm.sha512"; \
    sha512sum --check "${temp_dir}/pnpm.sha512"; \
    tar -xzf "${temp_dir}/pnpm.tgz" -C "${temp_dir}"; \
    install -m 0755 "${temp_dir}/package/pnpm" /usr/local/bin/pnpm; \
    install -d /usr/local/share/doc/pnpm; \
    install -m 0644 "${temp_dir}/package/LICENSE" "${temp_dir}/package/THIRD-PARTY-NOTICES.md" /usr/local/share/doc/pnpm/; \
    rm -rf "${temp_dir}"

ENV PIP_DISABLE_PIP_VERSION_CHECK=1

USER 1000:1000
