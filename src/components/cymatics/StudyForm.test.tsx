// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Full study controls through actual cymatics rendering
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { cymaticsApi } from "@/lib/cymatics/client";
import { defaultControls, type ImageControls } from "@/lib/cymatics/contracts";
import type { Catalogue } from "@/lib/cymatics/catalogue";
import { cymaticsMessages } from "@/lib/cymatics/messages";
import { StudyForm } from "./StudyForm";

const m = cymaticsMessages("sk");
let choices: Catalogue;
beforeAll(async () => { await startRuntime(); choices = await cymaticsApi.catalogue(new AbortController().signal); }, 120_000);
afterAll(stopRuntime, 120_000); afterEach(cleanup);
function Editor() {
  const [value, setValue] = useState<ImageControls>({ ...defaultControls(), width: 32, height: 16 });
  const [result, setResult] = useState("");
  const [failed, setFailed] = useState(false);
  return <><StudyForm value={value} change={setValue} catalogue={choices} m={m} busy={false} cancel={() => {}} revision={0} render={() => {
    setResult(""); setFailed(false);
    void cymaticsApi.render(value, new AbortController().signal).then((result) => setResult(JSON.stringify(result.controls))).catch(() => setFailed(true));
  }} /><output aria-label="accepted">{result}</output>{failed && <p role="alert">Refused</p>}</>;
}
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
async function inspect() {
  fireEvent.click(screen.getByRole("button", { name: m.render }));
  const output = await screen.findByText(/fluctara\.cymatics-image\.v1/);
  return JSON.parse(output.textContent!) as ImageControls;
}

it("edits every actual generator field, preserves units, selects real palettes and admits PCM without tone ambiguity", async () => {
  render(<Editor />);
  change("m", "2"); change("n", "6"); change(m.frequency, "528"); change(m.resolution, "16"); change(m.palette, "golden"); change(m.width, "31"); change(m.height, "17");
  expect(await inspect()).toMatchObject({ width: 31, height: 17, colour_scheme: "golden", study: { kind: "chladni", m: 2, n: 6, frequency: 528, resolution: 16 } });
  change(m.kind, "faraday"); change(m.frequency, "396"); change(m.amplitude, "0.3"); change(m.viscosity, "0.7"); change(m.resolution, "8");
  expect((await inspect()).study).toMatchObject({ kind: "faraday", frequency: 396, amplitude: 0.3, viscosity: 0.7, resolution: 8 });
  change(m.kind, "lissajous"); change(m.freqX, "2.5"); change(m.freqY, "4.5"); change(m.phase, "1.2"); change(m.points, "128");
  expect((await inspect()).study).toMatchObject({ kind: "lissajous", freq_x: 2.5, freq_y: 4.5, phase: 1.2, n_points: 128 });
  expect(screen.getByLabelText(m.preset)).toBeDisabled();
  change(m.kind, "oscilloscope"); change(m.tones, "100, 200"); change(m.weights, "0.5, -0.5"); change(m.duration, "20"); change(m.rate, "2000");
  expect((await inspect()).study).toMatchObject({ kind: "oscilloscope", frequencies: [100, 200], amplitudes: [0.5, -0.5], duration_ms: 20, sample_rate: 2000 });
  change(m.weights, ""); expect((await inspect()).study).toMatchObject({ amplitudes: null });
  change(m.kind, "spectrum"); change(m.tones, "10, 20"); change(m.rate, "100");
  expect((await inspect()).study).toMatchObject({ kind: "spectrum", signal: null, frequencies: [10, 20], sample_rate: 100 });
  change(m.source, "pcm"); change(m.pcm, "0, 0.5, 0, -0.5");
  expect((await inspect()).study).toMatchObject({ signal: [0, 0.5, 0, -0.5], frequencies: null });
  change(m.source, "tones"); fireEvent.click(screen.getByRole("button", { name: m.render }));
  await screen.findByRole("alert");
  change(m.rate, "1000"); expect((await inspect()).study).toMatchObject({ signal: null, frequencies: [440] });
}, 20_000);

it("applies all retained frequency choices only to declared-frequency controls and preserves static SCPN phase", async () => {
  render(<Editor />);
  for (const kind of ["chladni", "faraday", "oscilloscope", "spectrum"]) {
    change(m.kind, kind); change(m.preset, "solfeggio_396");
    const admitted = await inspect();
    expect(admitted.colour_scheme).toBe("golden");
    expect(admitted.study).toMatchObject(kind === "chladni" || kind === "faraday" ? { frequency: 396 } : { frequencies: [396] });
  }
  change(m.kind, "scpn"); change(m.layer, "16"); change(m.phase, "123"); change(m.resolution, "16");
  expect((await inspect()).study).toEqual({ kind: "scpn", layer: 16, phase: 123, resolution: 16 });
  expect(screen.getByLabelText(m.preset)).toBeDisabled();
});
