# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Frontend development container

FROM python:3.12.16-trixie@sha256:b6c8b3cdda79aab46623f5a2c4a2262cc0f01d430dd5aab7f704c6f39d4bb1ba AS python

FROM node:26.15.0-trixie@sha256:dbb2466ce9312874d6fb2e7424c0b85a11ba3da17d1c322d0760c78c47d031ff
COPY --from=python /usr/local/ /usr/local/

RUN set -eu; \
    ldconfig; \
    case "$(dpkg --print-architecture)" in \
        amd64) platform=linux-x64; checksum=983aee2829ac194aa37dd3e7f14b84f1ffc0cb33a73388ce39c57e6e23255304d9d899e6649db3d099f46acccdc5a322051ee7a7ca8abd4abe869fb31d86d341 ;; \
        arm64) platform=linux-arm64; checksum=b5e8e75edc23c064c8fef990539a17e62c642f4116b4b8741dd8b6a3e50b68c371307317e2762657a597388e1bb58c47a42d5bcf7bf1f57855978bab0e0e48de ;; \
        *) echo "The development container supports Linux amd64 and arm64." >&2; exit 1 ;; \
    esac; \
    temp_dir="$(mktemp -d)"; \
    curl --fail --silent --show-error --location --retry 3 \
        "https://registry.npmjs.org/@pnpm/exe.${platform}/-/exe.${platform}-12.29.0.tgz" \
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
