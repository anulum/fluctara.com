// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Static, searchable visual discovery
"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { API_BASE } from "@/lib/config";
import type { VisualCatalogue, VisualFigure } from "@/lib/visual-catalogue";

type Category = "all" | VisualFigure["category"];

const CATEGORIES: ReadonlyArray<{ id: Category; label: string }> = [
  { id: "all", label: "All figures" },
  { id: "signal", label: "Signal views" },
  { id: "artistic", label: "Artistic fields" },
  { id: "stimulus", label: "Stimulus alternatives" },
];

function saleLabel(figure: VisualFigure): string {
  switch (figure.sale_state) {
    case "deliverable": return "Eligible for a separately qualified export";
    case "consent_gated": return "Live consent required · not exportable";
    case "contract_conflict": return "Live-only contract · not exportable";
    case "render_gap": return "Renderer unavailable · not exportable";
  }
}

function StaticPreview({ figure }: { figure: VisualFigure }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="flex aspect-video items-center justify-center border-b border-border bg-background p-4 text-center text-sm text-muted" role="img" aria-label={`Static ${figure.title} sample unavailable`}>
        Static sample unavailable; no playback is started.
      </div>
    );
  }
  return (
    <Image
      src={`${API_BASE}/api/v1/visual/previews/${encodeURIComponent(figure.id)}.svg`}
      width={320}
      height={180}
      unoptimized
      alt={`Static ${figure.title} sample`}
      onError={() => setFailed(true)}
      className="aspect-video w-full border-b border-border object-cover"
    />
  );
}

/** Static discovery only; no preview starts a visual dose or sends checkout data. */
export function VisualGallery({ catalogue }: { catalogue: VisualCatalogue }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category>("all");
  const figures = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return catalogue.figures.filter((figure) =>
      (category === "all" || figure.category === category) &&
      (query === "" || `${figure.title} ${figure.note} ${figure.implementation}`.toLocaleLowerCase().includes(query)),
    );
  }, [catalogue.figures, category, search]);
  const proposals = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return catalogue.proposed_figures.filter((item) =>
      (category === "all" || item.category === category) &&
      (query === "" || `${item.title} ${item.unavailable_reason}`.toLocaleLowerCase().includes(query)),
    );
  }, [catalogue.proposed_figures, category, search]);

  return (
    <div>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
        These motionless samples describe existing visual renderers. Signal views use declared
        example tones; computed fields are simulations, not photographs or measurements.
        Nothing on this page flashes, plays, exports or qualifies your display.
      </p>
      <p className="mt-3 text-sm"><a href="/studio" className="text-accent underline">Observe your audio in Studio</a>. Open signal visuals beside a saved timeline or generated audio; playback stays explicit.</p>
      <div className="mt-6 rounded-xl border border-border bg-surface p-4">
        <label htmlFor="visual-search" className="block text-sm font-medium">Search visual definitions</label>
        <input
          id="visual-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="mt-2 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          placeholder="Figure, renderer or description"
        />
        <fieldset className="mt-4">
          <legend className="text-sm font-medium">Category</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {CATEGORIES.map((choice) => (
              <button
                key={choice.id}
                type="button"
                aria-pressed={category === choice.id}
                onClick={() => setCategory(choice.id)}
                className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  category === choice.id ? "border-accent bg-accent/15 text-foreground" : "border-border text-muted hover:text-foreground"
                }`}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      <p className="mt-5 text-sm text-muted" role="status" aria-live="polite">
        {figures.length} of {catalogue.figures.length} visual definitions shown
      </p>
      {figures.length === 0 && proposals.length === 0 ? (
        <p className="mt-4 rounded-xl border border-border p-5 text-sm">No visual definitions match. Try another term or category.</p>
      ) : figures.length > 0 ? (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {figures.map((figure) => (
            <li key={figure.id} className="overflow-hidden rounded-xl border border-border bg-surface">
              <StaticPreview figure={figure} />
              <div className="p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  {figure.category === "signal" ? "Signal-derived sample" :
                    figure.category === "artistic" ? "Computed artistic field" : "Static stimulus alternative"}
                </p>
                <h2 className="mt-1 text-lg font-semibold">{figure.title}</h2>
                <p className="mt-2 text-sm leading-6 text-muted">{figure.note}</p>
                <dl className="mt-3 grid gap-1 text-xs leading-5">
                  <div><dt className="inline font-semibold">Renderer: </dt><dd className="inline">{figure.implementation} ({figure.render_path})</dd></div>
                  <div><dt className="inline font-semibold">File status: </dt><dd className="inline">{saleLabel(figure)}</dd></div>
                </dl>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {proposals.length > 0 ? (
        <section className="mt-8" aria-labelledby="proposed-visuals-title">
          <h2 id="proposed-visuals-title" className="text-lg font-semibold">Requested views not yet available</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {proposals.map((item) => (
              <li key={item.id} className="rounded-xl border border-border bg-surface p-4">
                <h3 className="font-semibold">{item.title}</h3>
                <p className="mt-2 text-sm text-muted">{item.unavailable_reason}</p>
                <p className="mt-2 text-xs font-medium">No preview, playback or export</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-8 rounded-xl border border-amber-500/40 bg-amber-500/10 p-5" aria-labelledby="qualified-output-title">
        <h2 id="qualified-output-title" className="font-semibold">Qualified visual output unavailable here</h2>
        <p className="mt-2 text-sm leading-6">{catalogue.qualified_output_reason} A still image is not evidence of emitted-light timing or safety.</p>
      </section>
      <p className="mt-4 text-xs text-muted">Visual catalogue schema v1 · implementation {catalogue.implementation_version}</p>
    </div>
  );
}
