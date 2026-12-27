// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Coherence (Lazarus) REST & WebSocket workspace
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { EvidencePill } from "@/components/EvidencePill";
import { PoliteMessage } from "@/components/PoliteMessage";
import { presetLabel } from "@/lib/preset-label";
import { BiometricChoiceRequired, onWithdrawal } from "@/lib/privacy-choice";
import {
  coherenceWsUrl,
  loadCoherence,
  requireBiometricChoice,
  decodeCoherenceUpdate,
  thresholdLabel,
  startCoherenceSession,
  stepCoherenceSession,
  stopCoherenceSession,
  type CoherenceSessionState,
  type CoherenceTargetsPayload,
} from "@/lib/coherence/client";

/** Read back the active model parameters and the origin of the last step. */
function SessionResult({
  session,
  provenanceLabel,
}: {
  session: CoherenceSessionState;
  provenanceLabel: string;
}) {
  return (
    <>
      <PoliteMessage
        message={session.active ? "Coherence simulation active." : "No active Coherence simulation."}
        className="text-sm text-muted"
      />
      {session.active && (
        <dl className="grid gap-3 sm:grid-cols-4 border-t border-border pt-4 text-sm">
          <div>
            <dt className="text-muted">Order parameter Phi</dt>
            <dd className="text-lg font-semibold">{Number(session.phi).toFixed(4)}</dd>
          </div>
          <div>
            <dt className="text-muted">Target</dt>
            <dd className="font-medium">{presetLabel(String(session.target))}</dd>
          </div>
          <div>
            <dt className="text-muted">Theurgic threshold (&gt;= 0.95)</dt>
            <dd className="font-medium">{thresholdLabel(Boolean(session.theurgic_mode))}</dd>
          </div>
          <div>
            <dt className="text-muted">Provenance</dt>
            <dd className="font-medium">{provenanceLabel}</dd>
          </div>
        </dl>
      )}
    </>
  );
}
/** Explain consent, session availability and errors independently of the controls. */
function Status({
  targetsPayload,
  error,
  biometricRefused,
}: {
  targetsPayload: CoherenceTargetsPayload | null;
  error: string | null;
  biometricRefused: boolean;
}) {
  return (
    <>
      {" "}
      {targetsPayload && (
        <p lang="en" translate="no" className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
          {targetsPayload.non_clinical_boundary}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded border border-red-500/60 bg-red-500/10 p-3 text-sm">
          {error}
        </p>
      )}
      {biometricRefused && (
        <p lang="en" translate="no" role="alert" className="rounded border border-amber-500/60 bg-amber-500/10 p-3 text-sm">
          Optional manual input needs your consent to biometric and sensor processing. Allow it in{" "}
          <Link href="/privacy" className="underline">
            Privacy &amp; data
          </Link>{" "}
          or turn off manual input to run the simulation alone.
        </p>
      )}
      {!targetsPayload && !error && <p role="status">Loading Coherence workspace…</p>}
    </>
  );
}
/** Account-bound Coherence simulator with PUR-BIOMETRIC gating and honest simulated/biometric provenance. */
export function CoherenceWorkspace() {
  const [targetsPayload, setTargetsPayload] = useState<CoherenceTargetsPayload | null>(null);
  const [session, setSession] = useState<CoherenceSessionState>({ active: false });
  const [selectedTarget, setSelectedTarget] = useState("stress_reduction");
  const [sendBiometric, setSendBiometric] = useState(false);
  const [biometricValue, setBiometricValue] = useState(0.75);
  const [biometricRefused, setBiometricRefused] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stepRequest = useRef<AbortController | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const focused = useRef<Element | null>(null);

  /** Disable the controls for a request; a disabled button loses the keyboard focus. */
  const beginRequest = () => {
    focused.current = document.activeElement;
    setBusy(true);
  };

  useEffect(() => {
    if (busy) return;
    if (focused.current instanceof HTMLElement && document.activeElement === document.body)
      focused.current.focus();
    focused.current = null;
  }, [busy]);

  const closeSocket = () => {
    if (wsRef.current) {
      wsRef.current.onclose = wsRef.current.onopen = wsRef.current.onmessage = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    setWsConnected(false);
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadCoherence(controller.signal)
      .then((loaded) => {
        setTargetsPayload(loaded.targets);
        setSession(loaded.session);
        if (loaded.session.target) setSelectedTarget(loaded.session.target);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Could not load Coherence workspace.");
      });
    return () => {
      controller.abort();
      stepRequest.current?.abort();
      closeSocket();
    };
  }, []);

  useEffect(
    () =>
      onWithdrawal("PUR-BIOMETRIC", () => {
        closeSocket();
        setBiometricRefused(true);
        setSendBiometric(false);
        stepRequest.current?.abort();
        setBiometricValue(0);
        setSession({ active: false });
      }),
    [],
  );
  const handleStart = async () => {
    beginRequest();
    setError(null);
    setBiometricRefused(false);
    try {
      const started = await startCoherenceSession(selectedTarget);
      setSession(started);
    } catch {
      setError("Could not start Coherence session.");
    } finally {
      setBusy(false);
    }
  };

  /** A missing choice gets the note with the link to it, every other failure the given sentence. */
  const showFailure = (reason: unknown, sentence: string) => {
    if (reason instanceof BiometricChoiceRequired) setBiometricRefused(true);
    else setError(sentence);
  };

  const handleStep = async () => {
    closeSocket();
    beginRequest();
    setError(null);
    setBiometricRefused(false);
    try {
      const request = new AbortController();
      stepRequest.current = request;
      const updated = await stepCoherenceSession(
        0.05,
        sendBiometric ? biometricValue : null,
        request.signal,
      );
      request.signal.throwIfAborted();
      setSession((prev) => ({ ...prev, ...updated }));
    } catch (err) {
      if (stepRequest.current?.signal.aborted) return;
      showFailure(err, "Could not step Coherence simulation.");
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    beginRequest();
    setError(null);
    closeSocket();
    try {
      await stopCoherenceSession();
      setSession({ active: false });
    } catch {
      setError("Could not stop Coherence session.");
    } finally {
      setBusy(false);
    }
  };

  const toggleLiveSocket = async () => {
    if (wsRef.current) {
      closeSocket();
      return;
    }
    setError(null);
    setBiometricRefused(false);
    if (sendBiometric) {
      const request = new AbortController();
      stepRequest.current = request;
      beginRequest();
      const refusal = await requireBiometricChoice().then(() => null, (reason: unknown) => reason);
      setBusy(false);
      if (request.signal.aborted) return;
      if (refusal !== null) {
        showFailure(refusal, "Could not check your biometric privacy choice.");
        return;
      }
    }
    const sid = session.session_id!;
    const socket = new WebSocket(coherenceWsUrl(sid));
    wsRef.current = socket;
    socket.onopen = () => {
      setWsConnected(true);
      const payload: Record<string, unknown> = { action: "update", dt: 0.05 };
      if (sendBiometric) payload.biometric_coherence = biometricValue;
      socket.send(JSON.stringify(payload));
    };
    socket.onmessage = (event) => {
      const parsed = decodeCoherenceUpdate(String(event.data));
      if (parsed.kind === "biometric_choice_required") {
        setBiometricRefused(true);
      } else if (parsed.kind === "state") {
        setBiometricRefused(false);
        setSession((prev) => ({
          ...prev,
          active: true,
          phi: parsed.phi,
          theurgic_mode: parsed.theurgic_mode,
          provenance: parsed.provenance,
        }));
      } else {
        setError(parsed.message);
        closeSocket();
      }
    };
    // Closing it here removes this handler first, so only the server or the network ends it this way.
    socket.onclose = () => {
      closeSocket();
      setError("The live connection ended. Connect again to continue.");
    };
  };

  const provenanceLabel =
    session.provenance === "manual"
      ? "Last step · manual input · simulated output"
      : "Simulated Kuramoto model";

  return (
    <section aria-label="Coherence workspace" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {targetsPayload && <EvidencePill evidence={targetsPayload.evidence_class} />}
        <span
          data-provenance={session.provenance ?? "simulated"}
          className="inline-flex items-center rounded-full border border-border px-2.5 py-0.5 text-xs font-medium"
        >
          {provenanceLabel}
        </span>
      </div>

      <Status targetsPayload={targetsPayload} error={error} biometricRefused={biometricRefused} />
      {targetsPayload && (
        <div className="rounded-xl border border-border bg-surface p-5 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              Contemplative target
              <select
                className="mt-1 block min-h-11 rounded border border-border p-2"
                value={selectedTarget}
                disabled={busy || session.active}
                onChange={(event) => setSelectedTarget(event.target.value)}
              >
                {targetsPayload.targets.map((target) => (
                  <option key={target} value={target}>
                    {presetLabel(target)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="min-h-11 rounded border border-border px-4"
              disabled={busy}
              onClick={() => void (session.active ? handleStop() : handleStart())}
            >
              {session.active ? "Stop session" : "Start simulation"}
            </button>
            {session.active && (
              <>
                <button
                  type="button"
                  className="min-h-11 rounded border border-border px-4"
                  disabled={busy}
                  onClick={() => void handleStep()}
                >
                  Step phase evolution
                </button>
                <button
                  type="button"
                  className="min-h-11 rounded border border-border px-4"
                  disabled={busy}
                  onClick={() => void toggleLiveSocket()}
                >
                  {wsConnected ? "Disconnect WebSocket" : "Step over WebSocket"}
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-border pt-3 text-sm">
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={sendBiometric}
                disabled={busy}
                onChange={(event) => {
                  closeSocket();
                  setSendBiometric(event.target.checked);
                  setBiometricRefused(false);
                }}
              />
              Use a manual coherence value (needs your biometric privacy choice)
            </label>
            {sendBiometric && (
              <label className="flex items-center gap-2">
                Coherence reading (0–1)
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={biometricValue}
                  disabled={busy}
                  onChange={(event) => setBiometricValue(Number(event.target.value))}
                  className="min-h-11 w-24 rounded border border-border p-2"
                />
              </label>
            )}
          </div>

          <SessionResult session={session} provenanceLabel={provenanceLabel} />
        </div>
      )}
    </section>
  );
}
