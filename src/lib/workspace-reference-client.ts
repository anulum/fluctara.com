// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated workspace reference client
import { authenticatedJson } from "./api";
import { parseWorkspaceInspection, parseWorkspaceReference,
  type WorkspaceAuthority, type WorkspaceInspection, type WorkspaceReference } from "./workspace-reference";

const path = "/api/v1/workspace-references";

/** Discover one exact version, preserving existing cookie, refresh, CSRF and timeout handling. */
export async function discoverWorkspaceReference(
  authority: WorkspaceAuthority, id: string, version: string, signal?: AbortSignal,
): Promise<WorkspaceInspection> {
  const response = parseWorkspaceInspection(await authenticatedJson<unknown>(
    `${path}/${encodeURIComponent(authority)}/${encodeURIComponent(id)}?version=${encodeURIComponent(version)}`, { signal }));
  if (response.reference.authority !== authority || response.reference.id !== id || response.reference.version !== version) {
    throw new Error("Server returned a different workspace identity.");
  }
  return response;
}

/** Resolve original content; mismatched or inactive replies cannot replace a pinned reference. */
export async function resolveWorkspaceReference(
  reference: WorkspaceReference, signal?: AbortSignal,
): Promise<WorkspaceInspection> {
  const original = parseWorkspaceReference(reference);
  const response = parseWorkspaceInspection(await authenticatedJson<unknown>(`${path}/resolve`, {
    method: "POST", body: JSON.stringify(original), signal,
  }));
  if (response.lifecycle !== "active" || JSON.stringify(response.reference) !== JSON.stringify(original)) {
    throw new Error("Server did not resolve the pinned active reference.");
  }
  return response;
}
