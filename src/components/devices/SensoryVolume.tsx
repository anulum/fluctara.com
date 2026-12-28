// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Device manager bridge to the on-demand sensory volume
"use client";

import { useEffect, useRef, useState } from "react";
import { acceptsPulseFrame, liveStateLabel, type DerivedSensorySite } from "@/lib/sensory-body-map";
import type { DeviceConnection, DeviceData } from "@/lib/api";
import type { BodyView } from "@/lib/sensory-body-map-data";
import "./sensory-volume.css";

type Viewer = ReturnType<typeof import("./sensory-volume.js").mountVolume>;

type Structure = Awaited<ReturnType<typeof import("./sensory-thorax.js").loadStructure>>;

type ReferenceCache = Map<string, Promise<NonNullable<Structure>["geometry"]>>;

/** Only an explicit reference address may open an anatomical layer. */
export function useStructureAddress(open: (mode: "on") => void) {
  const [structure, setStructure] = useState<Structure>(null);
  const [notice, setNotice] = useState("");
  const [cache] = useState<ReferenceCache>(() => new Map());
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const cancel = () => pending.current?.abort();
    async function follow() {
      cancel();
      setNotice("");
      setStructure(null);
      const hash = location.hash;
      if (!/^#structure(?:\/|$)/.test(hash)) return;
      pending.current = new AbortController();
      const { signal } = pending.current;
      for (const action of ["pointerdown", "input", "change", "keydown", "click"])
        window.addEventListener(action, cancel, { capture: true, signal });
      try {
        const { loadStructure, structureNotice } = await import("./sensory-thorax.js");
        const request = await loadStructure(hash, signal, cache);
        if (signal.aborted || hash !== location.hash) return;
        if (!request) {
          setNotice(structureNotice(hash));
          return;
        }
        setStructure(request);
        open("on");
      } catch {
        if (!signal.aborted) setNotice("Reference anatomy unavailable. The view is unchanged.");
      }
    }
    window.addEventListener("hashchange", follow);
    void follow();
    return () => {
      cancel();
      cache.clear();
      window.removeEventListener("hashchange", follow);
    };
  }, [cache, open]);
  return {
    /** Only public reference meshes are shared with this viewer. */
    cache,
    /** Drop the selected geometry even when the viewer failed before it could mount. */
    release() {
      pending.current?.abort();
      cache.clear();
      setStructure(null);
    },
    /** Structure of the current address; null until it is loaded or when the address names none. */
    structure,
    /** Message about an unknown structure or a failed download; empty otherwise. */
    notice,
  };
}

interface VolumeProps {
  referenceCache?: ReferenceCache;
  structure?: Structure;
  connections: Readonly<Record<string, DeviceConnection>>;
  frame: DeviceData | null;
  sites: readonly DerivedSensorySite[];
  route: readonly DerivedSensorySite[];
  selected?: string;
  /** A new object requests one camera adjustment, even for a repeated site. */
  focusRequest?: { readonly siteId: string };
  view: BodyView;
  controller?: string;
  phase: number;
  onPhase?: (index: number) => void;
  blocked: boolean;
  playing: boolean;
  reduced: boolean;
  onSelect: (id: string) => void;
  onUnavailable: (hadFocus: boolean) => void;
}

/** Any simulation flag rules out displaying the interval as a physical reading. */
function pulseLabel(connection: DeviceConnection, frame: DeviceData) {
  const simulated = connection.device_type === "synthetic_hr" || connection.simulated ||
    connection.recent_signals?.rr?.simulated || frame.frame?.source?.simulated;
  return simulated ? "Simulated" : connection.display_name;
}

// Only a connected heart-rate source may pace the illustration. The renderer
// checks freshness on every frame, including when polling stalls.
function pulseSource({ frame, connections, blocked }: VolumeProps) {
  if (blocked || !frame?.device_id || !frame.timestamp) return;
  const connection = connections[frame.device_id];
  const interval = frame.hr_rr_ms ?? frame.rr_intervals_ms?.at(-1);
  if (
    !connection ||
    !acceptsPulseFrame(connection) ||
    frame.timestamp < connection.connected_at ||
    !interval ||
    !Number.isFinite(interval) ||
    interval < 250 ||
    interval > 3000
  )
    return;
  return {
    interval,
    timestamp: frame.timestamp * 1000,
    source: pulseLabel(connection, frame),
  };
}

function pushState(viewer: Viewer, props: VolumeProps) {
  viewer.update({
    sites: props.sites.map((site) => ({
      id: site.spec.id,
      label: site.spec.label,
      output: site.spec.direction === "acts",
      route: props.route.includes(site),
      refused: site.liveState === "refused",
      state: site.liveState,
      stateLabel: liveStateLabel(site.liveState),
    })),
    selected: props.selected,
    focusRequest: props.focusRequest,
    controller: props.controller,
    onPhase: props.onPhase,
    phase: props.blocked ? 1 : props.phase,
    blocked: props.blocked,
    playing: props.playing,
    reduced: props.reduced,
    back: props.view === "posterior",
    scale: 1,
    bpm: 6,
    rr: pulseSource(props),
  });
}

/** Share the diagram selection and gate state while keeping GPU lifetime independent of polling. */
export function SensoryVolume(props: VolumeProps) {
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
    if (viewer.current) pushState(viewer.current, props);
  }, [props]);

  useEffect(() => {
    if (props.structure) viewer.current?.showStructure(props.structure);
  }, [props.structure]);

  useEffect(() => {
    let cancelled = false;
    const trigger = document.activeElement;
    const keyboard = trigger?.matches("button:focus-visible");
    // The unconditional host div is attached before this effect. Retain that mount
    // for focus recovery even while React is detaching its ref during cleanup.
    const container = host.current!;
    const start = container.getBoundingClientRect().top;
    const fail = () => {
      if (!cancelled) latest.current.onUnavailable(container.contains(document.activeElement));
    };
    void import("./sensory-volume.js")
      .then(({ mountVolume }) => {
        if (cancelled) return;
        // Mounting the controls can move the page through browser scroll anchoring.
        const moved = container.getBoundingClientRect().top !== start;
        viewer.current = mountVolume(
          container,
          (id: string) => latest.current.onSelect(id),
          fail,
          latest.current.referenceCache,
        );
        pushState(viewer.current, latest.current);
        if (latest.current.structure && !latest.current.structure.signal.aborted) {
          viewer.current.showStructure(latest.current.structure);
          return;
        }
        // The module can arrive after the reader scrolls or moves to a different control.
        if (document.activeElement !== trigger || moved) return;
        const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas[tabindex]");
        canvas?.scrollIntoView({ block: "center", behavior: "instant" });
        if (keyboard) canvas?.focus({ preventScroll: true });
      })
      .catch(fail);
    return () => {
      cancelled = true;
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, []);

  return <div className="w-full min-w-0" ref={host} />;
}
