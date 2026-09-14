// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Learn library view: search, entries with evidence labels, sources and paths.
"use client";

import { useEffect, useState } from "react";
import {
  LEARN_TOPICS,
  learnApi,
  parseEntryId,
  type Evidence,
  type LearnEntry,
  type LearnEntrySummary,
  type LearnIndex,
  type LearnTopic,
} from "@/lib/learn-api";

/** Display names of the entry topics. */
export const TOPIC_LABELS: Record<LearnTopic, string> = {
  planet: "Planets",
  sign: "Signs",
  house: "Houses",
  aspect: "Aspects",
  lunar_phase: "Lunar phases",
  sacred_geometry: "Sacred geometry",
  rhythm: "Rhythms",
  brain_wave: "Brain waves",
  statistics: "Statistics",
};

/** Display names of the evidence classes. */
export const EVIDENCE_LABELS: Record<Evidence, string> = {
  astronomy: "Astronomy",
  mathematics: "Mathematics",
  established_science: "Established science",
  history: "History",
  contested_research: "Contested research",
  cultural_tradition: "Cultural tradition",
  esoteric_tradition: "Esoteric tradition",
};

const EVIDENCE_CLASSES: Record<Evidence, string> = {
  astronomy: "border-accent/50 bg-accent/10 text-foreground",
  mathematics: "border-accent/50 bg-accent/10 text-foreground",
  established_science: "border-accent/50 bg-accent/10 text-foreground",
  history: "border-sky-500/50 bg-sky-500/10 text-foreground",
  contested_research: "border-amber-500/60 bg-amber-500/10 text-amber-300",
  cultural_tradition: "border-violet-500/60 bg-violet-500/10 text-violet-300",
  esoteric_tradition: "border-violet-500/60 bg-violet-500/10 text-violet-300",
};

/** Whether an entry symbol is a glyph to set beside the name rather than a phrase. */
export function isGlyph(symbol: string): boolean {
  return symbol.length > 0 && [...symbol].length <= 2;
}

/** A small label naming how a statement is supported. */
export function EvidenceBadge({ evidence }: { evidence: Evidence }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${EVIDENCE_CLASSES[evidence]}`}
    >
      {EVIDENCE_LABELS[evidence]}
    </span>
  );
}

function EntryDetail({
  entry,
  names,
  onSelect,
}: {
  entry: LearnEntry;
  names: Map<string, string>;
  onSelect: (id: string) => void;
}) {
  const citations = new Map(entry.sources.map((source, index) => [source.key, index + 1]));
  const marks = (keys: string[]) =>
    keys.length > 0 ? (
      <sup className="ml-1 text-xs text-muted">[{keys.map((key) => citations.get(key)).join(", ")}]</sup>
    ) : null;
  return (
    <article aria-labelledby="learn-entry-heading" className="space-y-5">
      <header>
        <p className="text-xs uppercase tracking-wide text-muted">{TOPIC_LABELS[entry.topic]}</p>
        <h3 id="learn-entry-heading" className="mt-1 text-2xl font-semibold">
          {isGlyph(entry.symbol) && (
            <span aria-hidden="true" className="mr-2">
              {entry.symbol}
            </span>
          )}
          {entry.name}
        </h3>
        {entry.symbol && !isGlyph(entry.symbol) && <p className="text-sm text-muted">{entry.symbol}</p>}
        <p className="mt-2">
          {entry.summary} <EvidenceBadge evidence={entry.summary_evidence} />
        </p>
        <p className="mt-2 text-sm text-muted">{entry.keywords.join(" · ")}</p>
      </header>

      {entry.facts.length > 0 && (
        <dl className="grid gap-x-4 gap-y-2 rounded-xl border border-border bg-surface-2/40 p-4 text-sm sm:grid-cols-[auto_1fr]">
          {entry.facts.map((fact) => (
            <div key={fact.label} className="contents">
              <dt className="font-medium text-muted">{fact.label}</dt>
              <dd className="min-w-0">
                {fact.value} <EvidenceBadge evidence={fact.evidence} />
                {marks(fact.sources)}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {entry.sections.map((section) => (
        <section key={section.heading} aria-label={section.heading}>
          <h4 className="flex flex-wrap items-center gap-2 font-semibold">
            {section.heading} <EvidenceBadge evidence={section.evidence} />
            {marks(section.sources)}
          </h4>
          {section.text && <p className="mt-1 text-sm leading-6">{section.text}</p>}
          {section.items.length > 0 && (
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}

      {entry.related.length > 0 && (
        <nav aria-label="Related entries">
          <h4 className="font-semibold">Related</h4>
          <ul className="mt-2 flex flex-wrap gap-2">
            {entry.related.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onSelect(id)}
                  className="min-h-11 cursor-pointer rounded-full border border-border px-3 text-sm hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {names.get(id) ?? id}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {entry.sources.length > 0 && (
        <section aria-label="Sources">
          <h4 className="font-semibold">Sources</h4>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-muted">
            {entry.sources.map((source) => (
              <li key={source.key}>
                {source.citation}
                {source.url && (
                  <>
                    {" "}
                    <a href={source.url} target="_blank" rel="noreferrer" className="text-accent underline-offset-4 hover:underline">
                      {source.url}
                    </a>
                  </>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {entry.corrections.length > 0 && (
        <details className="rounded-xl border border-border p-4 text-sm">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">
            Changes from the ported compilation ({entry.corrections.length})
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
            {entry.corrections.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
      )}

      <p className="text-xs text-muted">{entry.disclaimer}</p>
    </article>
  );
}

function Overview({
  index,
  onSelect,
  onTopic,
}: {
  index: LearnIndex;
  onSelect: (id: string) => void;
  onTopic: (topic: LearnTopic) => void;
}) {
  return (
    <div className="space-y-6">
      <section aria-labelledby="learn-evidence-heading">
        <h3 id="learn-evidence-heading" className="text-lg font-semibold">
          How to read the labels
        </h3>
        <ul className="mt-3 space-y-2 text-sm">
          {index.evidence.map((row) => (
            <li key={row.evidence} className="flex flex-wrap items-center gap-2">
              <EvidenceBadge evidence={row.evidence} /> {row.description}
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="learn-paths-heading">
        <h3 id="learn-paths-heading" className="text-lg font-semibold">
          Learning paths
        </h3>
        <ul className="mt-3 space-y-4">
          {index.paths.map((path) => (
            <li key={path.key}>
              <p className="font-medium">{path.name}</p>
              <p className="text-sm text-muted">{path.description}</p>
              <ol className="mt-2 flex flex-wrap gap-2">
                {path.steps.map((step) => (
                  <li key={`${step.topic}:${step.key ?? "all"}`}>
                    <button
                      type="button"
                      onClick={() =>
                        step.key ? onSelect(`${step.topic}:${step.key}`) : onTopic(step.topic)
                      }
                      className="min-h-11 cursor-pointer rounded-full border border-border px-3 text-sm hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {step.key ? step.key.replace(/_/g, " ") : TOPIC_LABELS[step.topic]}
                    </button>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
      </section>
      {index.gaps.length > 0 && (
        <p className="text-sm text-muted">
          Not written yet: {index.gaps.map((gap) => gap.name).join(", ")}. These entries will be
          researched before they are added.
        </p>
      )}
      <p className="text-xs text-muted">{index.disclaimer}</p>
    </div>
  );
}

/** The Learn library: search and topic filter beside an entry or the library overview. */
export function LearnView({
  entryId,
  onSelect,
}: {
  entryId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [index, setIndex] = useState<LearnIndex | null>(null);
  const [topic, setTopic] = useState<LearnTopic | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<LearnEntrySummary[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [entry, setEntry] = useState<LearnEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    Promise.all([learnApi.index(), learnApi.entries(null, "")])
      .then(([loaded, all]) => {
        if (!current) return;
        setIndex(loaded);
        setNames(new Map(all.entries.map((item) => [item.id, item.name])));
      })
      .catch((reason: unknown) => {
        if (current) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      current = false;
    };
  }, [reload]);

  useEffect(() => {
    let current = true;
    learnApi
      .entries(topic, query)
      .then((list) => {
        if (current) setResults(list.entries);
      })
      .catch((reason: unknown) => {
        if (current) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      current = false;
    };
  }, [topic, query, reload]);

  const parsed = entryId ? parseEntryId(entryId) : null;
  const gap = parsed ? index?.gaps.find((row) => row.topic === parsed.topic && row.key === parsed.key) : undefined;

  useEffect(() => {
    const target = entryId ? parseEntryId(entryId) : null;
    if (!target || gap || !index) return;
    let current = true;
    learnApi
      .entry(target.topic, target.key)
      .then((loaded) => {
        if (current) setEntry(loaded);
      })
      .catch((reason: unknown) => {
        if (current) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      current = false;
    };
  }, [entryId, gap, index, reload]);

  const shown = entry && entry.id === entryId ? entry : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <aside aria-label="Find an entry" className="min-w-0 space-y-4">
        <label className="block text-sm font-medium">
          Search the library
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="e.g. Saturn return"
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface px-3"
          />
        </label>
        <label className="block text-sm font-medium">
          Topic
          <select
            value={topic ?? ""}
            onChange={(event) => setTopic((event.target.value || null) as LearnTopic | null)}
            className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface px-3"
          >
            <option value="">All topics</option>
            {LEARN_TOPICS.map((key) => (
              <option key={key} value={key}>
                {TOPIC_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
        {entryId && (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="min-h-11 cursor-pointer text-sm text-accent underline-offset-4 hover:underline"
          >
            Back to the overview
          </button>
        )}
        <ul aria-label="Entries" className="max-h-[32rem] space-y-1 overflow-y-auto pr-1">
          {results.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                aria-pressed={item.id === entryId}
                className={`flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  item.id === entryId ? "bg-accent/15 font-semibold" : "hover:bg-surface-2"
                }`}
              >
                {isGlyph(item.symbol) && (
                  <span aria-hidden="true" className="w-5 text-center">
                    {item.symbol}
                  </span>
                )}
                <span className="min-w-0">{item.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {results.length === 0 && index && <p className="text-sm text-muted">No entries match.</p>}
      </aside>

      <section aria-label="Learn entry" className="min-w-0 rounded-2xl border border-border bg-surface p-5">
        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-red-500/50 bg-red-500/10 p-3 text-sm">
            {error}{" "}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setReload((value) => value + 1);
              }}
              className="min-h-11 cursor-pointer font-semibold underline"
            >
              Retry
            </button>
          </div>
        )}
        {!index && !error && <p className="text-sm text-muted">Loading the library…</p>}
        {index && entryId && !parsed && (
          <p className="text-sm text-muted">“{entryId}” is not an entry of the library.</p>
        )}
        {index && gap && (
          <p className="text-sm">
            <span className="font-semibold">{gap.name}</span> has no entry yet. It will be researched
            and written before it is added.
          </p>
        )}
        {index && parsed && !gap && !shown && !error && <p className="text-sm text-muted">Loading the entry…</p>}
        {index && shown && <EntryDetail entry={shown} names={names} onSelect={onSelect} />}
        {index && !entryId && (
          <Overview
            index={index}
            onSelect={onSelect}
            onTopic={(chosen) => {
              setTopic(chosen);
              setQuery("");
            }}
          />
        )}
      </section>
    </div>
  );
}
