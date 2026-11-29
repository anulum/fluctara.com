// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration check, test, match and summary component tests
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parsePassport } from "@/lib/calibration-passport-contracts";
import { displayLink, parseDisplayProfiles } from "@/lib/calibration-displays";
import { calibrationMessages } from "@/lib/calibration-messages";
import { audioLoopbackFixture, displayProfileJson, fakeProbe, fullPassport } from "./calibration-fixtures";
import { DisplayLink } from "./DisplayLink";
import { HeadphoneCheck, headphoneResult } from "./HeadphoneCheck";
import { HEARING_RUNS, HearingTest } from "./HearingTest";
import { componentValue, PassportSummary } from "./PassportSummary";
import { pitchAt, TinnitusMatch } from "./TinnitusMatch";

const messages = calibrationMessages("en");

async function click(name: string) {
  await act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
}

afterEach(cleanup);

describe("HeadphoneCheck", () => {
  it("plays left, right and anti-phase tones and reports a mono downmix", async () => {
    const { probe, play } = fakeProbe();
    const onDone = vi.fn();
    render(<HeadphoneCheck probe={probe} messages={messages} onDone={onDone} />);
    await click("Start");
    expect(play).toHaveBeenLastCalledWith(expect.objectContaining({ route: "left", levelDbfs: -30 }));
    await click("Play again");
    expect(play).toHaveBeenCalledTimes(2);
    await click("Yes, I heard it");
    expect(play).toHaveBeenLastCalledWith(expect.objectContaining({ route: "right" }));
    expect(screen.getByRole("status").textContent).toBe(messages.headphoneQuestions.right);
    await click("Yes, I heard it");
    expect(play).toHaveBeenLastCalledWith(expect.objectContaining({ route: "antiphase" }));
    await click("No");
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({
      left_channel_heard: true, right_channel_heard: true, phase_check_passed: false, mono_downmix_detected: true,
      provenance: "behavioral_check", source_record_id: null,
    }));
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
  });

  it("does not call a downmix when a channel was missing, and says when audio is unavailable", () => {
    expect(headphoneResult([false, true, false], "2026-11-19T08:00:00Z").mono_downmix_detected).toBe(false);
    render(<HeadphoneCheck probe={null} messages={messages} onDone={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toBe(messages.noAudio);
  });
});

describe("HearingTest", () => {
  it("runs one staircase per ear and tone and reports the settled thresholds", async () => {
    const { probe, play } = fakeProbe();
    const onDone = vi.fn();
    render(<HearingTest probe={probe} messages={messages} onDone={onDone} />);
    expect((screen.getByRole("button", { name: "Start" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(messages.deviceLabel), { target: { value: " studio headphones " } });
    await click("Start");
    expect(play).toHaveBeenLastCalledWith(expect.objectContaining({ route: "left", frequencyHz: 1000, levelDbfs: -40 }));
    await click("Play again");
    for (let run = 0; run < HEARING_RUNS.length; run += 1) {
      if (run === 1) {
        // The right ear at 1000 Hz is never heard: the run ends at the ceiling without a threshold.
        for (let i = 0; i < 3; i += 1) await click("No");
        continue;
      }
      // A listener with a −63 dBFS threshold.
      for (let guard = 0; guard < 40 && screen.queryByRole("status"); guard += 1) {
        const level = (play.mock.lastCall?.[0] as { levelDbfs: number }).levelDbfs;
        const before = screen.getByRole("status").textContent;
        await click(level >= -63 ? "Yes, I heard it" : "No");
        if (screen.queryByRole("status")?.textContent !== before) break;
      }
    }
    expect(onDone).toHaveBeenCalledTimes(1);
    const component = onDone.mock.calls[0][0] as { output_device_label: string; thresholds: { ear: string; frequency_hz: number }[] };
    expect(component.output_device_label).toBe("studio headphones");
    expect(component.thresholds).toHaveLength(HEARING_RUNS.length - 1);
    expect(component.thresholds.some((tone) => tone.ear === "right" && tone.frequency_hz === 1000)).toBe(false);
    expect(screen.getByText(messages.notAudible("right", 1000))).toBeTruthy();
  });

  it("reports nothing when no tone settled, and says when audio is unavailable", async () => {
    const { probe } = fakeProbe();
    const onDone = vi.fn();
    render(<HearingTest probe={probe} messages={messages} onDone={onDone} />);
    fireEvent.change(screen.getByLabelText(messages.deviceLabel), { target: { value: "earbuds" } });
    await click("Start");
    for (let run = 0; run < HEARING_RUNS.length; run += 1) {
      for (let i = 0; i < 3; i += 1) await click("No");
    }
    expect(onDone).not.toHaveBeenCalled();
    cleanup();
    render(<HearingTest probe={null} messages={messages} onDone={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toBe(messages.noAudio);
  });
});

describe("TinnitusMatch", () => {
  it("maps the slider logarithmically and saves the matched pitch and loudness", async () => {
    expect(pitchAt(0)).toBe(125);
    expect(pitchAt(400)).toBe(12_000);
    expect(pitchAt(-5)).toBe(125);
    const { probe, play } = fakeProbe();
    const onDone = vi.fn();
    render(<TinnitusMatch probe={probe} messages={messages} onDone={onDone} />);
    const [pitch, loudness] = screen.getAllByRole("slider");
    fireEvent.change(pitch, { target: { value: "200" } });
    fireEvent.change(loudness, { target: { value: "-60" } });
    await click("Play again");
    expect(play).toHaveBeenLastCalledWith(expect.objectContaining({ frequencyHz: pitchAt(200), levelDbfs: -60, route: "both" }));
    await click("Save this match");
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ matched_frequency_hz: pitchAt(200), loudness_dbfs: -60, provenance: "behavioral_match" }));
    cleanup();
    render(<TinnitusMatch probe={null} messages={messages} onDone={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toBe(messages.noAudio);
  });
});

describe("PassportSummary", () => {
  it("lists every stored component with its provenance and offers deletion", () => {
    const passport = parsePassport(fullPassport());
    const onRemove = vi.fn();
    render(<PassportSummary passport={passport} messages={messages} busy={false} onRemove={onRemove} />);
    expect(screen.getByText(messages.calibrated)).toBeTruthy();
    expect(screen.getByText(/10\.20 Hz — measured from EEG by the server/)).toBeTruthy();
    expect(screen.getByText(/6\.0 \/min — measured by a complete resonance test/)).toBeTruthy();
    expect(screen.getByText(/✓ ✓ ✓/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: messages.remove }));
    expect(onRemove).toHaveBeenCalled();
  });

  it("shows an empty passport and values for absent components", () => {
    render(<PassportSummary passport={null} messages={messages} busy onRemove={vi.fn()} />);
    expect(screen.getByText(messages.empty)).toBeTruthy();
    const empty = { iaf: null, breath_resonance: null, hearing: null, headphones: null, tinnitus: null, display: null, audio_loopback: null };
    for (const key of ["iaf", "breath_resonance", "hearing", "headphones", "tinnitus", "display"] as const) {
      expect(componentValue(key, empty)).toBe("");
    }
    const partial = parsePassport({ ...fullPassport({ calibrated_anchors: false }), components: { ...empty, headphones: (fullPassport().components as Record<string, unknown>).headphones } });
    cleanup();
    render(<PassportSummary passport={{ ...partial, components: { ...partial.components, headphones: { ...partial.components.headphones!, left_channel_heard: false } } }} messages={messages} busy onRemove={vi.fn()} />);
    expect(screen.getByText(messages.notCalibrated)).toBeTruthy();
    expect(screen.getByText(/✗ ✓ ✓/)).toBeTruthy();
  });
});

describe("DisplayLink", () => {
  const options = parseDisplayProfiles([
    displayProfileJson(),
    displayProfileJson({ profile_sha256: "d".repeat(64) }, { profile_id: "visual.profile.old", display_id: "old-panel", expires_at: "2020-01-01T00:00:00Z" }),
    displayProfileJson({ profile_sha256: "e".repeat(64) }, { profile_id: "visual.profile.laptop", display_id: "laptop" }),
  ]);
  const props = { messages, busy: false, failed: false, checkedAt: Date.parse("2026-11-19T12:00:00Z"), onLink: vi.fn(), onUnlink: vi.fn() };

  it("shows loading, failure and an empty list", () => {
    const view = render(<DisplayLink {...props} options={null} linked={null} />);
    expect(screen.getByRole("status").textContent).toBe(messages.loading);
    view.rerender(<DisplayLink {...props} options={null} failed linked={null} />);
    expect(screen.getByRole("alert").textContent).toBe(messages.displayFailed);
    view.rerender(<DisplayLink {...props} options={[]} linked={null} />);
    expect(screen.getByText(messages.displayNone)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("marks the linked and expired profiles, links another and removes the link", () => {
    const onLink = vi.fn();
    const onUnlink = vi.fn();
    render(<DisplayLink {...props} options={options} linked={displayLink(options[0])} onLink={onLink} onUnlink={onUnlink} />);
    expect(screen.getByText(messages.displayLinked)).toBeTruthy();
    expect(screen.getByText(messages.displayExpired)).toBeTruthy();
    expect(screen.getByText(messages.displayOption("laptop", "colorimeter-7", "2026-11-01"))).toBeTruthy();
    const links = screen.getAllByRole("button", { name: messages.displayLink });
    expect(links).toHaveLength(1);
    fireEvent.click(links[0]);
    expect(onLink).toHaveBeenCalledWith(options[2]);
    fireEvent.click(screen.getByRole("button", { name: messages.displayUnlink }));
    expect(onUnlink).toHaveBeenCalled();
  });

  it("says when the linked profile is no longer among the account's profiles", () => {
    render(<DisplayLink {...props} options={[options[2]]} linked={displayLink(options[0])} busy />);
    expect(screen.getByText(messages.displayMissing("visual.profile.display-1"))).toBeTruthy();
    expect((screen.getByRole("button", { name: messages.displayLink }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: messages.displayUnlink }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("PassportSummary audio_loopback rendering", () => {
  it("formats admitted and refused audio_loopback components with user-attested provenance", () => {
    const admitted = parsePassport({
      ...fullPassport(),
      components: { ...(fullPassport().components as Record<string, unknown>), audio_loopback: audioLoopbackFixture() },
    });
    expect(componentValue("audio_loopback", admitted.components)).toBe("Wired Studio Headphones · 14.5 ms (< 40 ms)");
    const refused = parsePassport({
      ...fullPassport(),
      components: {
        ...(fullPassport().components as Record<string, unknown>),
        audio_loopback: audioLoopbackFixture({
          round_trip_latency_ms: 185,
          max_round_trip_latency_ms: 185.2,
          upper_bound_admitted: false,
          refusal_reason: "round_trip_exceeded_40ms",
        }),
      },
    });
    expect(componentValue("audio_loopback", refused.components)).toBe("Wired Studio Headphones · 185.0 ms (refused)");
    expect(componentValue("audio_loopback", parsePassport(fullPassport()).components)).toBe("");
    render(<PassportSummary passport={admitted} messages={messages} busy={false} onRemove={vi.fn()} />);
    expect(screen.getByText(messages.components.audio_loopback)).toBeTruthy();
    expect(screen.getByText(/user-attested acoustic loopback/)).toBeTruthy();
  });
});
