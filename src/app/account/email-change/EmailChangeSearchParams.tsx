// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Email-change link parameters
"use client";

import { useSearchParams } from "next/navigation";
import EmailChangeClient from "./EmailChangeClient";

/** Pass the email-link parameters to the verified change journey. */
export default function EmailChangeSearchParams() {
  const params = useSearchParams();
  return (
    <EmailChangeClient
      initialEmail={params.get("email") ?? ""}
      initialToken={params.get("token") ?? ""}
    />
  );
}
