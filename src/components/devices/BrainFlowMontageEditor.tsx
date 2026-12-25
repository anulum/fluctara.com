// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — BrainFlow ExG montage editor
"use client";

import { useRef, useState } from "react";
import type { BrainFlowExgChannel, ConnectDeviceBody } from "@/lib/api";

interface DraftChannel extends Omit<BrainFlowExgChannel, "row" | "modality"> {
  id: number;
  row: string;
  modality: BrainFlowExgChannel["modality"] | "";
}

const MODALITIES = ["eeg", "emg", "ecg", "eog"] as const;
type SharedInput = {
  rows: readonly number[];
  selector: "serial_port" | "mac_address";
  modalities: readonly ("emg" | "ecg" | "eog")[];
  optionalMac: boolean;
  nativeBle: boolean;
};

type MontageSettings = Pick<ConnectDeviceBody, "brainflow_exg_montage" | "serial_port" | "mac_address">;

const MAC = /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i;
const PRESETS = [
  { value: 0, label: "Default" },
  { value: 1, label: "Auxiliary" },
  { value: 2, label: "Ancillary" },
] as const;
const INPUT_CLASS = "rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-foreground";
const CONNECT_CLASS = "rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2 text-sm font-medium text-white disabled:opacity-50";

/** Validate assignments against the board's physical rows and reject duplicate preset-row pairs. */
function validateMontage(
  rows: readonly DraftChannel[],
  modalities: readonly BrainFlowExgChannel["modality"][],
  sharedRows?: readonly number[],
) {
  const limit = sharedRows ? Math.min(64, sharedRows.length) : 64;

  const montage = rows.flatMap<BrainFlowExgChannel>(({ preset, row, modality }) => {
    const value = Number(row);
    if (!/^\d+$/.test(row) || value > 65535 || !modality) return [];
    if (sharedRows && (
      preset !== 0 || !sharedRows.includes(value) || !modalities.includes(modality)
    )) return [];
    return [{ preset, row: value, modality }];
  });
  const distinctRows = new Set(montage.map(({ preset, row }) => `${preset}:${row}`));
  const valid = rows.length <= limit && rows.length === montage.length && distinctRows.size === montage.length;
  return { limit, montage, valid };
}

/** Describe the board's available physical inputs and their default assignments. */
function montageGuidance(limit: number, choices: string, sharedRows?: readonly number[]) {
  const inputs = sharedRows?.every((row, index) => row === index + 1)
    ? `1–${sharedRows.length}`
    : sharedRows?.join(", ");

  return limit === 0
    ? "The catalogue did not provide shared input rows. Refresh the catalogue before connecting."
    : sharedRows
    ? `Physical rows ${inputs} default to EEG. Assign up to ${limit} inputs to ${choices} on the default preset for this connection. Remove a row to restore EEG.`
    : "Assign shared rows using the connected board’s BrainFlow descriptor. Empty montage settings use the board defaults.";
}

/** Validate the selected transport independently of the draft electrode assignments. */
function montageTarget(shared: SharedInput | undefined, target: string) {
  const value = target.trim();
  const bluetooth = shared?.selector === "mac_address";
  const invalidAddress = bluetooth && value !== "" && !MAC.test(value);
  const ready = !shared || (value !== "" && !invalidAddress);
  return { bluetooth, invalidAddress, ready, value };
}

/** Each Bluetooth driver has its own address requirements and startup settings. */
function bluetoothSettings(nativeBle: boolean) {
  return nativeBle ? {
    label: "Ganglion BLE MAC address",
    help: "Use firmware 3. Copy the exact address from this computer’s Bluetooth list, including letter case. No dongle is needed. Motion is off at startup.",
  } : {
    label: "Paired Bluetooth MAC address",
    help: "Pair using classic Bluetooth. Confirm all inputs are enabled at 250 Hz before connecting. Use the legacy packet format. BLE and USB are unsupported.",
  };
}

/** Show the port or the address required by the selected transport. */
function MontageTarget({
  bluetooth, nativeBle, invalidAddress, busy, target, setTarget,
}: {
  bluetooth: boolean;
  nativeBle: boolean;
  invalidAddress: boolean;
  busy: boolean;
  target: string;
  setTarget: (target: string) => void;
}) {
  const settings = bluetoothSettings(nativeBle);
  return (
    <div className="grid gap-1 text-sm text-muted">
      <label htmlFor="montage-target">{bluetooth ? settings.label : "Local serial port"}</label>
      {bluetooth && <p id="montage-pairing">{settings.help}</p>}
      <input
        id="montage-target"
        required
        autoComplete="off"
        aria-invalid={invalidAddress}
        aria-describedby={invalidAddress ? "montage-pairing montage-error" : bluetooth ? "montage-pairing" : undefined}
        placeholder={bluetooth ? "AA:BB:CC:DD:EE:FF" : "COM3 or /dev/ttyACM0"}
        disabled={busy}
        value={target}
        onChange={(event) => setTarget(event.target.value)}
        className={`${INPUT_CLASS} w-full max-w-sm font-mono`}
      />
      {invalidAddress && <p id="montage-error">Enter six hexadecimal pairs separated by colons.</p>}
    </div>
  );
}

/** Restrict electrode assignments to those supported by the selected board. */
function montageProfile(shared?: SharedInput) {
  const modalities: readonly BrainFlowExgChannel["modality"][] = shared?.modalities ?? MODALITIES;
  return {
    sharedRows: shared?.rows,
    choices: modalities.includes("eog") ? "EMG, ECG or EOG" : "EMG or ECG",
    useDongleAddress: shared?.optionalMac ?? false,
    modalities,
  };
}

/** Only a Ganglion dongle accepts a second, optional selector. */
function dongleAddress(enabled: boolean, address: string) {
  const optionalMac = enabled ? address.trim() : "";
  return { optionalMac, invalidMac: optionalMac !== "" && !MAC.test(optionalMac) };
}

/** Select one Ganglion through its serial dongle. */
function GanglionAddress({ busy, address, setAddress, invalidMac }: {
  busy: boolean;
  address: string;
  setAddress: (value: string) => void;
  invalidMac: boolean;
}) {
  return (
    <div className="grid gap-1 text-sm text-muted">
      <label htmlFor="ganglion-mac">Ganglion Bluetooth MAC address (optional)</label>
      <p id="ganglion-help">
        Use the serial port of the Ganglion BLE dongle. The address selects a board through that dongle.
      </p>
      <input
        id="ganglion-mac"
        autoComplete="off"
        spellCheck={false}
        disabled={busy}
        value={address}
        onChange={event => setAddress(event.target.value)}
        aria-invalid={invalidMac}
        aria-describedby={invalidMac ? "ganglion-help ganglion-error" : "ganglion-help"}
        placeholder="AA:BB:CC:DD:EE:FF"
        className={`${INPUT_CLASS} w-full max-w-sm font-mono`}
      />
      {invalidMac && <p id="ganglion-error" role="status">Enter six hexadecimal pairs separated by colons.</p>}
    </div>
  );
}

/** Collect optional per-connection assignments using physical BrainFlow row indices. */
export function BrainFlowMontageEditor({
  device,
  shared,
  busy,
  onConnect,
}: {
  device: string;
  busy: boolean;
  /** Physical electrode rows and the selector for this transport. */
  shared?: SharedInput;
  onConnect: (settings: MontageSettings) => void;
}) {
  const [rows, setRows] = useState<DraftChannel[]>([]);
  const nextId = useRef(0);
  const [target, setTarget] = useState("");
  const [address, setAddress] = useState("");
  const { bluetooth, invalidAddress, ready, value } = montageTarget(shared, target);
  const { sharedRows, modalities, choices, useDongleAddress } = montageProfile(shared);
  const { optionalMac, invalidMac } = dongleAddress(useDongleAddress, address);
  const { limit, montage, valid } = validateMontage(rows, modalities, sharedRows);
  const disabled = busy || !valid || limit === 0 || !ready || invalidMac;

  function changeRow(id: number, fields: Partial<Omit<DraftChannel, "id">>) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...fields } : row));
  }

  return (
    <div className="grid w-full gap-3">
      {shared && (
        <MontageTarget
          bluetooth={bluetooth}
          nativeBle={shared.nativeBle}
          invalidAddress={invalidAddress}
          busy={busy}
          target={target}
          setTarget={setTarget}
        />
      )}
      {useDongleAddress && (
        <GanglionAddress busy={busy} address={address} setAddress={setAddress} invalidMac={invalidMac} />
      )}
      <fieldset disabled={busy} className="grid gap-3 rounded-xl border border-border p-3 text-sm">
        <legend className="px-1 font-medium">ExG montage</legend>
        <p className="text-muted">{montageGuidance(limit, choices, sharedRows)}</p>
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
              ? `Choose ${choices} and enter a distinct physical input row listed for this board.`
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
        disabled={disabled}
        className={`w-fit ${CONNECT_CLASS}`}
        onClick={() => onConnect({
          ...(shared && { [shared.selector]: value }),
          ...(optionalMac && { mac_address: optionalMac }),
          ...(montage.length > 0 && { brainflow_exg_montage: montage }),
        })}
      >
        {busy ? "Connecting…" : `Connect ${device}`}
      </button>
    </div>
  );
}
