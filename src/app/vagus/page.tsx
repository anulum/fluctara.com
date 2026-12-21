// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Vagal rhythms: play a slow rhythm on an adjustable audible carrier, live or as a file.
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { AudioResources } from "@/components/AudioResources";
import { VagalPlayer, type VagalPlaybackEnvelope } from "@/components/VagalPlayer";
import { WebHidHapticsPanel } from "@/components/WebHidHapticsPanel";

const IDLE_ENVELOPE: VagalPlaybackEnvelope = {
  playing: false,
  rhythmHz: 1,
  intensity: 0.5,
};

/** Signed-in screen for live vagal rhythm playback and matching WAV renders. */
export default function VagusPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const [sessionEnvelope, setSessionEnvelope] = useState<VagalPlaybackEnvelope>(IDLE_ENVELOPE);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const handlePlaybackChange = useCallback((next: VagalPlaybackEnvelope) => {
    setSessionEnvelope(next);
  }, []);

  if (!hydrated || !user) {
    return <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>;
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Vagal rhythms</h2>
        <p className="mt-1 text-sm text-muted">
          Rhythms of 0.1 to 25 Hz are too slow to hear as tones, so they ride on an audible carrier. Change
          the carrier, the rhythm and how it reaches your ears while it plays; render the same sound as a WAV
          when it is right.
        </p>
        <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-400">
          A listening tool, not a medical treatment. Keep the volume low and comfortable, and stop if you feel
          unwell.
        </p>
        <AudioResources key={`resources:${user.id}`} owner={user.id} />
        <VagalPlayer key={`player:${user.id}`} owner={user.id} onPlaybackChange={handlePlaybackChange} />
        <WebHidHapticsPanel sessionEnvelope={sessionEnvelope} />
      </main>
    </div>
  );
}
