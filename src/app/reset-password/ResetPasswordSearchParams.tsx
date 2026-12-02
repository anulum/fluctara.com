// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account recovery query bridge
"use client";

import { useSearchParams } from "next/navigation";
import ResetPasswordClient from "./ResetPasswordClient";

export default function ResetPasswordSearchParams() {
  const searchParams = useSearchParams();
  return (
    <ResetPasswordClient
      initialEmail={searchParams.get("email") ?? ""}
      initialToken={searchParams.get("token") ?? ""}
      initialMode={searchParams.get("mode") === "passkey" ? "passkey" : "password"}
    />
  );
}
