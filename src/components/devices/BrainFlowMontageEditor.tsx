// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — BrainFlow ExG montage editor
"use client";

import { useRef, useState } from "react";
import type { BrainFlowExgChannel } from "@/lib/api";

interface DraftChannel extends Omit<BrainFlowExgChannel, "row"> {
  id: number;
  row: string;
}

const MODALITIES = ["eeg", "emg", "ecg", "eog"] as const;
const PRESETS = [
  { value: 0, label: "Default" },
  { value: 1, label: "Auxiliary" },
  { value: 2, label: "Ancillary" },
] as const;
const INPUT_CLASS = "rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-foreground";
const CONNECT_CLASS = "rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2 text-sm font-medium text-white disabled:opacity-50";

/** Collect optional per-connection assignments using physical BrainFlow row indices. */
export function BrainFlowMontageEditor({
  device,
  busy,
  onConnect,
}: {
  device: string;
  busy: boolean;
  onConnect: (montage?: BrainFlowExgChannel[]) => void;
}) {
  const [rows, setRows] = useState<DraftChannel[]>([]);
  const nextId = useRef(0);

  const montage = rows.flatMap(({ preset, row, modality }) => {
    const value = Number(row);
    return /^\d+$/.test(row) && value <= 65535 ? [{ preset, row: value, modality }] : [];
  });
  const distinctRows = new Set(montage.map(({ preset, row }) => `${preset}:${row}`));
  const valid = rows.length === montage.length && distinctRows.size === montage.length;

  function changeRow(id: number, fields: Partial<Omit<DraftChannel, "id">>) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...fields } : row));
  }

  return (
    <div className="grid w-full gap-3">
      <fieldset disabled={busy} className="grid gap-3 rounded-xl border border-border p-3 text-sm">
        <legend className="px-1 font-medium">ExG montage</legend>
        <p className="text-muted">
          Assign shared rows using the connected board’s BrainFlow descriptor. Empty montage settings use the board defaults.
        </p>
        {rows.map(({ id, preset, row, modality }, index) => (
          <div key={id} className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-muted">
              Preset {index + 1}
              <select
                value={preset}
                className={INPUT_CLASS}
                onChange={({ currentTarget }) =>
                  changeRow(id, { preset: PRESETS[currentTarget.selectedIndex].value })
                }
              >
                {PRESETS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-muted">
              Physical row {index + 1}
              <input
                value={row}
                inputMode="numeric"
                className={`${INPUT_CLASS} w-24`}
                onChange={({ currentTarget }) => changeRow(id, { row: currentTarget.value })}
              />
            </label>
            <label className="grid gap-1 text-muted">
              Modality {index + 1}
              <select
                value={modality}
                className={INPUT_CLASS}
                onChange={({ currentTarget }) =>
                  changeRow(id, { modality: MODALITIES[currentTarget.selectedIndex] })
                }
              >
                {MODALITIES.map((kind) => <option key={kind} value={kind}>{kind.toUpperCase()}</option>)}
              </select>
            </label>
            <button
              type="button"
              aria-label={`Remove montage row ${index + 1}`}
              className="rounded-lg px-3 py-1.5 text-muted hover:text-foreground"
              onClick={() => setRows((current) => current.filter((entry) => entry.id !== id))}
            >
              Remove
            </button>
          </div>
        ))}
        {!valid && <p role="status">Enter a distinct preset and physical row for each assignment. Rows range from 0 to 65535.</p>}
        <button
          type="button"
          disabled={rows.length >= 64}
          className="w-fit rounded-lg border border-border px-3 py-1.5 disabled:opacity-50"
          onClick={() => {
            const id = nextId.current++;
            setRows((current) => [...current, { id, preset: 0, row: "", modality: "eeg" }]);
          }}
        >
          Add montage row
        </button>
      </fieldset>
      <button
        type="button"
        disabled={busy || !valid}
        className={`w-fit ${CONNECT_CLASS}`}
        onClick={() => onConnect(montage.length > 0 ? montage : undefined)}
      >
        {busy ? "Connecting…" : `Connect ${device}`}
      </button>
    </div>
  );
}
