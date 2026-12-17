<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — The development container is built and checked in CI
-->

# Added (2026-12-17 — the development container is built and checked in CI)

- A new CI job, `development-container`, uses the container the way an editor does:
  - it builds the image from `.devcontainer` with its pinned base images;
  - it runs the post-create command as the container's `node` user over the checkout;
  - it then runs `.devcontainer/check-environment.sh`, which CONTRIBUTING now names. The script prints the Node.js, pnpm and Python versions, checks the changelog preview and type-checks the app.
- `pnpm lint:shell` now takes every tracked shell script from git, so the `.devcontainer` scripts are checked too.
- A test keeps the job, `devcontainer.json`, the Dockerfile and CONTRIBUTING in step.
