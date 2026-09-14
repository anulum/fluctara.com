// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed client for the Learn library routes.
import { authenticatedJson } from "./api";

/** Kinds of entry, in the order the backend lists them. */
export const LEARN_TOPICS = [
  "planet",
  "sign",
  "house",
  "aspect",
  "lunar_phase",
  "sacred_geometry",
  "rhythm",
  "brain_wave",
  "statistics",
] as const;

/** One kind of entry. */
export type LearnTopic = (typeof LEARN_TOPICS)[number];

/** How a statement is supported. */
export type Evidence =
  | "astronomy"
  | "mathematics"
  | "established_science"
  | "history"
  | "contested_research"
  | "cultural_tradition"
  | "esoteric_tradition";

/** A cited work; `url` is empty unless it is a stable identifier such as a DOI. */
export interface LearnSource {
  key: string;
  citation: string;
  url: string;
}

/** A block of an entry under one evidence class; `sources` are keys into the entry's sources. */
export interface LearnSection {
  heading: string;
  evidence: Evidence;
  text: string;
  items: string[];
  sources: string[];
}

/** A labelled value under one evidence class. */
export interface LearnFact {
  label: string;
  value: string;
  evidence: Evidence;
  sources: string[];
}

/** What a list or search shows of an entry. */
export interface LearnEntrySummary {
  id: string;
  topic: LearnTopic;
  key: string;
  name: string;
  symbol: string;
  summary: string;
  keywords: string[];
  evidence: Evidence[];
}

/** A full entry. */
export interface LearnEntry extends LearnEntrySummary {
  summary_evidence: Evidence;
  sections: LearnSection[];
  facts: LearnFact[];
  related: string[];
  corrections: string[];
  sources: LearnSource[];
  disclaimer: string;
}

/** Entries matching a topic and query. */
export interface LearnEntryList {
  topic: LearnTopic | null;
  query: string | null;
  entries: LearnEntrySummary[];
  disclaimer: string;
}

/** A learning-path step: a whole topic when `key` is null. */
export interface LearningStep {
  topic: LearnTopic;
  key: string | null;
}

/** A suggested order through part of the library. */
export interface LearningPath {
  key: string;
  name: string;
  description: string;
  steps: LearningStep[];
}

/** Chart vocabulary that has no entry yet. */
export interface LearnGap {
  topic: LearnTopic;
  key: string;
  name: string;
}

/** The library at a glance. */
export interface LearnIndex {
  topics: Array<{ topic: LearnTopic; count: number }>;
  evidence: Array<{ evidence: Evidence; description: string }>;
  paths: LearningPath[];
  gaps: LearnGap[];
  disclaimer: string;
}

/** Shortest search the entries route accepts. */
export const MIN_QUERY_LENGTH = 2;

/** Path of the entries route; a query shorter than the minimum is not sent. */
export function entriesPath(topic: LearnTopic | null, query: string): string {
  const params = new URLSearchParams();
  if (topic) params.set("topic", topic);
  const trimmed = query.trim();
  if (trimmed.length >= MIN_QUERY_LENGTH) params.set("q", trimmed.slice(0, 100));
  const text = params.toString();
  return `/api/v1/learn/entries${text ? `?${text}` : ""}`;
}

/** Split `topic:key` into its parts, or null when it is not a well-formed entry id. */
export function parseEntryId(id: string): { topic: LearnTopic; key: string } | null {
  const match = /^([a-z_]+):([a-z0-9_]+)$/.exec(id);
  if (!match) return null;
  const topic = LEARN_TOPICS.find((candidate) => candidate === match[1]);
  return topic ? { topic, key: match[2] } : null;
}

/** Typed calls to the Learn routes. */
export const learnApi = {
  index: () => authenticatedJson<LearnIndex>("/api/v1/learn"),
  entries: (topic: LearnTopic | null, query: string) =>
    authenticatedJson<LearnEntryList>(entriesPath(topic, query)),
  entry: (topic: LearnTopic, key: string) =>
    authenticatedJson<LearnEntry>(
      `/api/v1/learn/entries/${encodeURIComponent(topic)}/${encodeURIComponent(key)}`,
    ),
};
