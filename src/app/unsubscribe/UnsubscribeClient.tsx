// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public optional-mail unsubscribe confirmation client
"use client";

import { failureText } from "@/lib/failure-text";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type OptionalMailPurpose } from "@/lib/api";

type ConfirmState = "checking" | "confirmed" | "failed";

interface UnsubscribeClientProps {
  initialToken: string;
}

const PURPOSE_LABELS: Record<OptionalMailPurpose, string> = {
  digest: "Digest summaries",
  research: "Research participation",
  marketing: "Product marketing",
};

export default function UnsubscribeClient({ initialToken }: UnsubscribeClientProps) {
  const [state, setState] = useState<ConfirmState>(initialToken ? "checking" : "failed");
  const [purpose, setPurpose] = useState<OptionalMailPurpose | null>(null);
  const [message, setMessage] = useState<string | null>(
    initialToken ? null : "This unsubscribe link is incomplete.",
  );

  useEffect(() => {
    if (!initialToken) return;
    let active = true;
    api
      .confirmPublicMailUnsubscribe(initialToken)
      .then((result) => {
        if (active) {
          setPurpose(result.purpose);
          setState("confirmed");
          setMessage("This browser did not need to sign in.");
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setState("failed");
          setMessage(failureText(err, "Invalid or expired unsubscribe link"));
        }
      });
    return () => {
      active = false;
    };
  }, [initialToken]);

  const heading =
    state === "confirmed" && purpose
      ? `${PURPOSE_LABELS[purpose]} unsubscribed`
      : state === "checking"
        ? "Confirming unsubscribe"
        : "Unsubscribe link could not be used";

  return (
    <main className="relative flex min-h-full flex-1 overflow-hidden px-4 py-8 sm:px-6 lg:px-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_520px_at_18%_16%,rgba(91,140,255,0.18),transparent),radial-gradient(760px_460px_at_84%_22%,rgba(157,123,255,0.14),transparent),linear-gradient(180deg,rgba(10,14,26,0.42),var(--background)_88%)]" />
      <section
        aria-label="Mail unsubscribe"
        className="relative z-10 mx-auto flex w-full max-w-xl flex-col justify-center"
      >
        <Link href="/login" className="mb-8 inline-flex text-sm font-medium text-accent">
          Back to sign in
        </Link>
        <h1 className="text-4xl font-semibold tracking-tight text-foreground">{heading}</h1>
        <p className="mt-4 text-base leading-7 text-muted">
          Optional Fluctara mail can be stopped from a link without signing in. Required account,
          security, billing, and service notices are not controlled by this page.
        </p>
        <div role="status" className="mt-8 rounded-lg border border-border bg-surface p-6">
          {state === "checking" && (
            <p className="text-sm text-muted">
              Checking the unsubscribe link...
            </p>
          )}
          {state !== "checking" && (
            <p className={`text-sm ${state === "confirmed" ? "text-accent" : "text-red-300"}`}>
              {message}
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
