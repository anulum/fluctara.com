// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-backend Coherence Healing (Lazarus) workspace tests
import { decodeCoherenceUpdate, thresholdLabel } from "@/lib/coherence/client";
import {
  parseCoherenceSocketFrame,
  loadCoherence,
  startCoherenceSession,
  stepCoherenceSession,
  stopCoherenceSession,
  admitStep,
  admitTargets,
} from "@/lib/coherence/client";
import { locks } from "node:worker_threads";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, afterAll, afterEach, it, expect } from "vitest";
import { CoherenceWorkspace } from "@/components/coherence/CoherenceWorkspace";
import { startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { BiometricChoiceRequired } from "@/lib/privacy-choice";
beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  await startRuntime();
});
afterAll(stopRuntime);
afterEach(cleanup);

it("keeps the keyboard on the session button and says aloud what became of the session", async () => {
  render(<CoherenceWorkspace />);
  const start = await screen.findByRole("button", { name: "Start simulation" });
  const region = screen.getByText("No active Coherence simulation.").parentElement!;
  expect(region.getAttribute("aria-live")).toBe("polite");
  start.focus();
  fireEvent.click(start);
  const stop = await screen.findByRole("button", { name: "Stop session" });
  expect(document.activeElement).toBe(stop);
  expect(region.isConnected && region.textContent).toBe("Coherence simulation active.");

  const step = screen.getByRole<HTMLButtonElement>("button", { name: "Step phase evolution" });
  step.focus();
  fireEvent.click(step);
  expect(step.disabled).toBe(true);
  // A browser takes the focus from a disabled button; the test document leaves that to the test.
  step.blur();
  await waitFor(() => expect(step.disabled).toBe(false));
  expect(document.activeElement).toBe(step);

  stop.focus();
  fireEvent.click(stop);
  await screen.findByRole("button", { name: "Start simulation" });
  expect(document.activeElement).toBe(stop);
  expect(region.textContent).toBe("No active Coherence simulation.");
});

it("requires consent even for a manual zero and never infers a measurement", async () => {
  const { targets } = await loadCoherence();
  await startCoherenceSession(targets.targets[0]);
  try {
    expect((await stepCoherenceSession(0.05, null)).provenance).toBe("simulated");
    await expect(stepCoherenceSession(0.05, 0)).rejects.toBeInstanceOf(BiometricChoiceRequired);
    for (const provenance of ["simulated", "manual", "measured", undefined]) {
      const parsed = parseCoherenceSocketFrame({ type: "state", phi: 0.6, provenance });
      if (provenance === "manual" || provenance === "simulated")
        expect(parsed).toMatchObject({ kind: "state", provenance });
      else expect(parsed).toBeNull();
    }
  } finally {
    await stopCoherenceSession();
  }
  expect((await loadCoherence()).session.active).toBe(false);
});

it("keeps a typed value on the page while the biometric choice is missing", async () => {
  const send = globalThis.fetch;
  const bodies: string[] = [];
  globalThis.fetch = (input, options) => {
    bodies.push(String(options?.body));
    return send(input, options);
  };
  try {
    await expect(stepCoherenceSession(0.05, 0.75)).rejects.toBeInstanceOf(BiometricChoiceRequired);
  } finally {
    globalThis.fetch = send;
  }
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toContain("PUR-BIOMETRIC");
  expect(bodies[0]).not.toContain("0.75");
});

it("rejects foreign wire formats and exposes explicit session errors", () => {
  for (const frame of [null, 2, {}, { type: "state", phi: null }, { type: "error" }])
    expect(parseCoherenceSocketFrame(frame)).toBeNull();
  expect(parseCoherenceSocketFrame({ type: "state", error: "no active session" })).toMatchObject({
    kind: "error",
  });
  expect(parseCoherenceSocketFrame({ type: "error", msg: "bad step" })).toEqual({
    kind: "error",
    message: "bad step",
  });
  expect(parseCoherenceSocketFrame({ type: "stopped" })).toEqual({ kind: "stopped" });
  expect(
    parseCoherenceSocketFrame({
      type: "error",
      code: "privacy_choice_required",
      purpose: "PUR-BIOMETRIC",
    }),
  ).toEqual({ kind: "biometric_choice_required" });
});

it("requires disclosed targets and matching step provenance", async () => {
  const { targets } = await loadCoherence();
  expect(() => admitTargets({ ...targets, non_clinical_boundary: "" })).toThrow();
  expect(() => admitTargets({ ...targets, evidence_class: "history" })).toThrow();
  for (const result of [{}, { phi: NaN }, { phi: 0.5, provenance: "measured" }])
    expect(() => admitStep(result, true)).toThrow();
});

it("refuses a malformed or unrelated update and separates model threshold status", () => {
  for (const text of ["not json", "null", '{"type":"stopped"}'])
    expect(decodeCoherenceUpdate(text)).toMatchObject({ kind: "error" });
  expect(decodeCoherenceUpdate('{"type":"state","phi":0.2,"provenance":"manual"}')).toMatchObject({
    kind: "state",
  });
  expect(thresholdLabel(true)).toBe("Reached");
  expect(thresholdLabel(false)).toBe("Below threshold");
});
