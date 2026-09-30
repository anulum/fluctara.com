// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Traditional readings alongside computed chart aspects.
"use client";

import { useEffect, useState } from "react";
import type { ChartBody, SkyAspect, SkyBody } from "@/lib/cosmic-sky-api";
import { canReadPlacement, learnReadingApi, type ChartReading } from "@/lib/learn-reading-api";
import { parseEntryId } from "@/lib/learn-api";
import { LearnLinks } from "./LearnLinks";
import { AspectList } from "./SkyDetails";
import { BODY_INFO, humanize } from "./sky-chart";

type Target = { kind: "placement"; body: SkyBody } | { kind: "aspect"; aspect: SkyAspect };
type Result = { status: "loading" } | { status: "error" } | { status: "ready"; reading: ChartReading };
interface Props {
  /** Exact snapshot moment; a new snapshot clears the previous selection. */
  context: string;
  /** Computed chart positions used for placement readings. */
  bodies: SkyBody[];
  /** Computed contacts used for aspect readings. */
  aspects: SkyAspect[];
  /** Body selected on the wheel or in the positions table. */
  selected: ChartBody | null;
  /** Open a related library entry in the parent COSMOS view. */
  onLearn?: (id: string) => void;
  /** Disable interpretation controls while a replacement chart is pending or failed. */
  unavailable?: boolean;
}

function ReadingResult({ target, onLearn, onRetry }: {
  target: Target;
  onLearn?: (id: string) => void;
  onRetry: () => void;
}) {
  const [result, setResult] = useState<Result>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    const pending = target.kind === "placement"
      ? learnReadingApi.placement(target.body, controller.signal)
      : learnReadingApi.aspect(target.aspect, controller.signal);
    void pending.then(
      (reading) => {
        if (current) setResult({ status: "ready", reading });
      },
      () => {
        if (current) setResult({ status: "error" });
      },
    );
    return () => {
      current = false;
      controller.abort();
    };
  }, [target]);

  if (result.status === "loading") return (
    <p role="status" className="mt-3 text-sm text-muted">Loading traditional reading…</p>
  );
  if (result.status === "error") return (
    <div role="alert" className="mt-3 text-sm">
      <p>Could not load this traditional reading.</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-2 min-h-11 cursor-pointer text-accent underline focus-visible:ring-2 focus-visible:ring-accent"
      >
        Retry reading
      </button>
    </div>
  );
  const reading = result.reading;
  return (
    <article aria-label="Traditional reading" className="mt-4 space-y-3 border-t border-border pt-3 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">Cultural tradition</p>
      <h4 className="font-semibold">{reading.title}</h4>
      {reading.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      <p className="text-xs text-muted">{reading.disclaimer}</p>
      <nav aria-label="Reading sources in Learn" className="flex flex-wrap gap-2">
        {reading.related.map((id) => {
          const entry = parseEntryId(id);
          if (!entry) return null;
          const label = `Learn: ${entry.topic === "house" ? `House ${entry.key}` : humanize(entry.key)}`;
          const style = "min-h-11 inline-flex items-center rounded-full border border-border px-3 text-sm text-accent focus-visible:ring-2 focus-visible:ring-accent";
          return onLearn ? (
            <button key={id} type="button" className={`${style} cursor-pointer`} onClick={() => onLearn(id)}>
              {label}
            </button>
          ) : (
            <a key={id} className={style} href={`/cosmos?view=learn&entry=${encodeURIComponent(id)}`}>
              {label}
            </a>
          );
        })}
      </nav>
    </article>
  );
}

function ChartReadingControls({ bodies, aspects, selected, onLearn }: Props) {
  const [target, setTarget] = useState<Target | null>(null);
  const [attempt, setAttempt] = useState(0);
  const body = bodies.find((item) => item.body === selected);
  return (
    <>
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
        Aspects{selected ? " of the selected body" : ""}
      </h3>
      <div className="mt-2">
        <AspectList
          aspects={aspects}
          selected={selected}
          onRead={(aspect) => setTarget({ kind: "aspect", aspect })}
        />
      </div>
      {body && (
        canReadPlacement(body) ? (
          <button
            type="button"
            onClick={() => setTarget({ kind: "placement", body })}
            className="mt-3 min-h-11 cursor-pointer rounded-lg border border-accent/50 px-3 text-sm text-accent focus-visible:ring-2 focus-visible:ring-accent"
          >
            Read {BODY_INFO[body.body].label} placement
          </button>
        ) : (
          <p role="note" className="mt-3 text-sm text-muted">
            A placement reading for {BODY_INFO[body.body].label} is not available in the library.
          </p>
        )
      )}
      <p className="mt-3 text-xs text-muted">
        Readings report cultural tradition, not measured effects or a description of a person.
        Select a body for its placement, or read a supported aspect.
      </p>
      {target && (
        <ReadingResult
          key={`${JSON.stringify(target)}:${attempt}`}
          target={target}
          onLearn={onLearn}
          onRetry={() => setAttempt((value) => value + 1)}
        />
      )}
      {body && onLearn && <LearnLinks body={body} aspects={aspects} onLearn={onLearn} />}
    </>
  );
}

/** Chart aspects and on-demand traditional readings, reset on every changed chart context. */
export function ChartReadings(props: Props) {
  // A changed moment, placement, house system or aspect set unmounts pending requests and prose.
  const key = JSON.stringify([props.context, props.bodies, props.aspects, props.selected]);
  return (
    <section aria-label="Chart aspects and readings" className="rounded-2xl border border-border bg-surface p-4">
      {props.unavailable ? (
        <p role="status" className="text-sm text-muted">
          Readings are available after the current chart has loaded successfully.
        </p>
      ) : <ChartReadingControls key={key} {...props} />}
    </section>
  );
}
