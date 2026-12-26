// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Living Somatic Body Atlas (7 Chakras, 12 Local-Time TCM Meridians, 16 SCPN Layers)
"use client";
import { useState, useEffect } from "react";
import { EvidencePill } from "@/components/EvidencePill";
import { clockHour, inWindow, loadAtlas, type Catalogue } from "@/lib/body-atlas/client";

const button =
  "min-h-11 rounded-lg border border-border px-3 py-2 aria-pressed:border-accent aria-pressed:bg-accent/10";

/** Explore a reference layer or use the account clock without sending its zone. */
export function BodyAtlasWorkspace({ zone }: { zone: string }) {
  const [data, setData] = useState<Catalogue | null>(null);
  const [failed, setFailed] = useState(false);
  const [layer, setLayer] = useState(1);
  const [now, setNow] = useState(() => new Date());
  const [preview, setPreview] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void loadAtlas(controller.signal)
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    const refresh = () => setNow(new Date());
    document.addEventListener("visibilitychange", refresh, { signal: controller.signal });
    const timer = setInterval(refresh, 10000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  if (failed) return <p role="alert">The reference catalogue could not be verified.</p>;
  if (!data) return <p role="status">Loading atlas…</p>;
  let hour;
  try {
    hour = preview ?? clockHour(zone, now);
  } catch {
    return <p role="alert">Check your account time zone.</p>;
  }
  const chakra = data.chakras.find((c) => c.scpn_layers.includes(layer))!;
  const active = data.meridians.find((m) => inWindow(m, hour))!;
  return (
    <div className="space-y-6">
      <p>
        These are symbolic associations. They describe traditions and model layers. They do not
        measure anatomy or give health advice.
      </p>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Chakras and SCPN layers</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {data.chakras.map((c) => (
            <button
              type="button"
              className={button}
              key={c.id}
              aria-pressed={c === chakra}
              onClick={() => setLayer(c.scpn_layers[0])}
            >
              {c.name} · {c.sanskrit} <EvidencePill evidence={c.evidence_class} />
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 16 }, (_, i) => (
            <button
              type="button"
              className={button}
              key={i}
              onClick={() => setLayer(i + 1)}
              aria-pressed={layer === i + 1}
            >
              L{i + 1}
            </button>
          ))}
        </div>
        <p aria-live="polite">
          L{layer} · {chakra.name} · {chakra.location} · {chakra.element}{" "}
          <EvidencePill evidence={chakra.evidence_class} />
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Traditional meridian clock</h2>
        <p aria-live="polite">
          {zone} · {preview === null ? "Local hour" : "Preview"} {hour}:00 · {active.name}{" "}
          <EvidencePill evidence={active.evidence_class} />
        </p>
        <button
          type="button"
          className={button}
          disabled={preview === null}
          onClick={() => setPreview(null)}
        >
          Return to current hour
        </button>
        <div className="grid gap-2 sm:grid-cols-2">
          {data.meridians.map((m) => (
            <button
              type="button"
              className={button}
              key={m.id}
              aria-pressed={m === active}
              onClick={() => setPreview(m.peak_hour_start)}
            >
              {m.peak_hour_start}:00–{m.peak_hour_end}:00 · {m.name} ({m.abbreviation}){" "}
              <EvidencePill evidence={m.evidence_class} />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
