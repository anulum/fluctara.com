// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Guided resonance breathing test tests
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calibrationMessages } from "@/lib/calibration-messages";
import { parsePassport, type CalibrationPassport } from "@/lib/calibration-passport-contracts";
import type { ResonanceProgress, ResonanceStart, ResonanceState } from "@/lib/calibration-resonance";
import { BiometricChoiceRequired } from "@/lib/privacy-choice";
import { fullPassport } from "./calibration-fixtures";
import { breathingCue, browserConnect, pause, ResonanceTest, unlessAborted, type ResonanceDependencies } from "./ResonanceTest";

const messages = calibrationMessages("en");
const PLAN: ResonanceStart = { testId: "abcd1234", frequenciesHz: [0.05, 0.1], perFrequencyS: 120, baselineS: 60 };
const BASELINE: ResonanceState = { phase: "baseline", frequencyIdx: 0, inhaleS: 5, exhaleS: 5, breathsPerMin: 6, optimumHz: null };
const TESTING: ResonanceState = { phase: "testing", frequencyIdx: 0, inhaleS: 10, exhaleS: 10, breathsPerMin: 3, optimumHz: null };
const ANALYSIS: ResonanceState = { phase: "analysis", frequencyIdx: 2, inhaleS: null, exhaleS: null, breathsPerMin: null, optimumHz: null };

function progress(phase: ResonanceProgress["phase"], frequencyIdx: number, coherence: number, optimumHz: number | null = null): ResonanceProgress {
  return { phase, frequencyIdx, coherence, optimumHz };
}

/** A passport whose resonance rate came from ``testId``. */
function measuredBy(testId: string): CalibrationPassport {
  const base = fullPassport();
  const components = base.components as Record<string, Record<string, unknown>>;
  return parsePassport({ ...base, components: { ...components, breath_resonance: { ...components.breath_resonance, source_record_id: `breath.resonance-test:${testId}` } } });
}

/** Dependencies with a sensor whose beats the test feeds by hand. */
function harness() {
  let feed: (intervals: number[]) => void = () => undefined;
  const disconnect = vi.fn().mockResolvedValue(undefined);
  const connect = vi.fn(async (onIntervals: (intervals: number[]) => void) => {
    feed = onIntervals;
    return { label: "Chest strap", disconnect };
  });
  const api = { start: vi.fn().mockResolvedValue(PLAN), state: vi.fn().mockResolvedValue(BASELINE), send: vi.fn() };
  const readPassport = vi.fn();
  const dependencies: ResonanceDependencies = {
    api: api as unknown as ResonanceDependencies["api"], passports: { read: readPassport }, connector: () => connect, batchMs: 1000,
  };
  return { dependencies, api, readPassport, connect, disconnect, beat: (intervals: number[]) => act(() => feed(intervals)) };
}

async function press(name: string) {
  await act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
}

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ResonanceTest", () => {
  it("connects a strap, paces every stage and reports a recorded result", async () => {
    const h = harness();
    const onFinished = vi.fn();
    h.api.send
      .mockResolvedValueOnce(progress("baseline", 0, 0.4))
      .mockResolvedValueOnce(progress("testing", 0, 0.5))
      .mockResolvedValueOnce(progress("analysis", 2, 0.6))
      .mockResolvedValueOnce(progress("complete", 2, 0.6, 0.1));
    h.api.state.mockResolvedValueOnce(BASELINE).mockResolvedValueOnce(TESTING).mockResolvedValueOnce(ANALYSIS);
    h.readPassport.mockResolvedValueOnce(measuredBy("abcd1234"));
    render(<ResonanceTest messages={messages} dependencies={h.dependencies} onFinished={onFinished} />);
    await press(messages.resonanceConnect);
    await h.beat([900, 905, 910]);
    expect(screen.getByText(messages.resonanceConnected("Chest strap", 3))).toBeTruthy();
    await press(messages.resonanceStart);
    expect(screen.getByRole("status").textContent).toBe(messages.resonanceBaseline(6));
    expect(screen.getByText(messages.resonanceIn(5))).toBeTruthy();
    await h.beat([880, 890]);
    await advance(1000);
    expect(h.api.send).toHaveBeenLastCalledWith("abcd1234", [880, 890], expect.any(AbortSignal));
    expect(screen.getByText(messages.resonanceCoherence(0.4))).toBeTruthy();
    await advance(5000);
    expect(screen.getByText(messages.resonanceOut(4))).toBeTruthy();
    expect(h.api.send).toHaveBeenCalledTimes(1);
    await h.beat([870, 880]);
    await advance(1000);
    expect(screen.getByRole("status").textContent).toBe(messages.resonanceTesting(3, 1, 2));
    await h.beat([870, 880]);
    await advance(1000);
    expect(screen.getByRole("status").textContent).toBe(messages.resonanceAnalysing);
    expect(screen.queryByText(/Breathe/)).toBeNull();
    await h.beat([870, 880]);
    await advance(1000);
    expect(screen.getByRole("status").textContent).toBe(messages.resonanceDone(6));
    expect(screen.getByText(messages.resonanceSaved)).toBeTruthy();
    expect(onFinished).toHaveBeenCalledWith(expect.objectContaining({ revision: 3 }));
    await press(messages.resonanceStop);
    expect(h.disconnect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: messages.resonanceConnect })).toBeTruthy();
  });

  it("reports a test without a result that the passport did not record", async () => {
    const h = harness();
    const onFinished = vi.fn();
    h.api.send.mockResolvedValueOnce(progress("complete", 2, 0, null));
    h.readPassport.mockRejectedValueOnce(new Error("offline"));
    render(<ResonanceTest messages={messages} dependencies={h.dependencies} onFinished={onFinished} />);
    await press(messages.resonanceConnect);
    await press(messages.resonanceStart);
    await h.beat([900, 905]);
    await advance(1000);
    expect(screen.getByRole("status").textContent).toBe(messages.resonanceNone);
    expect(screen.getByText(messages.resonanceNotSaved)).toBeTruthy();
    expect(onFinished).toHaveBeenCalledWith(null);
  });

  it("ignores answers that arrive after a stop, during the run and during the start", async () => {
    const h = harness();
    let answer!: (value: ResonanceProgress) => void;
    h.api.send.mockReturnValueOnce(new Promise<ResonanceProgress>((resolve) => { answer = resolve; }));
    render(<ResonanceTest messages={messages} dependencies={h.dependencies} onFinished={vi.fn()} />);
    await press(messages.resonanceConnect);
    await press(messages.resonanceStart);
    await h.beat([900, 905]);
    await advance(1000);
    await press(messages.resonanceStop);
    await act(async () => { answer(progress("testing", 0, 0.5)); });
    expect(screen.getByRole("button", { name: messages.resonanceConnect })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();

    let started!: (value: ResonanceStart) => void;
    h.api.start.mockReturnValueOnce(new Promise<ResonanceStart>((resolve) => { started = resolve; }));
    await press(messages.resonanceConnect);
    await press(messages.resonanceStart);
    await press(messages.resonanceStop);
    await act(async () => { started(PLAN); });
    expect(screen.getByRole("button", { name: messages.resonanceConnect })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows connection, start and mid-run failures and keeps the sensor", async () => {
    const h = harness();
    h.connect.mockRejectedValueOnce(new Error("Bluetooth chooser cancelled"));
    render(<ResonanceTest messages={messages} dependencies={h.dependencies} onFinished={vi.fn()} />);
    await press(messages.resonanceConnect);
    expect(screen.getByRole("alert").textContent).toBe(`${messages.resonanceFailed} Bluetooth chooser cancelled`);
    await press(messages.resonanceConnect);
    expect(screen.queryByRole("alert")).toBeNull();
    h.api.start.mockRejectedValueOnce(new Error("server busy"));
    await press(messages.resonanceStart);
    expect(screen.getByRole("alert").textContent).toBe(`${messages.resonanceFailed} server busy`);
    h.api.send.mockRejectedValueOnce(new Error("Test not found or complete"));
    await press(messages.resonanceStart);
    await h.beat([900, 905]);
    await advance(1000);
    expect(screen.getByRole("alert").textContent).toBe(`${messages.resonanceFailed} Test not found or complete`);
    expect(screen.getByRole("button", { name: messages.resonanceStart })).toBeTruthy();
  });

  it("asks for the biometric choice when the server refuses the beats, and keeps the sensor", async () => {
    const h = harness();
    h.api.send.mockRejectedValueOnce(new BiometricChoiceRequired());
    render(<ResonanceTest messages={messages} dependencies={h.dependencies} onFinished={vi.fn()} />);
    await press(messages.resonanceConnect);
    await press(messages.resonanceStart);
    await h.beat([900, 905]);
    await advance(1000);
    expect(screen.getByRole("alert").textContent).toBe(`${messages.resonanceNeedsChoice} ${messages.privacyLink}`);
    expect(screen.getByRole("link", { name: messages.privacyLink }).getAttribute("href")).toBe("/privacy");
    expect(h.disconnect).not.toHaveBeenCalled();
    h.api.send.mockResolvedValueOnce(progress("complete", 2, 0, null));
    h.readPassport.mockResolvedValueOnce(null);
    await press(messages.resonanceStart);
    expect(screen.queryByRole("alert")).toBeNull();
    await h.beat([900, 905]);
    await advance(1000);
    expect(screen.getByRole("status").textContent).toBe(messages.resonanceNone);
  });

  it("disconnects a sensor that is stopped before any test starts", async () => {
    const h = harness();
    render(<ResonanceTest messages={messages} dependencies={h.dependencies} onFinished={vi.fn()} />);
    await press(messages.resonanceConnect);
    await press(messages.resonanceStop);
    expect(h.disconnect).toHaveBeenCalledTimes(1);
    expect(h.api.start).not.toHaveBeenCalled();
  });

  it("says when the browser has no Web Bluetooth, and disconnects on unmount", async () => {
    const h = harness();
    const view = render(<ResonanceTest messages={messages} dependencies={{ ...h.dependencies, connector: () => null }} onFinished={vi.fn()} />);
    expect(screen.getByText(messages.resonanceNoBluetooth)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    view.unmount();
    render(<ResonanceTest messages={messages} dependencies={h.dependencies} onFinished={vi.fn()} />);
    await press(messages.resonanceConnect);
    await press(messages.resonanceStart);
    cleanup();
    expect(h.disconnect).toHaveBeenCalledTimes(1);
  });
});

describe("resonance helpers", () => {
  it("cues inhale and exhale with the seconds left, and nothing without pacing", () => {
    expect(breathingCue(BASELINE, 0)).toEqual({ inhale: true, secondsLeft: 5 });
    expect(breathingCue(BASELINE, 9_100)).toEqual({ inhale: false, secondsLeft: 1 });
    expect(breathingCue(BASELINE, -1_000)).toEqual({ inhale: false, secondsLeft: 1 });
    expect(breathingCue(ANALYSIS, 0)).toBeNull();
    expect(breathingCue({ ...BASELINE, exhaleS: null }, 0)).toBeNull();
  });

  it("waits until aborted and refuses an answer that outlived its run", async () => {
    const controller = new AbortController();
    const waited = pause(1000, controller.signal);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(waited).resolves.toBeUndefined();
    const cut = pause(1000, controller.signal);
    controller.abort();
    await expect(cut).rejects.toThrow("Aborted");
    await expect(unlessAborted(Promise.resolve(1), controller.signal)).rejects.toThrow("Aborted");
    await expect(unlessAborted(Promise.resolve(1), new AbortController().signal)).resolves.toBe(1);
  });

  it("connects through Web Bluetooth only when the browser offers it", async () => {
    vi.stubGlobal("navigator", {});
    expect(browserConnect()).toBeNull();
    let notify: ((event: Event) => void) | null = null;
    const characteristic = {
      value: null,
      addEventListener: (_type: string, listener: (event: Event) => void) => { notify = listener; },
      removeEventListener: () => undefined,
      startNotifications: async () => undefined,
      stopNotifications: async () => undefined,
    };
    const bluetooth = {
      requestDevice: async () => ({
        id: "strap-1", name: "Strap", gatt: {
          connected: true,
          connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async () => characteristic }) }),
          disconnect: () => undefined,
        },
      }),
    };
    vi.stubGlobal("navigator", { bluetooth });
    const connect = browserConnect();
    expect(connect).not.toBeNull();
    const intervals: number[][] = [];
    const link = await connect!((values) => intervals.push(values));
    expect(link.label).toBe("Strap");
    // Flags 0x10: 8-bit heart rate followed by one RR interval of 1024/1024 s.
    notify!({ target: { value: new DataView(new Uint8Array([0x10, 60, 0x00, 0x04]).buffer) } } as unknown as Event);
    expect(intervals).toEqual([[1000]]);
    await link.disconnect();
  });
});
