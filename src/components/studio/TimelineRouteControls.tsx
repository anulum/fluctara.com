// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Normal validated Studio preview route commands
import { useState } from "react";
import { CHANNEL_ROUTE_VERSION, MAX_SAFE_PAN, type ChannelRouteMode, type ChannelRouteV1 } from "@/lib/channel-route";

/** Submit temporary preview routing to the existing player owner; never receive an AudioNode. */
export function TimelineRouteControls({ disabled, onApply }: { disabled: boolean; onApply: (route: ChannelRouteV1) => void }) {
  const [mode, setMode] = useState<ChannelRouteMode>("stereo-identity");
  const [pan, setPan] = useState("0");
  return <fieldset disabled={disabled} aria-label="Studio preview route" className="mt-3 min-w-0 rounded border border-border p-2 sm:p-3">
    <legend>Preview route</legend>
    <p>These temporary controls use the normal Studio player command. They do not change the saved composition or its identity-routed exports. Phase-sensitive stereo refuses mono.</p>
    <div className="mt-2 flex flex-wrap gap-3">
      <label className="min-w-0">Requested preview mode<select aria-label="Requested preview mode" className="block min-h-11 max-w-full rounded border border-border bg-surface p-2" value={mode} onChange={event => setMode(event.target.value as ChannelRouteMode)}>
        <option value="stereo-identity">Stereo identity</option><option value="mono-dual">Mono to both channels</option>
      </select></label>
      <label className="min-w-0 max-w-full">Requested preview pan<input aria-label="Requested preview pan" className="block min-h-11 w-32 max-w-full rounded border border-border bg-surface p-2" type="number" min={-MAX_SAFE_PAN} max={MAX_SAFE_PAN} step="0.05" value={pan} onChange={event => setPan(event.target.value)}/></label>
      <button type="button" className="min-h-11 max-w-full break-words rounded border border-border px-2" onClick={() => onApply({ version: CHANNEL_ROUTE_VERSION, mode, pan: pan.trim() ? Number(pan) : Number.NaN })}>Apply preview route</button>
    </div>
  </fieldset>;
}
