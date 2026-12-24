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

interface DraftChannel extends Omit<BrainFlowExgChannel, "row" | "modality"> {
  id: number;
  row: string;
  modality: BrainFlowExgChannel["modality"] | "";
}

const MODALITIES = ["eeg", "emg", "ecg", "eog"] as const;
const SERIAL_OVERRIDES = ["emg", "ecg"] as const;
const PRESETS = [
  { value: 0, label: "Default" },
  { value: 1, label: "Auxiliary" },
  { value: 2, label: "Ancillary" },
] as const;
const INPUT_CLASS = "rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-foreground";
const CONNECT_CLASS = "rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2 text-sm font-medium text-white disabled:opacity-50";

/** Validate assignments against the board's physical rows and reject duplicate preset-row pairs. */
function validateMontage(rows: readonly DraftChannel[], sharedRows?: readonly number[]) {
  const limit = sharedRows ? Math.min(64, sharedRows.length) : 64;

  const montage = rows.flatMap<BrainFlowExgChannel>(({ preset, row, modality }) => {
    const value = Number(row);
    if (!/^\d+$/.test(row) || value > 65535 || !modality) return [];
    if (sharedRows && (
      preset !== 0 || !sharedRows.includes(value) || (modality !== "emg" && modality !== "ecg")
    )) return [];
    return [{ preset, row: value, modality }];
  });
  const distinctRows = new Set(montage.map(({ preset, row }) => `${preset}:${row}`));
  const valid = rows.length <= limit && rows.length === montage.length && distinctRows.size === montage.length;
  return { limit, montage, valid };
}

/** Describe the board's available physical inputs and their default assignments. */
function montageGuidance(limit: number, sharedRows?: readonly number[]) {
  const inputs = sharedRows?.every((row, index) => row === index + 1)
    ? `1–${sharedRows.length}`
    : sharedRows?.join(", ");

  return limit === 0
    ? "The catalogue did not provide shared input rows. Refresh the catalogue before connecting."
    : sharedRows
    ? `Physical rows ${inputs} default to EEG. Assign up to ${limit} inputs to EMG or ECG on the default preset for this connection. Remove a row to restore EEG.`
    : "Assign shared rows using the connected board’s BrainFlow descriptor. Empty montage settings use the board defaults.";
}

/** Collect optional per-connection assignments using physical BrainFlow row indices. */
export function BrainFlowMontageEditor({
  device,
  sharedRows,
  busy,
  onConnect,
}: {
  device: string;
  busy: boolean;
  /** Shared default-preset row indices for serial FreeEEG and IronBCI boards. */
  sharedRows?: readonly number[];
  onConnect: (montage?: BrainFlowExgChannel[], port?: string) => void;
}) {
  const [rows, setRows] = useState<DraftChannel[]>([]);
  const nextId = useRef(0);
  const [port, setPort] = useState("");
  const serial = sharedRows ? port.trim() : undefined;
  const modalities = sharedRows ? SERIAL_OVERRIDES : MODALITIES;
  const { limit, montage, valid } = validateMontage(rows, sharedRows);

  function changeRow(id: number, fields: Partial<Omit<DraftChannel, "id">>) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...fields } : row));
  }

  return (
    <div className="grid w-full gap-3">
      {sharedRows && (
        <label className="grid gap-1 text-sm text-muted">
          Local serial port
          <input
            required
            autoComplete="off"
            placeholder="COM3 or /dev/ttyACM0"
            disabled={busy}
            value={port}
            onChange={(event) => setPort(event.target.value)}
            className={`${INPUT_CLASS} w-full max-w-sm font-mono`}
          />
        </label>
      )}
      <fieldset disabled={busy} className="grid gap-3 rounded-xl border border-border p-3 text-sm">
        <legend className="px-1 font-medium">ExG montage</legend>
        <p className="text-muted">
          {montageGuidance(limit, sharedRows)}
        </p>
        {rows.map(({ id, preset, row, modality }, index) => (
          <div key={id} className="flex flex-wrap items-end gap-2">
            {!sharedRows && (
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
            )}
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
                  changeRow(id, { modality: modalities.find((kind) => kind === currentTarget.value) ?? "" })
                }
              >
                {sharedRows && <option value="" disabled>Choose a signal</option>}
                {modalities.map((kind) => <option key={kind} value={kind}>{kind.toUpperCase()}</option>)}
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
        {!valid && (
          <p role="status">
            {sharedRows
              ? "Choose EMG or ECG and enter a distinct physical input row listed for this board."
              : "Enter a distinct preset and physical row for each assignment. Rows range from 0 to 65535."}
          </p>
        )}
        <button
          type="button"
          disabled={rows.length >= limit}
          className="w-fit rounded-lg border border-border px-3 py-1.5 disabled:opacity-50"
          onClick={() => {
            const id = nextId.current++;
            setRows((current) => [...current, { id, preset: 0, row: "", modality: sharedRows ? "" : "eeg" }]);
          }}
        >
          Add montage row
        </button>
      </fieldset>
      <button
        type="button"
        disabled={busy || !valid || limit === 0 || serial === ""}
        className={`w-fit ${CONNECT_CLASS}`}
        onClick={() => onConnect(montage.length > 0 ? montage : undefined, serial)}
      >
        {busy ? "Connecting…" : `Connect ${device}`}
      </button>
    </div>
  );
}
