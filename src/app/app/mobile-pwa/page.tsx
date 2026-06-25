// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Compatibility entrypoint for old installed PWA shortcuts.
"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function MobilePwaCompatibilityPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/session");
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center px-6 text-center">
      <div className="max-w-sm">
        <Image
          src="/icon-fluctara.svg"
          alt=""
          width={64}
          height={64}
          className="mx-auto mb-6 h-16 w-16"
          aria-hidden="true"
          priority
        />
        <h1 className="text-xl font-semibold">Opening Fluctara</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Existing installed app shortcuts now open the current Fluctara session
          instrument.
        </p>
        <Link
          href="/session"
          className="mt-6 inline-flex rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white"
        >
          Continue
        </Link>
      </div>
    </main>
  );
}
