// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protocol audio: queued gamma, HRV and tinnitus renders, and a pointer to the live vagal player.
"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { AudioResources } from "@/components/AudioResources";
import { ProtocolAudioPanel } from "@/components/ProtocolAudioPanel";
import { PROTOCOL_AUDIO_KINDS } from "@/lib/protocol-audio";

/** Signed-in screen for rendering gamma, HRV and tinnitus protocol audio. */
export default function ProtocolAudioPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>;
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Protocol audio</h2>
        <p className="mt-1 text-sm text-muted">
          Set a protocol&apos;s parameters and render it on the server as a WAV you can play here or download. Each
          render uses one audio generation from your allowance.
        </p>
        <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-400">
          Listening tools, not medical treatment. Keep the volume low and comfortable, and stop if you feel unwell.
        </p>
        <AudioResources key={user.id} owner={user.id} />
        <p className="mt-6 rounded-xl border border-border bg-surface p-4 text-sm">
          Vagal rhythms have a live player with an adjustable carrier and binaural delivery:{" "}
          <Link href="/vagus" className="font-medium underline">
            open Vagal rhythms
          </Link>
          .
        </p>
        {PROTOCOL_AUDIO_KINDS.map((kind) => (
          <ProtocolAudioPanel key={`${user.id}-${kind}`} kind={kind} owner={user.id} />
        ))}
      </main>
    </div>
  );
}
