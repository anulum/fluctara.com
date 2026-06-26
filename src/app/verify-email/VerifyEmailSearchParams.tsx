// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Email verification query bridge
"use client";

import { useSearchParams } from "next/navigation";
import VerifyEmailClient from "./VerifyEmailClient";

export default function VerifyEmailSearchParams() {
  const searchParams = useSearchParams();
  return (
    <VerifyEmailClient
      initialEmail={searchParams.get("email") ?? ""}
      initialToken={searchParams.get("token") ?? ""}
    />
  );
}
