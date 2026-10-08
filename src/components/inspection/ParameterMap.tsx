// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authored and native Studio parameter inspection
import type { TimelineParameterInspection } from "@/lib/inspection/timeline";

/** Show authored frame values beside separately read native configuration and missing evidence. */
export function ParameterMap({ inspection, onEditScene }: { inspection: TimelineParameterInspection; onEditScene?: (sceneId: string) => void }) {
  return <section aria-label="Parameter map" className="min-w-0 space-y-3">
    <p>Requested values describe the selected authored frame. Current values are native configuration at the audio clock; they do not measure delivered PCM, sound pressure or emitted phase.</p>
    {inspection.refusal ? <p role="alert">{inspection.refusal}</p> : <>
      <p>{inspection.sceneLabel} · scene frame {inspection.sceneFrame} · source timing {inspection.nativeSourceState}.</p>
      <p>Automation parent: scene {inspection.sceneId}, its volume lane and the master bus. Native gain also includes its scheduled transition.</p>
      {onEditScene && inspection.sceneId && <button type="button" className="min-h-11 rounded border border-border px-3" onClick={() => onEditScene(inspection.sceneId!)}>Edit selected scene in Studio</button>}
      <div className="max-w-full overflow-x-auto">
        <table className="w-full text-left text-sm" aria-label="Requested and current parameters">
          <thead><tr><th scope="col" className="p-2">Parameter / unit / bounds</th><th scope="col" className="p-2">Requested at frame</th><th scope="col" className="p-2">Current configuration</th><th scope="col" className="p-2">Source / parent / unavailable reason</th></tr></thead>
          <tbody>{inspection.rows.map(row => <tr key={row.name} className="border-t border-border">
            <th scope="row" className="p-2">{row.name}<br/>{row.unit} · {row.bounds}</th>
            <td className="p-2 break-all">{row.requested}</td>
            <td className="p-2 break-all">{row.current ?? "Unavailable"}</td>
            <td className="p-2 break-words">{row.source}<br/>{row.parent}{row.unavailableReason && <p>{row.unavailableReason}</p>}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </section>;
}
