// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exact Studio revision and generated source relationships
import { signalVoices, type PlaybackSignalSnapshot } from "@/lib/inspection/signal";
import type { StudioProjectRevision } from "@/lib/studio-projects";
import type { StudioTimelineContent } from "@/lib/studio-timeline";

/** Preserve project identity and explicit missing ancestry/external assets in a relation table. */
export function StructureMap({ draft, saved, playback }: {
  draft: StudioTimelineContent;
  saved: StudioProjectRevision<StudioTimelineContent> | null;
  playback: PlaybackSignalSnapshot | null;
}) {
  const sameProject = saved !== null && playback !== null && saved.project_id === playback.revision.project_id;
  const sources = draft.scenes.map(scene => sameProject ? [...new Set(signalVoices(playback.graph, scene.id).flatMap(voice => voice.generator?.source ? [voice.generator.source] : []))] : []);
  const shared = [...new Set(sources.flat())].map(source => ({ source, count: sources.filter(values => values.includes(source)).length }));
  return <section aria-label="Structure map" className="min-w-0 space-y-3 break-words">
    <p>Draft: {draft.title} · {draft.schema_version}. Scene bodies form the compiled carrier lane; this format has no separately authored layers or external asset references.</p>
    <p>Stored project: {saved ? `${saved.project_id} · revision ${saved.revision}` : "Not saved"}.</p>
    {saved && <p className="break-all">Stored content SHA-256: {saved.sha256}</p>}
    <p>Playing project: {playback ? `${playback.revision.project_id} · revision ${playback.revision.revision}` : "No active revision"}.</p>
    {playback && <p className="break-all">Playing content SHA-256: {playback.revision.sha256}</p>}
    <p>{sameProject ? saved.sha256 === playback.revision.sha256 ? "Stored and playing digests match; the draft may contain later edits." : "The stored revision differs from the frozen playing revision. Play saved to replace it." : playback ? "These are different project scopes. No ancestry or shared scene identity is inferred." : "Playback ancestry is unavailable."} Full parent history is not included in the project response.</p>
    <div className="max-w-full overflow-x-auto">
      <table className="w-full text-left text-sm" aria-label="Project scene and source relationships">
        <thead><tr><th scope="col" className="p-2">Project → scene</th><th scope="col" className="p-2">Compiled lane / authored body</th><th scope="col" className="p-2">Connected generated asset</th></tr></thead>
        <tbody>{draft.scenes.map((scene, index) => <tr key={scene.id} className="border-t border-border">
          <th scope="row" className="p-2 break-all">{saved?.project_id ?? "Unsaved composition"} → {scene.id}<br/>{scene.label}</th>
          <td className="p-2">Carrier lane → {scene.body.type}<br/>{scene.duration_frames} frames · volume lane {scene.volume.length} knots</td>
          <td className="p-2 break-all">{sources[index].length ? sources[index].join(", ") : "Unavailable on this native graph page"}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p>Shared generated references: {shared.length ? shared.map(item => `${item.source} (${item.count} scene paths on this page)`).join("; ") : "None observed"}. A worklet URL identifies loaded implementation, not an independent external asset or verified source digest.</p>
  </section>;
}
