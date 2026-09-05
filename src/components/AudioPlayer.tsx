// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared audio player: transport, volume, balance, oscilloscope
"use client";

import { useEffect, useRef, useState } from "react";
import { createAudioGraph, type AudioGraph } from "@/lib/audio-graph";
import { WaveformScope } from "./WaveformScope";

function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function crossOriginMode(src: string): "anonymous" | undefined {
  return /^https?:\/\//.test(src) ? "anonymous" : undefined;
}

/** Activated source and its account-bound start/cancellation transitions. */
export interface PreparedAudio {
  src: string;
  started: () => Promise<void>;
  cancel: () => Promise<void>;
}

interface AudioPlayerProps {
  src: string | null;
  prepareSource?: (intent: string) => Promise<PreparedAudio>;
  autoPlay?: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onEnded?: () => void;
  onTimeUpdate?: (currentTime: number) => void;
}

function AudioPlayerForSource({
  src,
  autoPlay = false,
  prepareSource,
  onPlay,
  onPause,
  onStop,
  onEnded,
  onTimeUpdate,
}: AudioPlayerProps & { src: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const graphRef = useRef<AudioGraph | null>(null);
  const preparedRef = useRef<PreparedAudio | null>(null);
  const intentRef = useRef<string | null>(null);
  const generationRef = useRef(0);
  const pendingRef = useRef(false);
  const confirmedRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [balance, setBalance] = useState(0);
  const [playbackStatus, setPlaybackStatus] = useState("Playback ready");

  const ensureGraph = (): AudioGraph | null => {
    const audio = audioRef.current;
    if (audio && !graphRef.current) {
      const graph = createAudioGraph(audio);
      if (graph) {
        graph.setVolume(volume);
        graph.setBalance(balance);
        graphRef.current = graph;
        setAnalyser(graph.analyser);
      }
    }
    return graphRef.current;
  };

  const play = async () => {
    const audio = audioRef.current;
    if (!audio || pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    const generation = generationRef.current;
    try {
      const graph = ensureGraph();
      if (graph) await graph.resume();
      else audio.volume = volume;
      if (generation !== generationRef.current) return;
      if (prepareSource && !preparedRef.current) {
        intentRef.current ??= crypto.randomUUID();
        const prepared = await prepareSource(intentRef.current);
        if (generation !== generationRef.current) {
          void prepared.cancel().catch(() => undefined);
          return;
        }
        preparedRef.current = prepared;
        audio.src = prepared.src;
      }
      await audio.play();
      if (generation !== generationRef.current) return;
      if (!confirmedRef.current && preparedRef.current) {
        confirmedRef.current = true;
        // Playback is already running; acknowledgement failure must not stop it.
        void preparedRef.current.started().catch(() => undefined);
      }
    } catch (failure) {
      if (generation === generationRef.current) {
        if (preparedRef.current && !confirmedRef.current) releaseSource();
        setError(failure instanceof Error ? failure.message : "Could not start audio");
        setPlaybackStatus("Playback could not start. Try Play again.");
      }
    } finally {
      if (generation === generationRef.current) {
        pendingRef.current = false;
        setPending(false);
      }
    }
  };
  const releaseSource = () => {
    generationRef.current += 1;
    pendingRef.current = false;
    setPending(false);
    const prepared = preparedRef.current;
    preparedRef.current = null;
    intentRef.current = null;
    confirmedRef.current = false;
    if (prepared) void prepared.cancel().catch(() => undefined);
    if (prepareSource) audioRef.current?.removeAttribute("src");
  };
  const pause = () => {
    audioRef.current?.pause();
    setPlaybackStatus("Playback paused");
  };
  const stop = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    releaseSource();
    setPlaying(false);
    setCurrentTime(0);
    setPlaybackStatus("Playback stopped");
    onStop?.();
  };
  const seek = (time: number) => {
    if (audioRef.current) audioRef.current.currentTime = time;
    setCurrentTime(time);
  };

  const applyVolume = (value: number) => {
    setVolume(value);
    if (graphRef.current) graphRef.current.setVolume(value);
    else if (audioRef.current) audioRef.current.volume = value;
  };
  const applyBalance = (value: number) => {
    setBalance(value);
    graphRef.current?.setBalance(value);
  };

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active && autoPlay) void play();
    });
    return () => { active = false; };
    // Autoplay must fire on a new source only, not when transport state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  useEffect(() => () => {
    generationRef.current += 1;
    const prepared = preparedRef.current;
    if (prepared) void prepared.cancel().catch(() => undefined);
    graphRef.current?.dispose();
  }, []);

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <audio
        ref={audioRef}
        src={prepareSource ? undefined : src}
        crossOrigin={crossOriginMode(src)}
        onPlay={() => {
          setPlaying(true);
          setPlaybackStatus("Playback started");
          onPlay?.();
        }}
        onPause={() => {
          setPlaying(false);
          onPause?.();
        }}
        onEnded={() => {
          releaseSource();
          setPlaying(false);
          setPlaybackStatus("Playback complete");
          onEnded?.();
        }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          onTimeUpdate?.(t);
        }}
      />

      {error && <p role="alert" className="mb-3 text-sm text-red-400">{error}</p>}

      <p className="sr-only" aria-live="polite" role="status">
        {playbackStatus}
      </p>
      <WaveformScope analyser={analyser} active={playing} />

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          onClick={() => (playing ? pause() : void play())}
          aria-label={playing ? "Pause" : "Play"}
          disabled={pending}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-accent to-accent-2 text-white"
        >
          {playing ? "⏸" : "▶"}
        </button>
        <button
          onClick={stop}
          aria-label="Stop"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border text-muted hover:text-foreground"
        >
          ■
        </button>
        <span className="shrink-0 font-mono text-xs text-muted">
          {fmtClock(currentTime)} / {fmtClock(duration)}
        </span>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(currentTime, duration || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Seek"
          className="min-w-32 flex-1 accent-accent"
        />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="flex items-center gap-3 text-xs text-muted">
          <span className="w-16 shrink-0">Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => applyVolume(Number(e.target.value))}
            aria-label="Volume"
            className="flex-1 accent-accent"
          />
          <span className="w-10 text-right font-mono">{Math.round(volume * 100)}%</span>
        </label>
        <label className="flex items-center gap-3 text-xs text-muted">
          <span className="w-16 shrink-0">Balance</span>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.01}
            value={balance}
            onChange={(e) => applyBalance(Number(e.target.value))}
            aria-label="Balance"
            className="flex-1 accent-accent"
          />
          <span className="w-10 text-right font-mono">
            {balance === 0 ? "C" : `${balance < 0 ? "L" : "R"}${Math.round(Math.abs(balance) * 100)}`}
          </span>
        </label>
      </div>
    </div>
  );
}

/** Render transport, level, balance, status, and decorative waveform controls. */
export function AudioPlayer(props: AudioPlayerProps) {
  if (!props.src) return null;
  return <AudioPlayerForSource key={props.src} {...props} src={props.src} />;
}
