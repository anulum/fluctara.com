// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Guided acoustic loopback calibration card tests

import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calibrationMessages } from "@/lib/calibration-messages";
import type { AudioLoopbackComponent } from "@/lib/calibration-passport-contracts";
import { buildLoopbackProbeStimulus } from "@/lib/loopback-wasm";
import { LoopbackTest } from "./LoopbackTest";

const en = calibrationMessages("en");
const sk = calibrationMessages("sk");

function makeLoopback(overrides: Partial<AudioLoopbackComponent> = {}): AudioLoopbackComponent {
  return {
    measured_at: "2026-11-27T08:00:00Z",
    source_record_id: "timing-report.loopback.0123456789abcdef01234567",
    output_device_label: "Wired Studio Headphones",
    sample_rate_hz: 48_000,
    probe_kind: "golay_pair_2048",
    qualification_kind: "loopback_round_trip_upper_bound",
    round_trip_latency_ms: 14.5,
    max_round_trip_latency_ms: 14.6,
    jitter_ms: 0.08,
    peak_to_sidelobe_db: 32.4,
    repeats: 3,
    upper_bound_admitted: true,
    refusal_reason: "none",
    provenance: "user_attested_loopback",
    timing_report: {
      schema: "fluctara.timing-qualification.v1",
      report_id: "timing-report.loopback.0123456789abcdef01234567",
      measure_qualification_id: "audio.loopback.round-trip-upper-bound",
      base_revision: 1,
      base_revision_sha256: "a".repeat(64),
      exact_setup_ref: "audio.loopback:golay2048:48000hz:0123456789abcdef",
      phase: "loopback",
      budget: {
        budget_id: "loopback-round-trip-upper-bound.v1",
        maximum_total_latency_ns: 39_999_999,
        maximum_total_uncertainty_ns: 5_000_000,
        thresholds: [],
      },
      stages: [
        {
          stage: "actuator",
          state: "within_budget",
          observation_count: 3,
          measured_count: 3,
          inferred_count: 0,
          unavailable_count: 0,
          maximum_latency_ns: 14_600_000,
          p95_latency_ns: 14_600_000,
          maximum_uncertainty_ns: 80_000,
          maximum_absolute_drift_ppb: null,
          maximum_stall_ns: 0,
          maximum_buffering_ns: 0,
          loss_fraction: 0,
          detected_faults: 0,
          undetected_faults: 0,
          limitations: [],
        },
      ],
      total: {
        state: "insufficient_evidence",
        maximum_latency_ns: null,
        p95_latency_ns: null,
        maximum_uncertainty_ns: null,
        limitations: ["loopback evidence cannot qualify physical end-to-end delivery"],
      },
      trace_count: 3,
      analysis_code_sha256: "b".repeat(64),
      environment_sha256: "c".repeat(64),
      observed_at: "2026-11-27T08:00:00Z",
      expires_at: "2026-12-27T08:00:00Z",
      report_sha256: "d".repeat(64),
    },
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LoopbackTest", () => {
  it("runs the guided check with Golay/MLS choice, displays earcup guidance, and reports admitted and refused outcomes", async () => {
    const onDone = vi.fn();
    const admitted = makeLoopback();
    const a2dp = makeLoopback({
      output_device_label: "Bluetooth A2DP Wireless Headphones",
      round_trip_latency_ms: 185,
      max_round_trip_latency_ms: 185.2,
      upper_bound_admitted: false,
      refusal_reason: "round_trip_exceeded_40ms",
    });
    const lowSnr = makeLoopback({
      peak_to_sidelobe_db: 9.2,
      upper_bound_admitted: false,
      refusal_reason: "insufficient_snr",
    });
    const highJitter = makeLoopback({
      jitter_ms: 9.4,
      upper_bound_admitted: false,
      refusal_reason: "excessive_jitter",
    });

    const runner = vi
      .fn()
      .mockResolvedValueOnce(admitted)
      .mockResolvedValueOnce(a2dp)
      .mockResolvedValueOnce(lowSnr)
      .mockResolvedValueOnce(highJitter)
      .mockRejectedValueOnce(new Error("Microphone permission denied"))
      .mockRejectedValueOnce("raw-failure");

    render(
      <LoopbackTest
        messages={en}
        current={null}
        busy={false}
        supported={true}
        sinkBindingSupported={true}
        enumerateSinks={async () => [
          { deviceId: "usb-dac-wired-1", label: "Wired Studio Headphones", concrete: true },
        ]}
        resolvePlanDurationS={async () => 3.0}
        runLoopback={runner}
        onDone={onDone}
      />,
    );

    expect(screen.getByText(en.loopbackGuidance)).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
    });
    const startBtn = screen.getByRole("button", { name: en.loopbackStartForDuration(3.0) }) as HTMLButtonElement;
    expect(startBtn.disabled).toBe(false);

    fireEvent.change(screen.getByLabelText(en.loopbackSinkSelectLabel), {
      target: { value: "usb-dac-wired-1" },
    });
    fireEvent.change(screen.getByLabelText(en.loopbackProbeLabel), {
      target: { value: "mls_2047" },
    });

    // 1) Admitted < 40 ms (verifies outputSinkId + AbortSignal are passed through!)
    await act(async () => {
      fireEvent.click(startBtn);
    });
    expect(runner).toHaveBeenLastCalledWith(
      expect.objectContaining({
        outputDeviceLabel: "Wired Studio Headphones",
        outputSinkId: "usb-dac-wired-1",
        probeKind: "mls_2047",
        signal: expect.any(AbortSignal),
      }),
    );
    expect(onDone).toHaveBeenCalledWith(admitted);
    expect(screen.getByRole("status").textContent).toContain("14.5 ms round-trip");
    expect(screen.getByText(en.loopbackTrustNote)).toBeTruthy();

    // 2) Refused 185 ms A2DP
    await act(async () => {
      fireEvent.click(startBtn);
    });
    expect(screen.getByRole("status").textContent).toContain("185.0 ms");

    // 3) Refused < 18 dB SNR
    await act(async () => {
      fireEvent.click(startBtn);
    });
    expect(screen.getByRole("status").textContent).toContain("9.2 dB");

    // 4) Refused > 5 ms jitter
    await act(async () => {
      fireEvent.click(startBtn);
    });
    expect(screen.getByRole("status").textContent).toContain("9.40 ms");

    // 5) Error object and non-Error rejection
    await act(async () => {
      fireEvent.click(startBtn);
    });
    expect(screen.getByRole("alert").textContent).toBe(`${en.loopbackFailed} Microphone permission denied`);
    await act(async () => {
      fireEvent.click(startBtn);
    });
    expect(screen.getByRole("alert").textContent).toBe(`${en.loopbackFailed} Reload the page and try again.`);
  });

  it("renders unsupported browser notice and Slovak localisation", () => {
    render(
      <LoopbackTest
        messages={sk}
        current={makeLoopback()}
        busy={false}
        supported={false}
        onDone={vi.fn()}
      />,
    );
    expect(screen.getByText(sk.loopbackTitle)).toBeTruthy();
    expect(screen.getByText(sk.loopbackNoMic)).toBeTruthy();
    expect(sk.loopbackStartForDuration(3)).toContain("3.0");
    expect(sk.loopbackAdmitted(14.5, 0.1, 30)).toContain("14.5 ms");
    expect(sk.loopbackRefusedLatency(185)).toContain("185.0 ms");
    expect(sk.loopbackRefusedSnr(10)).toContain("10.0 dB");
    expect(sk.loopbackRefusedJitter(7.5)).toContain("7.50 ms");
  });

  it("aborts in-flight loopback on Cancel click or unmount and discloses unpinned browsers", async () => {
    const signals: AbortSignal[] = [];
    const hangingRunner = vi.fn(
      (opts: { signal?: AbortSignal }) =>
        new Promise<never>((_resolve, reject) => {
          if (opts.signal) {
            signals.push(opts.signal);
            opts.signal.addEventListener("abort", () => reject(new Error("Acoustic loopback check was cancelled")));
          }
        }),
    );

    const view = render(
      <LoopbackTest
        messages={en}
        current={null}
        busy={false}
        supported={true}
        sinkBindingSupported={false}
        enumerateSinks={async () => []}
        resolvePlanDurationS={async (probe) => probe === "mls_2047" ? 2.75 : NaN}
        runLoopback={hangingRunner}
        onDone={vi.fn()}
      />,
    );
    expect(screen.getByText(en.loopbackUnpinnedSinkWarning)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(en.loopbackDeviceLabel), {
      target: { value: "Wired Studio Headphones" },
    });
    await act(async () => {
      fireEvent.change(screen.getByLabelText(en.loopbackProbeLabel), {
        target: { value: "mls_2047" },
      });
    });
    const startBtn = screen.getByRole("button", { name: en.loopbackStartForDuration(2.75) });
    await act(async () => {
      fireEvent.click(startBtn);
    });
    const cancelBtn = screen.getByRole("button", { name: en.loopbackCancel });
    await act(async () => {
      fireEvent.click(cancelBtn);
    });
    expect(signals[0]?.aborted).toBe(true);

    // Start again and unmount mid-flight -> must abort cleanly!
    await act(async () => {
      fireEvent.click(startBtn);
    });
    expect(signals[1]?.aborted).toBe(false);
    view.unmount();
    expect(signals[1]?.aborted).toBe(true);
  });

  it("keeps Cancel active for a replacement run when an earlier cancelled capture settles late", async () => {
    const resolvers: Array<() => void> = [];
    const signals: AbortSignal[] = [];
    const deferredRunner = vi.fn(
      (opts: { signal?: AbortSignal }) =>
        new Promise<AudioLoopbackComponent>((resolve, reject) => {
          if (opts.signal) signals.push(opts.signal);
          resolvers.push(signals.length === 1
            ? () => resolve(makeLoopback())
            : () => reject(new Error("Acoustic loopback check was cancelled")));
        }),
    );

    render(
      <LoopbackTest
        messages={en}
        current={null}
        busy={false}
        supported={true}
        sinkBindingSupported={true}
        enumerateSinks={async () => [
          { deviceId: "usb-dac-wired-1", label: "Wired Studio Headphones", concrete: true },
        ]}
        resolvePlanDurationS={async () => 3.0}
        runLoopback={deferredRunner}
        onDone={vi.fn()}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });

    const startBtn = screen.getByRole("button", { name: en.loopbackStartForDuration(3.0) }) as HTMLButtonElement;
    // Start run #1 (stays pending), cancel it, then immediately start replacement run #2
    await act(async () => {
      fireEvent.click(startBtn);
    });
    const cancelBtn1 = screen.getByRole("button", { name: en.loopbackCancel });
    await act(async () => {
      fireEvent.click(cancelBtn1);
    });
    expect(signals[0]?.aborted).toBe(true);
    expect(startBtn.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(startBtn);
    });
    expect(signals[1]?.aborted).toBe(false);
    expect(screen.getByRole("button", { name: en.loopbackCancel })).toBeTruthy();

    // Now settle stale cancelled run #1 -> MUST NOT hide Cancel or re-enable Start for run #2!
    await act(async () => {
      resolvers[0]();
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: en.loopbackCancel })).toBeTruthy();
    expect(startBtn.disabled).toBe(true);

    // Canceling run #2 cleanly terminates run #2
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.loopbackCancel }));
      resolvers[1]();
      await Promise.resolve();
    });
    expect(signals[1]?.aborted).toBe(true);
    expect(screen.queryByRole("button", { name: en.loopbackCancel })).toBeNull();
  });

  it("uses the shipped probe plan and updates physical sink selection only while mounted", async () => {
    const mediaDevices = new EventTarget();
    const navigatorWithDevices = Object.create(navigator) as Navigator;
    Object.defineProperty(navigatorWithDevices, "mediaDevices", { value: mediaDevices });
    vi.stubGlobal("navigator", navigatorWithDevices);
    vi.stubGlobal("crypto", webcrypto);
    vi.stubGlobal("fetch", vi.fn(async (path: string) => {
      const bytes = new Uint8Array(readFileSync(`public${path}`));
      return new Response(bytes);
    }));
    const probe = await buildLoopbackProbeStimulus({ sampleRateHz: 48_000 });
    const builtIn = { deviceId: "built-in", label: "Built-in output", concrete: true };
    const preferred = { deviceId: "usb", label: "USB output", concrete: true };
    let late: (devices: typeof preferred[]) => void = () => {};
    let lateFailure: (reason: Error) => void = () => {};
    const enumerate = vi.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([builtIn, preferred])
      .mockResolvedValueOnce([builtIn, preferred])
      .mockRejectedValueOnce(new Error("device permission withdrawn"))
      .mockImplementationOnce(() => new Promise((resolve) => { late = resolve; }))
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { lateFailure = reject; }));
    const view = render(<LoopbackTest
      messages={en}
      current={makeLoopback({ output_sink_id: preferred.deviceId })}
      busy={false}
      supported
      sinkBindingSupported
      enumerateSinks={enumerate}
      onDone={vi.fn()}
    />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("button", { name: en.loopbackStartForDuration(probe.durationS) })).toBeTruthy();
    await act(async () => { mediaDevices.dispatchEvent(new Event("devicechange")); });
    expect((screen.getByLabelText(en.loopbackSinkSelectLabel) as HTMLSelectElement).value).toBe("usb");
    await act(async () => { mediaDevices.dispatchEvent(new Event("devicechange")); });
    expect((screen.getByLabelText(en.loopbackSinkSelectLabel) as HTMLSelectElement).value).toBe("usb");
    await act(async () => { mediaDevices.dispatchEvent(new Event("devicechange")); });
    expect(screen.getByText(en.loopbackUnpinnedSinkWarning)).toBeTruthy();
    mediaDevices.dispatchEvent(new Event("devicechange"));
    mediaDevices.dispatchEvent(new Event("devicechange"));
    view.unmount();
    await act(async () => {
      late([preferred]);
      lateFailure(new Error("disposed enumeration"));
    });
    mediaDevices.dispatchEvent(new Event("devicechange"));
    expect(enumerate).toHaveBeenCalledTimes(6);
  });
});
