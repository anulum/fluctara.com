// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for one protocol's render panel
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const info = vi.hoisted(() => ({ fetchProtocolInfo: vi.fn() }));
const generation = vi.hoisted(() => ({ generate: vi.fn(), cancel: vi.fn(), owners: [] as (string | undefined)[] }));
const mixer = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
const passport = vi.hoisted(() => ({ read: vi.fn() }));
const privacy = vi.hoisted(() => ({ privacyConsents: vi.fn() }));

vi.mock("@/lib/protocol-audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/protocol-audio")>()),
  fetchProtocolInfo: info.fetchProtocolInfo,
}));
vi.mock("@/lib/audio-generation", () => ({
  AudioGeneration: class {
    constructor(owner?: string) {
      generation.owners.push(owner);
    }
    generate = generation.generate;
    cancel = generation.cancel;
  },
}));
vi.mock("@/lib/mixer", () => ({ downloadBlob: mixer.downloadBlob }));
vi.mock("@/lib/calibration-passport-api", () => ({ calibrationPassportApi: passport }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: { ...actual.api, privacyConsents: privacy.privacyConsents } };
});
vi.mock("@/components/AudioPlayer", () => ({
  AudioPlayer: ({ src, earCompensation, levelCeiling, mediaTitle }: { src: string; earCompensation?: unknown; levelCeiling?: number; mediaTitle?: string }) => (
    <div
      data-testid="rendered-audio"
      data-compensation={JSON.stringify(earCompensation ?? null)}
      data-level-ceiling={levelCeiling}
      data-media-title={mediaTitle}
    >
      {src}
    </div>
  ),
}));

import { renderedAudio } from "@/lib/audio-resources";
import { announceWithdrawal } from "@/lib/privacy-choice";
import { parsePassport } from "@/lib/calibration-passport-contracts";
import { fullPassport } from "@/components/calibration/calibration-fixtures";
import { ProtocolAudioPanel } from "./ProtocolAudioPanel";

const number = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const renderButton = () => screen.getByRole("button", { name: /^Render \d+ min WAV$/ });
const wav = (text: string, headers: Record<string, string> = {}) => renderedAudio(new Blob([text], { type: "audio/wav" }), new Headers(headers));

let urls = 0;
beforeEach(() => {
  info.fetchProtocolInfo.mockReset().mockResolvedValue({ references: [], contraindications: [] });
  generation.generate.mockReset();
  generation.cancel.mockReset();
  generation.owners = [];
  mixer.downloadBlob.mockReset();
  passport.read.mockReset().mockResolvedValue(null);
  privacy.privacyConsents.mockReset().mockResolvedValue([]);
  urls = 0;
  URL.createObjectURL = vi.fn(() => `blob:protocol-${++urls}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => cleanup());

describe("ProtocolAudioPanel calibration passport", () => {
  it("offers the matched tinnitus pitch and applies it only when asked", async () => {
    passport.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    render(<ProtocolAudioPanel kind="tinnitus" owner="owner-1" />);
    expect(await screen.findByText(/Your calibration passport: 6000 Hz \(your match, 2026-11-19\)/)).toBeInTheDocument();
    expect(number(/Tinnitus frequency/).value).toBe("4000");
    fireEvent.click(screen.getByRole("button", { name: "Use this value" }));
    expect(number(/Tinnitus frequency/).value).toBe("6000");
    expect(screen.getByRole("button", { name: "Use this value" })).toBeDisabled();
    expect(passport.read.mock.calls[0][0]).toBeInstanceOf(AbortSignal);
  });

  it("offers nothing without a usable passport value or when the passport cannot be read", async () => {
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    await act(async () => {});
    expect(screen.queryByRole("button", { name: "Use this value" })).toBeNull();
    cleanup();
    passport.read.mockRejectedValueOnce(new Error("offline"));
    render(<ProtocolAudioPanel kind="hrv" owner="owner-1" />);
    await act(async () => {});
    expect(screen.queryByText(/Your calibration passport/)).toBeNull();
  });
});

/** A full passport whose hearing differs between the ears and whose headphone check found a mono downmix. */
function asymmetricPassport(mono: boolean) {
  const base = fullPassport();
  const components = base.components as Record<string, Record<string, unknown>>;
  return parsePassport({
    ...base,
    components: {
      ...components,
      hearing: { ...components.hearing, thresholds: [
        { ear: "left", frequency_hz: 2000, threshold_dbfs: -60 },
        { ear: "right", frequency_hz: 2000, threshold_dbfs: -70 },
      ] },
      headphones: { ...components.headphones, phase_check_passed: !mono, mono_downmix_detected: mono },
    },
  });
}

const GRANTED = [{ purpose_id: "PUR-PERSONALISE", granted: true, state: "granted" }];

// C3 covers real cross-tab edits. Existing generation and passport fixtures here
// let a result arrive after cancellation and expose the exact player boundary.
describe("ProtocolAudioPanel withdrawal", () => {
  it("retires the personal result even if the listener has since edited the draft", async () => {
    passport.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    generation.generate.mockResolvedValueOnce(wav("personal"));
    render(<ProtocolAudioPanel kind="tinnitus" owner="owner-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Use this value" }));
    await act(async () => fireEvent.click(renderButton()));
    fireEvent.change(number(/Tinnitus frequency/), { target: { value: "4500" } });
    announceWithdrawal("PUR-PERSONALISE");
    await waitFor(() => expect(screen.queryByTestId("rendered-audio")).toBeNull());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:protocol-1");
    expect(number(/Tinnitus frequency/).value).toBe("4500");
  });

  it("ignores late personal audio and restores the previous manual setting", async () => {
    passport.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    const pending = Promise.withResolvers<ReturnType<typeof wav>>();
    generation.generate.mockReturnValueOnce(pending.promise);
    render(<ProtocolAudioPanel kind="tinnitus" owner="owner-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Use this value" }));
    fireEvent.click(renderButton());
    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(generation.generate.mock.calls[0][2].aborted).toBe(true));
    await act(async () => pending.resolve(wav("obsolete")));
    expect(number(/Tinnitus frequency/).value).toBe("4000");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(renderButton()).toBeEnabled();
  });

  it("discards a late passport without querying its hearing consent or interrupting manual audio", async () => {
    const delayed = Promise.withResolvers<ReturnType<typeof parsePassport>>();
    passport.read.mockReturnValueOnce(delayed.promise).mockRejectedValueOnce(new Error("offline"));
    generation.generate.mockResolvedValueOnce(wav("manual"));
    render(<ProtocolAudioPanel kind="tinnitus" owner="owner-1" />);
    await act(async () => fireEvent.click(renderButton()));
    const prior = screen.getByTestId("rendered-audio");
    announceWithdrawal("PUR-PERSONALISE");
    await waitFor(() => expect(passport.read).toHaveBeenCalledTimes(2));
    await act(async () => delayed.resolve(parsePassport(fullPassport())));
    expect(privacy.privacyConsents).not.toHaveBeenCalled();
    expect(screen.queryByText(/Your calibration passport/)).toBeNull();
    expect(screen.getByTestId("rendered-audio")).toBe(prior);
  });
});

describe("ProtocolAudioPanel hearing balance and headphone check", () => {
  it("offers ear balancing with the personalisation choice and passes it to playback only when ticked", async () => {
    passport.read.mockResolvedValueOnce(asymmetricPassport(false));
    privacy.privacyConsents.mockResolvedValueOnce(GRANTED);
    generation.generate.mockResolvedValue(wav("wav"));
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    expect(await screen.findByText(/Cuts only, never boosts: right −10 dB at 2000 Hz/)).toBeInTheDocument();
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.getByTestId("rendered-audio").dataset.compensation).toBe("null");
    fireEvent.click(screen.getByRole("checkbox", { name: /Balance my ears/ }));
    expect(JSON.parse(screen.getByTestId("rendered-audio").dataset.compensation as string)).toEqual({
      left: [], right: [{ frequencyHz: 2000, gainDb: -10 }],
    });
    expect(screen.queryByRole("alert")).toBeNull();
    // The native Vagal playback test checks the level cap. Here the existing
    // fixture makes the same ear correction available again after a refresh.
    const prior = screen.getByTestId("rendered-audio");
    passport.read.mockResolvedValueOnce(asymmetricPassport(false));
    privacy.privacyConsents.mockResolvedValueOnce(GRANTED);
    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(prior).not.toBeInTheDocument());
    expect(await screen.findByRole("checkbox", { name: /Balance my ears/ })).not.toBeChecked();
    expect(screen.getByTestId("rendered-audio").dataset.compensation).toBe("null");
  });

  it("says when the choice is missing, warns about a mono downmix, and offers no balancing for balanced ears", async () => {
    passport.read.mockResolvedValueOnce(asymmetricPassport(true));
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    expect(await screen.findByText(/that needs the personalisation choice/)).toBeInTheDocument();
    expect(screen.getByRole("alert").textContent).toContain("mono downmix");
    expect(screen.queryByRole("checkbox", { name: /Balance my ears/ })).toBeNull();
    cleanup();
    // Any hearing check reads the choice (a level target needs it too); balanced ears offer no balancing.
    passport.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    render(<ProtocolAudioPanel kind="hrv" owner="owner-1" />);
    await screen.findByText(/Your calibration passport/);
    await act(async () => {});
    expect(privacy.privacyConsents).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/could balance your ears/)).toBeNull();
  });
});

describe("ProtocolAudioPanel level above the hearing threshold", () => {
  const TONAL = { "X-Fluctara-Carrier-Hz": "250", "X-Fluctara-Carrier-Level-dBFS": "-2.00" };

  it("caps playback at the chosen level above the poorer ear once the device is confirmed", async () => {
    passport.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    privacy.privacyConsents.mockResolvedValueOnce(GRANTED);
    generation.generate.mockResolvedValueOnce(wav("wav", TONAL)).mockResolvedValueOnce(wav("again", TONAL));
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    await act(async () => {});
    await act(async () => fireEvent.click(renderButton()));
    const player = () => screen.getByTestId("rendered-audio");
    expect(player().dataset.levelCeiling).toBe("1");
    const thirty = screen.getByRole("radio", { name: "30 dB" });
    expect(thirty).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /I am listening on studio headphones/ }));
    fireEvent.click(thirty);
    // The right ear's −60 dBFS + 30 dB = −30 dBFS against a render at −2 dBFS: 28 dB of cut.
    expect(Number(player().dataset.levelCeiling)).toBeCloseTo(10 ** (-28 / 20), 12);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Plays 30 dB above your threshold (−60.0 dBFS at 250 Hz, render −2.0 dBFS). The volume slider can only lower it.",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Off" }));
    expect(player().dataset.levelCeiling).toBe("1");
    fireEvent.click(screen.getByRole("radio", { name: "40 dB" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /I am listening on/ }));
    expect(player().dataset.levelCeiling).toBe("1");
    expect(screen.queryByRole("status")).toBeNull();

    // A new render starts uncapped with the choice cleared.
    fireEvent.click(screen.getByRole("checkbox", { name: /I am listening on/ }));
    await act(async () => fireEvent.click(renderButton()));
    expect(player().dataset.levelCeiling).toBe("1");
    expect(screen.getByRole("checkbox", { name: /I am listening on/ })).not.toBeChecked();
  });

  it("plays a render quieter than the target unchanged and says so", async () => {
    passport.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    privacy.privacyConsents.mockResolvedValueOnce(GRANTED);
    generation.generate.mockResolvedValueOnce(wav("wav", { ...TONAL, "X-Fluctara-Carrier-Level-dBFS": "-50.00" }));
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    await act(async () => {});
    await act(async () => fireEvent.click(renderButton()));
    fireEvent.click(screen.getByRole("checkbox", { name: /I am listening on/ }));
    fireEvent.click(screen.getByRole("radio", { name: "20 dB" }));
    expect(screen.getByTestId("rendered-audio").dataset.levelCeiling).toBe("1");
    expect(screen.getByRole("status")).toHaveTextContent("This render is quieter than 20 dB above your threshold; it plays unchanged.");
  });

  it("asks for the personalisation choice and offers nothing for a render without a level", async () => {
    passport.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    generation.generate.mockResolvedValueOnce(wav("wav", TONAL));
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    await act(async () => {});
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.getByText(/could set this render a chosen level above your threshold/)).toBeInTheDocument();
    cleanup();

    passport.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    privacy.privacyConsents.mockResolvedValueOnce(GRANTED);
    generation.generate
      .mockResolvedValueOnce(wav("silent", { ...TONAL, "X-Fluctara-Carrier-Level-dBFS": "silent" }))
      .mockResolvedValueOnce(wav("noise"));
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    await act(async () => {});
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.queryByText(/Play above my hearing threshold/)).toBeNull();
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.queryByText(/Play above my hearing threshold/)).toBeNull();
  });

  it("offers neither the level nor the note while the personalisation answer is outstanding", async () => {
    passport.read.mockResolvedValueOnce(parsePassport(fullPassport()));
    privacy.privacyConsents.mockReturnValueOnce(new Promise(() => undefined));
    generation.generate.mockResolvedValueOnce(wav("wav", TONAL));
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    await act(async () => {});
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.getByTestId("rendered-audio")).toBeInTheDocument();
    expect(screen.queryByText(/Play above my hearing threshold/)).toBeNull();
    expect(screen.queryByText(/could set this render/)).toBeNull();
  });

  it("offers nothing without a hearing check covering both ears", async () => {
    const base = fullPassport();
    const components = base.components as Record<string, Record<string, unknown>>;
    passport.read.mockResolvedValueOnce(parsePassport({
      ...base,
      components: { ...components, hearing: { ...components.hearing, thresholds: [{ ear: "left", frequency_hz: 1000, threshold_dbfs: -60 }] } },
    }));
    privacy.privacyConsents.mockResolvedValueOnce(GRANTED);
    generation.generate.mockResolvedValueOnce(wav("wav", TONAL));
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    await act(async () => {});
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.queryByText(/Play above my hearing threshold/)).toBeNull();
    cleanup();

    passport.read.mockResolvedValueOnce(parsePassport({ ...base, components: { ...components, hearing: null } }));
    generation.generate.mockResolvedValueOnce(wav("wav", TONAL));
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    await act(async () => {});
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.queryByText(/Play above my hearing threshold/)).toBeNull();
    expect(privacy.privacyConsents).toHaveBeenCalledTimes(1);
  });
});

describe("ProtocolAudioPanel hearing balance after unmount", () => {
  it("ignores a personalisation answer that arrives after the panel closed", async () => {
    let answer!: (value: unknown[]) => void;
    passport.read.mockResolvedValueOnce(asymmetricPassport(false));
    privacy.privacyConsents.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const { unmount } = render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    await act(async () => {});
    expect(privacy.privacyConsents).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => { answer(GRANTED); });
    expect(screen.queryByRole("checkbox", { name: /Balance my ears/ })).toBeNull();
  });
});

describe("ProtocolAudioPanel details", () => {
  it("shows the server's name, suggested length, contraindications and references", async () => {
    info.fetchProtocolInfo.mockResolvedValueOnce({
      name: "40Hz Gamma Stimulation",
      durationMinutes: 60,
      references: ["Iaccarino et al., Nature 2016", "Martorell et al., Cell 2019"],
      contraindications: ["Photosensitive epilepsy", "Severe hearing impairment"],
    });
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    expect(await screen.findByText("40Hz Gamma Stimulation · suggested 60 min")).toBeInTheDocument();
    expect(screen.getByText("Do not use if you have")).toBeInTheDocument();
    expect(screen.getByText("Severe hearing impairment").closest('[lang="en"][translate="no"]')).toBeInTheDocument();
    expect(screen.getByText("Severe hearing impairment")).toBeInTheDocument();
    expect(screen.getByText("Cited: Iaccarino et al., Nature 2016; Martorell et al., Cell 2019")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "40 Hz gamma" })).toBeInTheDocument();
    expect(info.fetchProtocolInfo).toHaveBeenCalledWith("gamma");
    expect(generation.owners).toEqual(["owner-1"]);
  });

  it("shows only what the server provides and says when details are unavailable", async () => {
    info.fetchProtocolInfo.mockResolvedValueOnce({ name: "HRV Coherence Training", references: [], contraindications: [] });
    const { unmount } = render(<ProtocolAudioPanel kind="hrv" owner="owner-1" />);
    expect(await screen.findByText("HRV Coherence Training")).toBeInTheDocument();
    expect(screen.queryByText("Do not use if you have")).toBeNull();
    expect(screen.queryByText(/^Cited:/)).toBeNull();
    unmount();
    info.fetchProtocolInfo.mockRejectedValueOnce(new Error("down"));
    render(<ProtocolAudioPanel kind="tinnitus" owner="owner-1" />);
    expect(await screen.findByText("Protocol details are unavailable right now.")).toBeInTheDocument();
  });

  it("ignores details that arrive after the panel is gone", async () => {
    let answer!: (value: unknown) => void;
    let refuse!: (reason: unknown) => void;
    info.fetchProtocolInfo
      .mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }))
      .mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject; }));
    const error = vi.spyOn(console, "error");
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />).unmount();
    render(<ProtocolAudioPanel kind="hrv" owner="owner-1" />).unmount();
    await act(async () => {
      answer({ name: "late", references: [], contraindications: [] });
      refuse(new Error("late"));
    });
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("ProtocolAudioPanel form", () => {
  it("edits gamma parameters and asks for headphones only with the binaural layer", async () => {
    generation.generate.mockResolvedValueOnce(wav("wav"));
    render(<ProtocolAudioPanel kind="gamma" owner="owner-1" />);
    expect(screen.getByText(/Headphones required/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Binaural layer/ }));
    expect(screen.queryByText(/Headphones required/)).toBeNull();
    fireEvent.change(number(/Carrier/), { target: { value: "300" } });
    fireEvent.change(number(/Modulation depth/), { target: { value: "0.5" } });
    fireEvent.change(number(/Duration/), { target: { value: "2" } });
    await act(async () => fireEvent.click(renderButton()));
    expect(generation.generate).toHaveBeenCalledWith(
      "/api/v1/protocols/gamma/generate",
      { duration_s: 120, carrier_frequency: 300, modulation_depth: 0.5, include_binaural: false },
      expect.any(AbortSignal),
      expect.any(Function),
    );
  });

  it("keeps the duration between 1 and 60 whole minutes", async () => {
    render(<ProtocolAudioPanel kind="hrv" owner="owner-1" />);
    for (const [typed, kept] of [["0", "1"], ["75", "60"], ["x", "1"], ["7.6", "8"]]) {
      fireEvent.change(number(/Duration/), { target: { value: typed } });
      expect(number(/Duration/).value).toBe(kept);
    }
    // Let the protocol details and the passport read settle inside act.
    await act(async () => {});
  });

  it("disables the notch width for sounds without a notch and refuses a notch reaching 0 Hz", async () => {
    render(<ProtocolAudioPanel kind="tinnitus" owner="owner-1" />);
    expect(number(/Notch width/)).toBeEnabled();
    fireEvent.click(screen.getByRole("radio", { name: /Masking/ }));
    expect(number(/Notch width/)).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: /Notched noise/ }));
    fireEvent.change(number(/Tinnitus frequency/), { target: { value: "250" } });
    fireEvent.change(number(/Notch width/), { target: { value: "600" } });
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.getByRole("alert")).toHaveTextContent("The notch must stay above 0 Hz");
    expect(generation.generate).not.toHaveBeenCalled();
    fireEvent.change(number(/Notch width/), { target: { value: "" } });
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.getByRole("alert")).toHaveTextContent("Notch width must be between 50 and 2000 Hz");
  });
});

describe("ProtocolAudioPanel rendering", () => {
  it("shows queue progress, then offers the file for playback and download", async () => {
    let finish!: (blob: Blob) => void;
    generation.generate.mockImplementationOnce((_path, _body, _signal, onProgress) => {
      onProgress({ operation: "b".repeat(32), state: "running", queuedAhead: null });
      return new Promise((resolve) => { finish = resolve; });
    });
    const { unmount } = render(<ProtocolAudioPanel kind="tinnitus" owner="owner-1" />);
    fireEvent.click(screen.getByRole("radio", { name: /Brown noise/ }));
    fireEvent.click(renderButton());
    expect(await screen.findByRole("status")).toHaveTextContent("Rendering on the server");
    expect(screen.getByRole("button", { name: "Rendering…" })).toBeDisabled();
    const blob = wav("wav");
    await act(async () => finish(blob));
    expect(screen.getByTestId("rendered-audio")).toHaveTextContent("blob:protocol-1");
    expect(screen.getByTestId("rendered-audio")).toHaveAttribute("data-media-title", "Tinnitus sound");
    expect(screen.getByText("protocol_tinnitus_neuromodulation_600s.wav")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download WAV" }));
    expect(mixer.downloadBlob).toHaveBeenCalledWith(blob, "protocol_tinnitus_neuromodulation_600s.wav");
    generation.generate.mockResolvedValueOnce(wav("again"));
    await act(async () => fireEvent.click(renderButton()));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:protocol-1");
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:protocol-2");
    expect(generation.cancel).toHaveBeenCalledOnce();
  });

  it("reports failures and stays quiet when the user stops waiting", async () => {
    generation.generate.mockRejectedValueOnce(new Error("Audio generation failed (503)")).mockRejectedValueOnce("odd");
    render(<ProtocolAudioPanel kind="hrv" owner="owner-1" />);
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.getByRole("alert")).toHaveTextContent("Audio generation failed (503)");
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.getByRole("alert")).toHaveTextContent("The render failed.");
    generation.generate.mockImplementationOnce((_path, _body, signal: AbortSignal) =>
      new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("stopped", "AbortError")))));
    await act(async () => fireEvent.click(renderButton()));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Stop waiting" })));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(renderButton()).toBeEnabled();
  });

  it("explains settings that cannot be rendered even when the check throws a non-Error", async () => {
    const protocol = await import("@/lib/protocol-audio");
    const spy = vi.spyOn(protocol, "protocolRenderRequest");
    render(<ProtocolAudioPanel kind="hrv" owner="owner-1" />);
    spy.mockImplementationOnce(() => { throw "bad"; });
    await act(async () => fireEvent.click(renderButton()));
    expect(screen.getByRole("alert")).toHaveTextContent("These settings cannot be rendered.");
  });
});
