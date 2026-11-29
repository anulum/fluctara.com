// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Original render settings, explicit audition and optional tactile stem routing
"use client";

import { useMemo, useState } from "react";
import { AudioPlayer } from "@/components/AudioPlayer";
import { TactileStemPanel } from "@/components/TactileStemPanel";
import type { AudioGraph } from "@/lib/audio-graph";
import type { RenderedAudio, StudioRequest } from "@/lib/studio-request";
import { tactileRhythmFromStudioRequest } from "@/lib/tactile-stem";

/** Display inspected audio with its original settings, never the current editor draft. */
export function RenderResult({ src, request, audio }: {
  src: string;
  request: StudioRequest;
  audio: RenderedAudio;
}) {
  const [playing, setPlaying] = useState(false);
  const [audioGraph, setAudioGraph] = useState<AudioGraph | null>(null);
  const rhythm = useMemo(
    () => tactileRhythmFromStudioRequest(request.body as Readonly<Record<string, unknown>>),
    [request.body],
  );
  return <section aria-labelledby="studio-result-title" className="mt-8 rounded-xl border border-border p-4">
    <h3 id="studio-result-title" className="font-semibold">Result: {request.generator} · revision {request.revision}</h3>
    <p className="mt-2 text-sm text-muted">{audio.durationS.toFixed(3)} s · {audio.sampleRate} Hz · {audio.bitDepth}-bit · {audio.channels} channels</p>
    <p className="my-3 text-sm text-muted">Raw generated audio. Start at a low volume. Use Play to audition; this is not a mastered ambient programme.</p>
    <AudioPlayer
      src={src}
      showSignalVisuals
      onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)}
      onStop={() => setPlaying(false)}
      onEnded={() => setPlaying(false)}
      onGraphReady={setAudioGraph}
    />
    <TactileStemPanel sessionPlaying={playing} rhythm={rhythm} audioGraph={audioGraph} />
    <a href={src} download={`fluctara-${request.endpoint.replaceAll("/", "-")}-${request.digest.slice(0, 12)}.wav`}
      className="mt-4 inline-block text-sm text-accent underline">Download WAV</a>
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer">Original render settings</summary>
      <dl className="mt-2 grid grid-cols-2 gap-2">
        {Object.entries(request.body).map(([key, value]) => <div key={key}><dt className="text-muted">{key}</dt><dd>{Array.isArray(value) ? JSON.stringify(value) : value}</dd></div>)}
      </dl>
      <p className="mt-3 break-all text-xs text-muted">Configuration SHA-256: {request.digest}</p>
    </details>
  </section>;
}
