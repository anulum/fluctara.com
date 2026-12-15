// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport workspace tests
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calibrationDisplaysApi, displayLink, parseDisplayProfiles } from "@/lib/calibration-displays";
import { BiometricChoiceRequired } from "@/lib/privacy-choice";
import { calibrationPassportApi, PersonalisationChoiceRequired } from "@/lib/calibration-passport-api";
import { emptyComponents, parsePassport, type CalibrationPassport } from "@/lib/calibration-passport-contracts";
import { calibrationMessages } from "@/lib/calibration-messages";
import { audioLoopbackFixture, displayProfileJson, fakeProbe, fullPassport } from "./calibration-fixtures";
import { pitchAt } from "./TinnitusMatch";
import { Workspace, type WorkspaceDependencies } from "./Workspace";

const messages = calibrationMessages("en");

/** A passport API double whose every call is recorded. */
function fakeApi(initial: CalibrationPassport | null) {
  const api = { read: vi.fn().mockResolvedValue(initial), save: vi.fn(), remove: vi.fn().mockResolvedValue(true) };
  return { api, typed: api as unknown as WorkspaceDependencies["api"] };
}

/** A display profile client double listing ``profiles`` (server JSON). */
function fakeDisplays(profiles: unknown[] = []) {
  const displays = { list: vi.fn().mockResolvedValue(parseDisplayProfiles(profiles)) };
  return { displays, typed: displays as unknown as WorkspaceDependencies["displays"] };
}

/** Resonance dependencies whose sensor connects but whose test is never started here. */
function idleResonance(): WorkspaceDependencies["resonance"] {
  return {
    api: { start: vi.fn(), state: vi.fn(), send: vi.fn() } as unknown as WorkspaceDependencies["resonance"]["api"],
    passports: { read: vi.fn() },
    connector: () => async () => ({ label: "strap", disconnect: async () => undefined }),
    batchMs: 5000,
  };
}

/** A promise with its settle functions exposed. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function region(name: string) {
  return within(screen.getByRole("region", { name }));
}

async function press(scope: ReturnType<typeof region>, name: string) {
  await act(async () => { fireEvent.click(scope.getByRole("button", { name })); });
}

/** Answer the three headphone questions. */
async function headphoneCheck(answers: readonly string[]) {
  const scope = region(messages.headphonesTitle);
  await press(scope, messages.start);
  for (const answer of answers) await press(scope, answer);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Workspace", () => {
  it("loads an empty passport, saves a headphone check and shows the new revision", async () => {
    const { api, typed } = fakeApi(null);
    const { probe } = fakeProbe();
    const pending = deferred<CalibrationPassport>();
    api.save.mockReturnValueOnce(pending.promise);
    render(<Workspace messages={messages} dependencies={{ api: typed, displays: fakeDisplays().typed, resonance: idleResonance(), createProbe: () => probe }} />);
    expect(screen.getByRole("status").textContent).toBe(messages.loading);
    await screen.findByText(messages.empty);
    await headphoneCheck([messages.heard, messages.heard, messages.heard]);
    expect(screen.getByText(messages.saving)).toBeTruthy();
    expect(api.save).toHaveBeenCalledWith(null, {
      ...emptyComponents(),
      headphones: expect.objectContaining({ left_channel_heard: true, right_channel_heard: true, phase_check_passed: true, mono_downmix_detected: false }),
    }, expect.any(AbortSignal));
    await act(async () => { pending.resolve(parsePassport(fullPassport({ revision: 1 }))); });
    expect(screen.getByText(messages.saved)).toBeTruthy();
    expect(screen.queryByText(messages.saving)).toBeNull();
    expect(screen.getByText(/Revision 1/)).toBeTruthy();
  });

  it("carries stored components forward and saves against the latest returned revision", async () => {
    const stored = parsePassport(fullPassport());
    const returned = parsePassport(fullPassport({ revision: 4 }));
    const { api, typed } = fakeApi(stored);
    api.save.mockResolvedValueOnce(returned).mockResolvedValueOnce(parsePassport(fullPassport({ revision: 5 })));
    render(<Workspace messages={messages} dependencies={{ api: typed, displays: fakeDisplays().typed, resonance: idleResonance(), createProbe: () => fakeProbe().probe }} />);
    await screen.findByText(/Revision 3/);
    await press(region(messages.tinnitusTitle), messages.saveMatch);
    const [current, components] = api.save.mock.calls[0] as [CalibrationPassport, CalibrationPassport["components"]];
    expect(current).toBe(stored);
    expect(components.iaf).toEqual(stored.components.iaf);
    expect(components.breath_resonance).toEqual(stored.components.breath_resonance);
    expect(components.tinnitus).toMatchObject({ matched_frequency_hz: pitchAt(300), loudness_dbfs: -50, provenance: "behavioral_match" });
    await screen.findByText(/Revision 4/);
    await headphoneCheck([messages.heard, messages.heard, messages.notHeard]);
    expect(api.save.mock.calls[1][0]).toBe(returned);
    expect((api.save.mock.calls[1][1] as CalibrationPassport["components"]).headphones?.mono_downmix_detected).toBe(true);
    await screen.findByText(/Revision 5/);
  });

  it("saves the settled hearing thresholds with the named output device", async () => {
    const { api, typed } = fakeApi(null);
    api.save.mockResolvedValueOnce(parsePassport(fullPassport({ revision: 1 })));
    render(<Workspace messages={messages} dependencies={{ api: typed, displays: fakeDisplays().typed, resonance: idleResonance(), createProbe: () => fakeProbe().probe }} />);
    await screen.findByText(messages.empty);
    const hearing = region(messages.hearingTitle);
    fireEvent.change(hearing.getByLabelText(messages.deviceLabel), { target: { value: "earbuds" } });
    await press(hearing, messages.start);
    // A listener who hears every tone down to the floor settles each run at the floor.
    for (let guard = 0; guard < 100 && hearing.queryByRole("status"); guard += 1) await press(hearing, messages.heard);
    expect(api.save).toHaveBeenCalledTimes(1);
    const components = api.save.mock.calls[0][1] as CalibrationPassport["components"];
    expect(components.hearing?.output_device_label).toBe("earbuds");
    expect(components.hearing?.thresholds.map((tone) => tone.threshold_dbfs)).toEqual(Array<number>(8).fill(-100));
    await screen.findByText(/Revision 1/);
  });

  it("points to the privacy choice when saving needs it and reports other failures", async () => {
    const { api, typed } = fakeApi(null);
    api.save.mockRejectedValueOnce(new PersonalisationChoiceRequired()).mockRejectedValueOnce(new BiometricChoiceRequired()).mockRejectedValueOnce(new Error("revision conflict"));
    render(<Workspace messages={messages} dependencies={{ api: typed, displays: fakeDisplays().typed, resonance: idleResonance(), createProbe: () => fakeProbe().probe }} />);
    await screen.findByText(messages.empty);
    await press(region(messages.tinnitusTitle), messages.saveMatch);
    expect(screen.getByRole("alert").textContent).toContain(messages.needsChoice);
    expect(screen.getByRole("link", { name: messages.privacyLink }).getAttribute("href")).toBe("/privacy");
    await press(region(messages.tinnitusTitle), messages.saveMatch);
    expect(screen.getByRole("alert").textContent).toContain(messages.iafNeedsChoice);
    await press(region(messages.tinnitusTitle), messages.saveMatch);
    expect(screen.getByRole("alert").textContent).toBe(`${messages.failed} revision conflict`);
    expect(screen.queryByRole("link", { name: messages.privacyLink })).toBeNull();
    expect(screen.getByText(messages.empty)).toBeTruthy();
  });

  it("deletes the passport, and keeps it on screen when deletion fails", async () => {
    const { api, typed } = fakeApi(parsePassport(fullPassport()));
    api.remove.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(true);
    render(<Workspace messages={messages} dependencies={{ api: typed, displays: fakeDisplays().typed, resonance: idleResonance(), createProbe: () => fakeProbe().probe }} />);
    await screen.findByText(/Revision 3/);
    await press(region(messages.summaryTitle), messages.remove);
    expect(screen.getByRole("alert").textContent).toBe(`${messages.failed} offline`);
    expect(screen.getByText(/Revision 3/)).toBeTruthy();
    await press(region(messages.summaryTitle), messages.remove);
    expect(api.remove).toHaveBeenCalledTimes(2);
    expect(screen.getByText(messages.empty)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports a failed load, releases the probe on unmount and ignores a load that ends after it", async () => {
    const { api, typed } = fakeApi(null);
    const { probe, dispose } = fakeProbe();
    api.read.mockRejectedValueOnce(new Error("server down"));
    const first = render(<Workspace messages={messages} dependencies={{ api: typed, displays: fakeDisplays().typed, resonance: idleResonance(), createProbe: () => probe }} />);
    expect((await screen.findByRole("alert")).textContent).toBe(`${messages.failed} server down`);
    expect(screen.getByText(messages.empty)).toBeTruthy();
    first.unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
    const late = deferred<CalibrationPassport | null>();
    api.read.mockReturnValueOnce(late.promise);
    const second = render(<Workspace messages={messages} dependencies={{ api: typed, displays: fakeDisplays().typed, resonance: idleResonance(), createProbe: () => probe }} />);
    const signal = (api.read.mock.calls[1] as [AbortSignal])[0];
    second.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => { late.reject(new DOMException("aborted", "AbortError")); });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("links another measured display and removes the link", async () => {
    const { api, typed } = fakeApi(parsePassport(fullPassport()));
    api.save.mockResolvedValueOnce(parsePassport(fullPassport({ revision: 4 }))).mockResolvedValueOnce(parsePassport(fullPassport({ revision: 5 })));
    const laptop = displayProfileJson({ profile_sha256: "e".repeat(64) }, { profile_id: "visual.profile.laptop", display_id: "laptop" });
    const { displays } = fakeDisplays([displayProfileJson(), laptop]);
    render(<Workspace messages={messages} dependencies={{ api: typed, displays: displays as unknown as WorkspaceDependencies["displays"], resonance: idleResonance(), createProbe: () => fakeProbe().probe }} />);
    await screen.findByText(/Revision 3/);
    const section = region(messages.displayTitle);
    await screen.findByText(messages.displayLinked);
    await press(section, messages.displayLink);
    const [, linked] = api.save.mock.calls[0] as [CalibrationPassport, CalibrationPassport["components"]];
    expect(linked.display).toEqual(displayLink(parseDisplayProfiles([laptop])[0]));
    expect(linked.hearing).toEqual(parsePassport(fullPassport()).components.hearing);
    await screen.findByText(/Revision 4/);
    await press(region(messages.displayTitle), messages.displayUnlink);
    expect((api.save.mock.calls[1][1] as CalibrationPassport["components"]).display).toBeNull();
    expect(displays.list).toHaveBeenCalledTimes(1);
  });

  it("reports unreadable display profiles and ignores a list that ends after unmount", async () => {
    const { typed } = fakeApi(null);
    const { displays } = fakeDisplays();
    displays.list.mockRejectedValueOnce(new Error("offline"));
    const typedDisplays = displays as unknown as WorkspaceDependencies["displays"];
    const first = render(<Workspace messages={messages} dependencies={{ api: typed, displays: typedDisplays, resonance: idleResonance(), createProbe: () => fakeProbe().probe }} />);
    await screen.findByText(messages.empty);
    expect((await region(messages.displayTitle).findByRole("alert")).textContent).toBe(messages.displayFailed);
    first.unmount();
    const late = deferred<never>();
    displays.list.mockReturnValueOnce(late.promise);
    const second = render(<Workspace messages={messages} dependencies={{ api: typed, displays: typedDisplays, resonance: idleResonance(), createProbe: () => fakeProbe().probe }} />);
    second.unmount();
    await act(async () => { late.reject(new DOMException("aborted", "AbortError")); });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the passport the resonance test returns and keeps the old one when none comes back", async () => {
    const { typed } = fakeApi(parsePassport(fullPassport()));
    const plan = { testId: "abcd1234", frequenciesHz: [0.1], perFrequencyS: 120, baselineS: 60 };
    const state = { phase: "baseline", frequencyIdx: 0, inhaleS: 5, exhaleS: 5, breathsPerMin: 6, optimumHz: null };
    let feed: (intervals: number[]) => void = () => undefined;
    const read = vi.fn().mockResolvedValueOnce(parsePassport(fullPassport({ revision: 9 }))).mockResolvedValueOnce(null);
    const resonance: WorkspaceDependencies["resonance"] = {
      api: {
        start: vi.fn().mockResolvedValue(plan),
        state: vi.fn().mockResolvedValue(state),
        send: vi.fn().mockResolvedValue({ phase: "complete", frequencyIdx: 1, coherence: 0.5, optimumHz: 0.1 }),
      } as unknown as WorkspaceDependencies["resonance"]["api"],
      passports: { read },
      connector: () => async (onIntervals) => { feed = onIntervals; return { label: "strap", disconnect: async () => undefined }; },
      batchMs: 5,
    };
    render(<Workspace messages={messages} dependencies={{ api: typed, displays: fakeDisplays().typed, resonance, createProbe: () => fakeProbe().probe }} />);
    await screen.findByText(/Revision 3/);
    const section = region(messages.resonanceTitle);
    // First run: the server recorded the rate, so the summary shows the new revision.
    await press(section, messages.resonanceConnect);
    await press(section, messages.resonanceStart);
    act(() => feed([900, 905]));
    await section.findByText(/Your resonance rate/);
    expect(screen.getByText(/Revision 9/)).toBeTruthy();
    // Second run: the passport cannot be read afterwards, so the summary stays as it was.
    await press(section, messages.resonanceStop);
    await press(section, messages.resonanceConnect);
    await press(section, messages.resonanceStart);
    act(() => feed([900, 905]));
    await section.findByText(/Your resonance rate/);
    expect(screen.getByText(/Revision 9/)).toBeTruthy();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("runs the guided acoustic loopback check and saves audio_loopback into the passport", async () => {
    const { api, typed } = fakeApi(null);
    const measured = parsePassport({
      ...fullPassport({ revision: 1, calibrated_anchors: false }),
      components: { ...emptyComponents(), audio_loopback: audioLoopbackFixture() },
    });
    api.save.mockResolvedValueOnce(measured);
    const runLoopback = vi.fn().mockResolvedValueOnce(measured.components.audio_loopback!);
    render(
      <Workspace
        messages={messages}
        dependencies={{
          api: typed,
          displays: fakeDisplays().typed,
          resonance: idleResonance(),
          createProbe: () => fakeProbe().probe,
          loopbackSupported: true,
          runLoopback,
        }}
      />,
    );
    await screen.findByText(messages.empty);
    const loopbackSection = region(messages.loopbackTitle);
    fireEvent.change(loopbackSection.getByLabelText(messages.loopbackDeviceLabel), {
      target: { value: "Wired Studio Headphones" },
    });
    await press(loopbackSection, messages.loopbackStart);
    expect(runLoopback).toHaveBeenCalledWith(
      expect.objectContaining({
        outputDeviceLabel: "Wired Studio Headphones",
        outputSinkId: null,
        probeKind: "golay_pair_2048",
        signal: expect.any(AbortSignal),
      }),
    );
    expect(api.save).toHaveBeenCalledWith(
      null,
      { ...emptyComponents(), audio_loopback: measured.components.audio_loopback },
      expect.any(AbortSignal),
    );
    await screen.findByText(/Revision 1/);
  });

  it("uses the real passport client and reports missing browser audio by default", async () => {
    const read = vi.spyOn(calibrationPassportApi, "read").mockResolvedValue(null);
    vi.spyOn(calibrationDisplaysApi, "list").mockResolvedValue([]);
    render(<Workspace messages={messages} />);
    await screen.findByText(messages.empty);
    await screen.findByText(messages.displayNone);
    expect(read).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([messages.noAudio, messages.noAudio, messages.noAudio]);
    expect(screen.getByText(messages.resonanceNoBluetooth)).toBeTruthy();
  });
});
