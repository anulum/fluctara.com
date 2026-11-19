// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Opt-in actual signal workspace, preserving audio ownership
"use client";
import { useEffect, useRef, useState } from "react";
import type { AudioObservationReader } from "@/lib/audio-observation";
import { isDocumentReducedMotion } from "@/lib/visual-dose";
import { createVisualRuntime, type VisualRuntime, type VisualRuntimeEvent, type VisualRuntimeOptions } from "@/lib/visuals/visual-runtime";
import { VisualControls } from "./VisualControls";

const INITIAL: VisualRuntimeOptions = { scene: "waveform", channel: "left", quality: "medium", palette: "cyan",
  binding: "rms", seed: 1, fftSize: 2048, lowerHz: 200, upperHz: 2000 };

/** Present a current observation using explicit units and the available host-clock limits. */
function Readout({ event, channel }: { event: VisualRuntimeEvent; channel: "left" | "right" }) {
  if (event.status !== "drawing") return null;
  const { receipt: value } = event, metrics = value.metrics;
  return <dl className="mt-3 grid grid-cols-1 gap-2 break-words text-xs sm:grid-cols-2" aria-label="Signal measurements">
    <div><dt>RMS · digital full scale</dt><dd aria-label={channel === "left" ? "Left channel RMS" : "Right channel RMS"}>{metrics.rms.toFixed(4)}</dd></div>
    <div><dt>Peak · digital full scale</dt><dd>{metrics.peak.toFixed(4)}</dd></div>
    <div><dt>Strongest bin</dt><dd>{metrics.peakHz === null ? "Silence" : `${metrics.peakHz.toFixed(2)} Hz · ${metrics.peakDb.toFixed(1)} analyser dB`}</dd></div>
    <div><dt>Native FFT</dt><dd>{value.sampleRateHz} Hz · {metrics.binWidthHz.toFixed(2)} Hz/bin · {metrics.windowMs.toFixed(2)} ms · Blackman · smoothing 0</dd></div>
    <div><dt>Stereo correlation</dt><dd>{metrics.correlation === null ? "Unavailable for silence" : metrics.correlation.toFixed(4)}</dd></div>
    <div><dt>Right − left phase at peak</dt><dd>{metrics.relativePhaseRad === null ? "Unavailable for silence" : `${metrics.relativePhaseRad.toFixed(4)} rad`}</dd></div>
    <div><dt>Band energy · squared native magnitude</dt><dd>{metrics.bandEnergy.toFixed(6)}</dd></div>
    <div><dt>Content position</dt><dd>frame {value.frame} · epoch {value.epoch}</dd></div>
    <div><dt>Host drawing offset estimate</dt><dd>{value.hostOffsetMs === null ? "Output mapping unavailable" : `${value.hostOffsetMs.toFixed(2)} ms`}</dd></div>
    <div><dt>Observation / drawing clocks</dt><dd>{value.readTimeMs.toFixed(2)} / {value.drawTimeMs.toFixed(2)} ms · audio {value.contextTimeS.toFixed(4)} s</dd></div>
    <div><dt>Scheduling</dt><dd>{value.quality} · {value.droppedFrames} missed intervals · {value.coherentRead ? "clock stable during read" : "clock advanced during read"}</dd></div>
    <div><dt>Spectrogram context time</dt><dd>{value.historyStartS?.toFixed(3)}–{value.historyEndS?.toFixed(3)} s</dd></div>
  </dl>;
}

/** Own one optional display; mounting it never starts an audio context or player. */
function Workspace({ source }: { source: AudioObservationReader }) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const container = useRef<HTMLDivElement | null>(null);
  const runtime = useRef<VisualRuntime | null>(null);
  const [options, setOptions] = useState(INITIAL);
  const [paused, setPaused] = useState(() => isDocumentReducedMotion());
  const [event, setEvent] = useState<VisualRuntimeEvent>({ status: "waiting" });
  const [fullscreen, setFullscreen] = useState(false), [fullscreenError, setFullscreenError] = useState(false);
  useEffect(() => {
    if (!canvas) return;
    const owned = createVisualRuntime(canvas, source, INITIAL, setEvent,
      isDocumentReducedMotion());
    runtime.current = owned;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reduce = () => { if (isDocumentReducedMotion()) { owned.pause(true); setPaused(true); } };
    const observer = new MutationObserver(reduce);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-reduce-motion"] });
    const full = () => setFullscreen(document.fullscreenElement === (container.current?.closest("[data-audio-workspace]") ?? container.current));
    const escape = (event: KeyboardEvent) => {
      const target = container.current?.closest("[data-audio-workspace]") ?? container.current;
      if (event.key === "Escape" && document.fullscreenElement === target) {
        void document.exitFullscreen().catch(() => setFullscreenError(true));
      }
    };
    query.addEventListener("change", reduce); document.addEventListener("fullscreenchange", full);
    document.addEventListener("keydown", escape);
    return () => { runtime.current = null; owned.dispose(); observer.disconnect(); query.removeEventListener("change", reduce); document.removeEventListener("fullscreenchange", full); document.removeEventListener("keydown", escape); };
  }, [canvas, source]);
  /** Enter or leave native full-screen with a visible refusal and independent transport. */
  const toggleFullscreen = async () => {
    setFullscreenError(false);
    try {
      const target = container.current?.closest("[data-audio-workspace]") ?? container.current;
      if (document.fullscreenElement === target) await document.exitFullscreen(); else await target?.requestFullscreen();
    }
    catch { setFullscreenError(true); }
  };
  const status = event.status === "waiting" ? "Start audio to observe its signal. Use the existing player or resume paused audio."
    : event.status === "hidden" ? "Visual observation suspended while the tab is hidden."
    : event.status === "paused" ? "Visuals paused. Audio controls remain available."
    : event.status === "failed" ? event.message
    : event.receipt.transportAdvancing ? "Observing actual audio signal." : "Paused audio snapshot. Samples describe the held native window; content position is frozen.";
  return <section aria-label="Signal visuals" ref={container} className="mt-3 max-h-screen overflow-auto rounded border border-border bg-background p-3">
    <p role="status" aria-label="Signal visual status">{status}</p>
    <div className="my-3 flex flex-wrap gap-3">
      <button type="button" className="min-h-11 rounded-lg border border-border max-w-full break-words px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50" disabled={event.status === "failed"} onClick={() => { runtime.current?.pause(!paused); setPaused(!paused); }}>{paused ? "Resume visuals" : "Pause visuals"}</button>
      <button type="button" className="min-h-11 rounded-lg border border-border max-w-full break-words px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50" disabled={event.status === "failed"} onClick={() => { runtime.current?.pause(true); setPaused(true); runtime.current?.snapshot(); }}>Static snapshot</button>
      <button type="button" className="min-h-11 rounded-lg border border-border max-w-full break-words px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50" onClick={() => void toggleFullscreen()}>{fullscreen ? "Exit visual fullscreen" : "Visual fullscreen"}</button>
    </div>
    {fullscreenError && <p role="alert">Fullscreen is unavailable. Continue in this view.</p>}
    <VisualControls options={options} change={next => { setOptions(next); runtime.current?.update(next); }}/>
    <canvas ref={setCanvas} width={640} height={240} role="img" aria-label={`${options.scene} of actual ${options.channel} audio`}
      className="mt-4 block h-auto w-full"/>
    <p className="mt-2 text-xs">{options.scene === "waveform" ? "Time: 0 to one FFT window · amplitude ±1 digital full scale · extrema per pixel column."
      : options.scene === "spectrum" || options.scene === "spectrogram" ? "Frequency: 0 Hz to Nyquist · −100 to 0 analyser dB; columns retain bin maxima. Spectrogram: older rows at top."
      : options.scene === "lissajous" ? "Horizontal: left · vertical: right · digital amplitude ±1; paired samples."
      : "Seeded artistic interpretation; selected binding changes pixels only."}</p>
    <Readout event={event} channel={options.channel}/>
    <p className="mt-3 text-xs text-muted">Browser-only visuals cannot be exported. Analyser sample boundaries and display photon time are unavailable. Host clock estimates are not acoustic SPL or physical display latency.</p>
  </section>;
}

/** Explicitly open and close signal observation alongside the existing audio controls. */
export function SignalVisuals({ source }: { source: AudioObservationReader }) {
  const [open, setOpen] = useState(false);
  return <div className="mt-4">
    <button type="button" className="min-h-11 rounded-lg border border-border max-w-full break-words px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide signal visuals" : "Show signal visuals"}</button>
    {open && <Workspace source={source}/>}
  </div>;
}
