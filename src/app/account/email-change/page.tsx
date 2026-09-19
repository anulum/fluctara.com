// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Verified account email-change route
import { Suspense } from "react";
import EmailChangeSearchParams from "./EmailChangeSearchParams";

/** Keep the static account route available while query parameters resolve. */
export default function EmailChangePage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-xl p-6">Loading account…</main>}>
      <EmailChangeSearchParams />
    </Suspense>
  );
}
