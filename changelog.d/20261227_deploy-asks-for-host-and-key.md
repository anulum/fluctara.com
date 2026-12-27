<!--
SPDX-License-Identifier: AGPL-3.0-or-later
Commercial license available
© Concepts 1996–2026 Miroslav Šotek. All rights reserved.
© Code 2020–2026 Miroslav Šotek. All rights reserved.
ORCID: 0009-0009-3560-0851
Contact: www.anulum.li | protoscience@anulum.li
Fluctara — The deployment asks for the web server and its key
-->

# Changed (2026-12-27 — the deployment asks for the server and its key)

- `deploy.sh` has no built-in web server or key file any more. It takes both from
  `FLUCTARA_FRONTEND_HOST` and `FLUCTARA_SSH_KEY`, and stops before the build with
  a sentence that names the missing one.
