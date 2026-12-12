# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Frontend development container

FROM python:3.12.16-trixie@sha256:b6c8b3cdda79aab46623f5a2c4a2262cc0f01d430dd5aab7f704c6f39d4bb1ba AS python

FROM node:26.14.0-trixie@sha256:7cac8c49096be811e6fd4b965ace0998580f863837b09ad882cc236c461ac48a
COPY --from=python /usr/local/ /usr/local/

RUN set -eu; \
    ldconfig; \
    case "$(dpkg --print-architecture)" in \
        amd64) platform=linux-x64; checksum=31988c493902f1bb87dc419f903a28b5cd96bc4ff9b54cd786b33a855702803592ed66d4ec079f8cb029ee1123070ef813cf095e0969eddf80d0149b46df75c8 ;; \
        arm64) platform=linux-arm64; checksum=52b2865e97139af9bb4bc9c43027099349d1abf1adb8953e6e161a5ed8d0ffd9ca4fd1c420d98c2c46497a58bdc1f81f82bf9c58fd61bf848f860640384457ff ;; \
        *) echo "The development container supports Linux amd64 and arm64." >&2; exit 1 ;; \
    esac; \
    temp_dir="$(mktemp -d)"; \
    curl --fail --silent --show-error --location --retry 3 \
        "https://registry.npmjs.org/@pnpm/exe.${platform}/-/exe.${platform}-12.26.0.tgz" \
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
