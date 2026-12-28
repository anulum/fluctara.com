// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account changes and late replies on the listening server

import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import {
  selectAccount,
  startRuntime,
  stopRuntime,
  waitForRuntimeRequests,
} from "../../tests/neuron-model-runtime";
import { buildDeliveryExplanationExport } from "@/components/DeliveryExplanation";
import { CompiledRoutePanel } from "@/components/session/CompiledRoutePanel";
import { api } from "./api";
import { QUALITY_PRESETS } from "./generators";
import { useSessionCockpit } from "./session-cockpit";
import { assessPreflight, summariseRequestEvidence } from "./session-projection";
import { useLivePreflight } from "./use-live-preflight";
import {
  adoptSessionDelivery,
  compileSessionDelivery,
  recordSessionLocalPlay,
  resetSessionDelivery,
  sessionDeliveryState,
  subscribeSessionDelivery,
  useSessionDelivery,
  type SessionDeliveryInputs,
} from "./session-delivery";

/** Observe native HTTP dispatch without intercepting requests, bodies, cookies or responses. */
const channel = "undici:request:create";
const requests: string[] = [];
let onRequest: ((path: string) => void) | undefined;
function observeRequest(message: unknown) {
  const { request } = message as { request: { path: string } };
  const [path] = request.path.split("?");
  requests.push(path);
  onRequest?.(path);
}

let listener: string;
let bystander: string;
let setup: Awaited<ReturnType<typeof loadSetup>>;
beforeAll(async () => {
  await startRuntime("tests/e2e/serve_listening_session_runtime.py");
  listener = (await api.me()).id;
  setup = await loadSetup();
  expect(assessPreflight(setup).canCompile).toBe(true);
  selectAccount(1);
  bystander = (await api.me()).id;
  expect(bystander).not.toBe(listener);
});
beforeEach(() => {
  selectAccount(0);
  adoptSessionDelivery(listener);
  requests.length = 0;
  subscribe(channel, observeRequest);
});
afterEach(async () => {
  unsubscribe(channel, observeRequest);
  onRequest = undefined;
  cleanup();
  adoptSessionDelivery(null);
  await waitForRuntimeRequests();
});
afterAll(stopRuntime);

/** Read current authorities from the same server that will receive the compile command. */
async function loadSetup() {
  const [candidate] = await api.constraintCandidates();
  const sovereignty = await api.privacySovereignty();
  if (!sovereignty.context_profile) throw new Error("The listening fixture needs a context");
  const readiness = await api.readinessInputs(sovereignty.context_profile.current_revision);
  const qualification = await api.qualification(candidate.qualification_id);
  const capabilities = await api.capabilities();
  const capability = capabilities.find((item) => item.descriptor_id === candidate.device_id);
  if (!capability) throw new Error("The listener has no registered audio output");
  return { candidate, capability, qualification, readiness, sovereignty };
}

function listenerInputs(): SessionDeliveryInputs {
  const { candidate, sovereignty, qualification, readiness } = setup;
  return {
    accountId: listener,
    candidate,
    sovereignty,
    canCompile: assessPreflight(setup).canCompile,
    requestEvidence: summariseRequestEvidence(readiness, qualification),
    quality: QUALITY_PRESETS[0],
    playbackAllowed: false,
    protocols: [],
    onNotice: (message) => {
      if (message?.startsWith("Compilation failed")) throw new Error(message);
    },
  };
}

it("clears the first account's setup before showing the second signed-in account", async () => {
  const { result, rerender } = renderHook(
    (id) => useSessionCockpit(true, null, id),
    { initialProps: listener },
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.selectedCandidateId).toBeTruthy();
  expect(result.current.readiness?.state).toBe("available");
  act(() => result.current.refresh());
  selectAccount(1);
  rerender(bystander);
  expect(result.current.candidates).toEqual([]);
  expect(result.current.sovereignty).toBeNull();
  expect(result.current.readiness).toBeNull();
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(waitForRuntimeRequests);
  expect(result.current.selectedCandidateId).toBeNull();
  expect(result.current.error).toBeNull();
});

it("retires a compile while refreshed authorities are still unknown", async () => {
  const before = await api.sessionHistory();
  const inputs = listenerInputs();
  const { result, rerender } = renderHook(useSessionDelivery, { initialProps: inputs });
  const pending = Promise.withResolvers<void>();
  act(() => { pending.resolve(result.current.compile()); });
  expect(result.current.compiling).toBe(true);
  rerender({ ...inputs, preflightLoading: true });
  await act(async () => { await pending.promise; });
  expect(result.current.compileNotice).toContain("Setup checks changed");
  expect(requests).toContain("/api/v1/personalization/constraint-compile/registered");
  expect(requests).not.toContain("/api/v1/delivery/receipts");
  expect(result.current.compiled).toBeNull();
  expect(result.current.receipt).toBeNull();
  expect(result.current.compileRequest).toBeNull();
  expect((await api.sessionHistory()).items).toHaveLength(before.items.length);
});

it("does not start a history write if the user resets as the receipt arrives", async () => {
  const before = await api.sessionHistory();
  let received = false;
  const unsubscribe = subscribeSessionDelivery(() => {
    if (sessionDeliveryState().receipt) {
      received = true;
      resetSessionDelivery();
    }
  });
  try {
    await compileSessionDelivery(listenerInputs());
  } finally {
    unsubscribe();
  }
  expect(received).toBe(true);
  expect(sessionDeliveryState().receipt).toBeNull();
  expect((await api.sessionHistory()).items).toHaveLength(before.items.length);
});

it("drops queued events even when the first account returns before the queue drains", async () => {
  await compileSessionDelivery(listenerInputs());
  const { receipt } = sessionDeliveryState();
  if (!receipt) throw new Error("The original compilation must have a receipt");
  recordSessionLocalPlay();
  selectAccount(1);
  adoptSessionDelivery(bystander);
  selectAccount(0);
  adoptSessionDelivery(listener);
  // The new account must never flush a previous owner's delivery queue.
  await act(waitForRuntimeRequests);
  const events = requests.filter((path) => path.endsWith("/events"));
  expect(events).toHaveLength(receipt.event_count);
  expect(await api.deliveryReceipt(receipt.receipt_id)).toEqual(receipt);
  expect(sessionDeliveryState().compileRequest).toBeNull();
});

it.each([
  ["/api/v1/delivery/receipts", "/events"],
  ["/api/v1/protocols/templates", "/api/v1/stream/tokens"],
])("retires a request while the server is answering %s", async (issued, forbidden) => {
  const inputs = listenerInputs();
  onRequest = (path) => {
    if (path === issued) resetSessionDelivery();
  };
  await compileSessionDelivery({ ...inputs, playbackAllowed: true });
  expect(requests).toContain(issued);
  expect(requests.filter((path) => path.endsWith(forbidden))).toEqual([]);
  expect(sessionDeliveryState().compiled).toBeNull();
});

it("records a same-account stop before clearing the active route", async () => {
  await compileSessionDelivery(listenerInputs());
  const { receipt } = sessionDeliveryState();
  if (!receipt) throw new Error("Expected the server to issue a receipt");
  recordSessionLocalPlay();
  resetSessionDelivery();
  await waitFor(async () => {
    const stored = await api.deliveryReceipt(receipt.receipt_id);
    expect(stored.events.map((event) => event.checkpoint)).toEqual([
      "compiled", "delivered", "stopped",
    ]);
  });
  expect(sessionDeliveryState().receipt).toBeNull();
});

it("retains the original labels and export after a remount without a registered setup", async () => {
  const inputs = listenerInputs();
  const first = renderHook(() => useSessionDelivery(inputs));
  await act(first.result.current.compile);
  const original = first.result.current;
  expect(original.historyId).toBeTruthy();
  first.unmount();

  const { result } = renderHook(() => useSessionDelivery({
    ...inputs,
    candidate: null,
    canCompile: false,
    preflightLoading: true,
    requestEvidence: summariseRequestEvidence(null, null),
  }));
  const { compiled, compileRequest, requestEvidence, receipt, historyId } = result.current;
  if (!compiled || !compileRequest || !requestEvidence || !receipt) {
    throw new Error("The completed record must remain available while the setup reloads");
  }
  expect(requestEvidence).toEqual({ sensorConfidence: "measured with quality", qualification: "qualified" });
  expect(receipt.receipt_id).toBe(original.receipt?.receipt_id);
  expect(historyId).toBe(original.historyId);

  const record = {
    compiled,
    receipt,
    requestEvidence,
    qualification: null,
    readiness: null,
    receiptError: null,
    evidenceGraphs: [],
    evidenceState: "ready" as const,
  };
  render(
    <CompiledRoutePanel
      {...record}
      accountId={listener}
      hasCandidate={false}
      capability={null}
      visualCalibrations={[]}
      compileRequest={compileRequest}
      compiledSrc={result.current.compiledSrc}
      deliveryStatus={result.current.deliveryStatus}
      historyId={historyId}
      historyError={result.current.historyError}
      awardNotice={result.current.awardNotice}
      onVisualDelivered={result.current.recordVisualDelivered}
      onVisualStopped={result.current.recordVisualStopped}
    />,
  );
  expect(screen.getByText("Sensor confidence at request").nextElementSibling)
    .toHaveTextContent("measured with quality");
  expect(screen.getByText("Qualification at request").nextElementSibling).toHaveTextContent("qualified");
  expect(screen.getByText(/Profile revision/)).toHaveTextContent(
    `Profile revision ${compileRequest.profile_revision} · Context revision ${compileRequest.context_revision}`,
  );
  expect(screen.getByRole("button", { name: "Export this record" })).toBeEnabled();
  const exported = buildDeliveryExplanationExport({ ...record, request: compileRequest });
  expect(exported.schema).toBe("fluctara.delivery-explanation-export.v1");
  expect(exported.request).toEqual(compileRequest);
  expect(exported).not.toHaveProperty("requestEvidence");
  expect(JSON.stringify(exported)).not.toContain("measured with quality");
  expect(JSON.stringify(exported)).not.toContain("CTX-SENSOR-QUALITY");
});

it("does not start a compile during a refresh, even through an existing action", async () => {
  const { result, rerender } = renderHook(useSessionDelivery, { initialProps: listenerInputs() });
  const action = result.current.compile;
  rerender({ ...listenerInputs(), preflightLoading: true });
  await act(action);
  expect(result.current.compileRequest).toBeNull();
  expect(requests).toEqual([]);
});

it("retires the original compile if the signed-in account changes before its reply", async () => {
  const { result, rerender } = renderHook(useSessionDelivery, { initialProps: listenerInputs() });
  const pending = Promise.withResolvers<void>();
  act(() => { pending.resolve(result.current.compile()); });
  selectAccount(1);
  rerender({ ...listenerInputs(), accountId: bystander, candidate: null, canCompile: false });
  expect(result.current.requestEvidence).toBeNull();
  await act(async () => { await pending.promise; });
  expect(requests).not.toContain("/api/v1/delivery/receipts");
  expect(result.current.compileNotice).toBeNull();
  expect((await api.sessionHistory()).items).toHaveLength(0);
});

it("keeps an expired verdict closed even if the original button action was retained", async () => {
  const expiresAt = new Date(Date.now() + 3000).toISOString();
  const qualification = { ...setup.qualification, expires_at: expiresAt };
  const { result } = renderHook(() => useLivePreflight({ ...setup, qualification }));
  expect(result.current.preflight.canCompile).toBe(true);
  const originalAction = result.current.compileIfCurrent;
  await waitFor(() => expect(result.current.preflight.kind).toBe("unqualified"));
  act(() => originalAction(() => compileSessionDelivery(listenerInputs())));
  expect(sessionDeliveryState().compileRequest).toBeNull();
  expect(requests).toEqual([]);
});

it("uses the first observation expiry even when the claim has no end date", async () => {
  const expiresAt = new Date(Date.now() + 3000).toISOString();
  const fields = setup.readiness.fields.map((field, index) =>
    index === 0 ? { ...field, expires_at: expiresAt } : field,
  );
  const { result } = renderHook(() => useLivePreflight({
    ...setup,
    qualification: { ...setup.qualification, expires_at: null },
    readiness: { ...setup.readiness, fields },
  }));
  expect(result.current.preflight.canCompile).toBe(true);
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pageshow"));
  });
  await waitFor(() => expect(result.current.preflight.kind).toBe("unavailable"));
  expect(result.current.preflight.canCompile).toBe(false);
});

it("keeps the chosen setup when one refresh is refused", async () => {
  const { result } = renderHook(() => useSessionCockpit(true, null, listener));
  await waitFor(() => expect(result.current.loading).toBe(false));
  const chosen = result.current.selectedCandidateId;
  expect(chosen).toBe(setup.candidate.candidate_id);
  selectAccount(null);
  act(() => result.current.refresh());
  await waitFor(() => expect(result.current.error).toBeTruthy());
  expect(result.current.candidates).toEqual([]);
  expect(result.current.readiness).toBeNull();
  expect(result.current.selectedCandidateId).toBe(chosen);
  selectAccount(0);
  act(() => result.current.refresh());
  await waitFor(() => expect(result.current.readiness).not.toBeNull());
  expect(result.current.selectedCandidateId).toBe(chosen);
});

it("makes no requests on a signed-out refresh", async () => {
  selectAccount(null);
  const { result } = renderHook(() => useSessionCockpit(false));
  act(() => result.current.refresh());
  await act(waitForRuntimeRequests);
  expect(requests).toEqual([]);
});

it("discards a refresh during its qualification read before requesting readiness", async () => {
  const issued = Promise.withResolvers<void>();
  onRequest = (path) => {
    if (path.startsWith("/api/v1/qualification/claims/")) issued.resolve();
  };
  const { unmount } = renderHook(() => useSessionCockpit(true, null, listener));
  await issued.promise;
  unmount();
  await act(waitForRuntimeRequests);
  expect(requests).not.toContain("/api/v1/context-profile/readiness-inputs");
});

it("cannot re-adopt a previous account through a retained compile action after unmount", async () => {
  const { result, unmount } = renderHook(() => useSessionDelivery(listenerInputs()));
  const stale = result.current.compile;
  unmount();
  selectAccount(1);
  adoptSessionDelivery(bystander);
  await stale();
  expect(sessionDeliveryState().accountId).toBe(bystander);
  expect(sessionDeliveryState().compileRequest).toBeNull();
  expect(requests).toEqual([]);
});

it("honours a reset while publishing the compiling notice before sending anything", async () => {
  let observed = false;
  const release = subscribeSessionDelivery(() => {
    if (sessionDeliveryState().compiling) {
      observed = true;
      resetSessionDelivery();
    }
  });
  try {
    await compileSessionDelivery(listenerInputs());
  } finally {
    release();
  }
  expect(observed).toBe(true);
  expect(sessionDeliveryState().compileRequest).toBeNull();
  expect(requests).toEqual([]);
});

it("does not re-adopt the original account during a sign-out on a mounted page", async () => {
  const { result } = renderHook(() => useSessionDelivery(listenerInputs()));
  const action = result.current.compile;
  selectAccount(null);
  act(() => adoptSessionDelivery(null));
  await act(action);
  expect(sessionDeliveryState().accountId).toBeNull();
  expect(requests).toEqual([]);
});
