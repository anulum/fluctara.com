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
  /** Key that sections and facts cite. */
  key: string;
  /** Full bibliographic citation. */
  citation: string;
  /** Stable identifier such as a DOI link, or empty. */
  url: string;
}

/** A block of an entry under one evidence class; `sources` are keys into the entry's sources. */
export interface LearnSection {
  /** Section heading. */
  heading: string;
  /** How the section's statements are supported. */
  evidence: Evidence;
  /** Body text. */
  text: string;
  /** List items shown after the text. */
  items: string[];
  /** Keys of the cited sources. */
  sources: string[];
}

/** A labelled value under one evidence class. */
export interface LearnFact {
  /** Name of the value. */
  label: string;
  /** The value as displayed. */
  value: string;
  /** How the value is supported. */
  evidence: Evidence;
  /** Keys of the cited sources. */
  sources: string[];
}

/** What a list or search shows of an entry. */
export interface LearnEntrySummary {
  /** Library-wide identifier, `topic:key`. */
  id: string;
  /** Kind of entry. */
  topic: LearnTopic;
  /** Identifier within the topic. */
  key: string;
  /** Display name. */
  name: string;
  /** Glyph shown with the name; may be empty. */
  symbol: string;
  /** One-paragraph summary. */
  summary: string;
  /** Search terms. */
  keywords: string[];
  /** Every evidence class the entry uses. */
  evidence: Evidence[];
}

/** A full entry. */
export interface LearnEntry extends LearnEntrySummary {
  /** How the summary is supported. */
  summary_evidence: Evidence;
  /** Content blocks in order. */
  sections: LearnSection[];
  /** Labelled values. */
  facts: LearnFact[];
  /** Ids of other entries. */
  related: string[];
  /** Each change made to the text this entry was ported from, for audit against its origin. */
  corrections: string[];
  /** Every cited work, once each, in order of first citation. */
  sources: LearnSource[];
  /** Notice that every statement carries its evidence class and none is medical advice. */
  disclaimer: string;
}

/** Entries matching a topic and query. */
export interface LearnEntryList {
  /** Topic filter applied, or `null` for all topics. */
  topic: LearnTopic | null;
  /** Search text applied, or `null` for none. */
  query: string | null;
  /** Matching entries. */
  entries: LearnEntrySummary[];
  /** Notice that every statement carries its evidence class and none is medical advice. */
  disclaimer: string;
}

/** A learning-path step: a whole topic when `key` is null. */
export interface LearningStep {
  /** Topic of the step. */
  topic: LearnTopic;
  /** Entry key within the topic, or `null` for the whole topic. */
  key: string | null;
}

/** A suggested order through part of the library. */
export interface LearningPath {
  /** Identifier of the path. */
  key: string;
  /** Display name. */
  name: string;
  /** What the path covers. */
  description: string;
  /** Steps in reading order. */
  steps: LearningStep[];
}

/** Chart vocabulary that has no entry yet. */
export interface LearnGap {
  /** Topic the missing entry belongs to. */
  topic: LearnTopic;
  /** Key the entry would have. */
  key: string;
  /** Display name of the missing term. */
  name: string;
}

/** The library at a glance. */
export interface LearnIndex {
  /** Entry count per topic. */
  topics: Array<{
    /** The topic. */
    topic: LearnTopic;
    /** Number of entries in it. */
    count: number;
  }>;
  /** Each evidence class and what it means. */
  evidence: Array<{
    /** The evidence class. */
    evidence: Evidence;
    /** What statements under this class rest on. */
    description: string;
  }>;
  /** Suggested reading orders. */
  paths: LearningPath[];
  /** Chart vocabulary without an entry yet. */
  gaps: LearnGap[];
  /** Notice that every statement carries its evidence class and none is medical advice. */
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
export function parseEntryId(id: string): {
  /** Topic part of the id. */
  topic: LearnTopic;
  /** Key part of the id. */
  key: string;
} | null {
  const match = /^([a-z_]+):([a-z0-9_]+)$/.exec(id);
  if (!match) return null;
  const topic = LEARN_TOPICS.find((candidate) => candidate === match[1]);
  return topic ? { topic, key: match[2] } : null;
}

/** Typed calls to the Learn routes. */
export const learnApi = {
  /** Read the library index. */
  index: () => authenticatedJson<LearnIndex>("/api/v1/learn"),
  /** List entries of a topic, optionally filtered by a search query. */
  entries: (topic: LearnTopic | null, query: string) =>
    authenticatedJson<LearnEntryList>(entriesPath(topic, query)),
  /** Read one full entry. */
  entry: (topic: LearnTopic, key: string) =>
    authenticatedJson<LearnEntry>(
      `/api/v1/learn/entries/${encodeURIComponent(topic)}/${encodeURIComponent(key)}`,
    ),
};
