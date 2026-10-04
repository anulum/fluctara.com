// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Workspace reference wire validation
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { StudioProjectError, studioProjects, type StudioDocument, type StudioProjectContent, type StudioProjectRevision } from "@/lib/studio-projects";

/** Explicit states distinguish a local draft, active write and a recoverable failed write. */
export type StudioSavePhase = "new" | "dirty" | "saving" | "saved" | "error" | "offline" | "conflict";

/** Draft, save state and actions of one mounted Studio project. */
export interface StudioProjectState<Content extends StudioDocument = StudioProjectContent> {
  /** Current local draft, including edits not yet saved. */
  draft: Content;
  /** Latest revision the server confirmed, or null before the first save. */
  committed: StudioProjectRevision<Content> | null;
  /** Save lifecycle of the draft. */
  phase: StudioSavePhase;
  /** User-facing reason for the last validation or save failure, or null. */
  error: string | null;
  /** Whether an earlier draft can be restored. */
  canUndo: boolean;
  /** Replace the draft and schedule an automatic save. */
  change: (next: Content) => void;
  /** Restore the previous draft from the bounded undo history. */
  undo: () => void;
  /** Validate and save the draft now; resolves to the confirmed revision or null when refused. */
  save: () => Promise<StudioProjectRevision<Content> | null>;
}

/** Own one mounted project's edits, immutable retry intent and bounded undo history. */
export function useStudioProject<Content extends StudioDocument>(content: Content, initial: StudioProjectRevision<Content> | null = null, validate?: (draft: Content) => string | null): StudioProjectState<Content> {
  const [draft, setDraft] = useState(content);
  const [committed, setCommitted] = useState(initial);
  const [phase, setPhase] = useState<StudioSavePhase>(initial ? "saved" : "new");
  const [error, setError] = useState<string | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const draftRef = useRef(content);
  const committedRef = useRef(initial);
  const phaseRef = useRef(phase);
  const undoRef = useRef<Content[]>([]);
  const busy = useRef(false);
  const intent = useRef<{content: Content; key: string; previous: StudioProjectRevision<Content> | null} | null>(null);
  const lifetime = useRef({ active: true, controller: new AbortController() });

  const transition = useCallback((next: StudioSavePhase) => { phaseRef.current = next; setPhase(next); }, []);
  useEffect(() => {
    const owner = { active: true, controller: new AbortController() };
    lifetime.current = owner;
    return () => { owner.active = false; owner.controller.abort(); };
  }, []);

  const change = useCallback((next: Content) => {
    if (JSON.stringify(next) === JSON.stringify(draftRef.current)) return;
    undoRef.current = [...undoRef.current.slice(-49), structuredClone(draftRef.current)];
    setUndoCount(undoRef.current.length);
    draftRef.current = structuredClone(next); setDraft(draftRef.current);
    if (!busy.current && !intent.current) transition("dirty");
  }, [transition]);

  const undo = useCallback(() => {
    const previous = undoRef.current.pop();
    if (!previous) return;
    setUndoCount(undoRef.current.length);
    draftRef.current = previous; setDraft(previous);
    if (!busy.current && !intent.current) transition("dirty");
  }, [transition]);

  const save = useCallback(async (): Promise<StudioProjectRevision<Content> | null> => {
    const owner = lifetime.current;
    if (!owner.active || busy.current || phaseRef.current === "conflict") return null;
    if (phaseRef.current === "saved") return committedRef.current;
    const validationError = validate?.(intent.current?.content ?? draftRef.current);
    if (validationError) { setError(validationError); transition("error"); return null; }
    busy.current = true;
    intent.current ??= { content: structuredClone(draftRef.current), key: crypto.randomUUID(), previous: committedRef.current };
    const operation = intent.current;
    const submittedDraft = draftRef.current;
    const submittingCurrent = JSON.stringify(submittedDraft) === JSON.stringify(operation.content);
    transition("saving"); setError(null);
    try {
      const result = await studioProjects.save(operation.content, operation.key, operation.previous, owner.controller.signal);
      if (!owner.active) return null;
      intent.current = null;
      committedRef.current = result; setCommitted(result);
      if (submittingCurrent && draftRef.current === submittedDraft) {
        draftRef.current = result.content; setDraft(result.content); transition("saved");
      } else transition("dirty");
      return result;
    } catch (failure) {
      if (!owner.active) return null;
      if (failure instanceof StudioProjectError && failure.status === 422) intent.current = null;
      setError(failure instanceof StudioProjectError ? failure.message : "Could not save the project.");
      transition(failure instanceof StudioProjectError && failure.status === 409 ? "conflict" : navigator.onLine ? "error" : "offline");
      return null;
    } finally {
      if (owner.active) busy.current = false;
    }
  }, [transition, validate]);

  useEffect(() => {
    if (phase !== "dirty") return;
    const timer = setTimeout(() => { void save(); }, 900);
    return () => clearTimeout(timer);
  }, [draft, phase, save]);

  return { draft, committed, phase, error, canUndo: undoCount > 0, change, undo, save };
}
