// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Device atlas lifecycle with a real WebGL 2 context
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SensoryBodyMap } from "./SensoryBodyMap";

const props = {
  catalog: [],
  connections: {},
  deviceData: null,
  busSnapshot: null,
  audioPlaying: false,
  audioArmed: false,
};
function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}
afterEach(cleanup);

it("keeps one GPU context across live updates and disposes it on return to the atlas", async () => {
  const { rerender, container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const list = await screen.findByLabelText("Inspect sensory site");
  const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
  canvas.scrollIntoView();
  const gl = canvas.getContext("webgl2")!;
  await waitFor(() => expect(gl.getParameter(gl.CURRENT_PROGRAM)).toBeTruthy());
  expect(list.querySelectorAll("option")).toHaveLength(19);
  fireEvent.change(list, { target: { value: "chest-ecg" } });
  expect(list).toHaveValue("chest-ecg");
  const framing = screen.getByLabelText("Volume framing");
  fireEvent.change(framing, { target: { value: "chest" } });
  expect(framing).toHaveValue("chest");
  click(/SWS PLAS/);
  expect(framing).toHaveValue("full");
  expect(screen.getByRole("option", { name: "Chest detail" })).toBeDisabled();
  expect(list).toHaveValue("scalp-eeg");
  rerender(
    <SensoryBodyMap
      {...props}
      busSnapshot={{ sessions: [], projections: {}, busError: "Consent required" }}
    />,
  );
  expect(screen.getByRole("button", { name: "Act" })).toBeDisabled();
  expect(container.querySelector(".volume-scene canvas")).toBe(canvas);
  click("posterior");
  expect(list.querySelectorAll("option").length).toBeLessThan(19);
  click("2D atlas");
  expect(canvas.isConnected).toBe(false);
  expect(gl.getParameter(gl.CURRENT_PROGRAM)).toBeNull();
});

it("restores the atlas after actual GPU loss and survives a cancelled lazy mount", async () => {
  const { container, unmount } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  await screen.findByLabelText("Volume layers");
  const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
  canvas.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext();
  expect(await screen.findByText(/3D unavailable/)).toBeVisible();
  expect(screen.getByRole("group", { name: /Anatomical anterior/ })).toBeVisible();
  click("3D volume");
  unmount();
  expect(container.childElementCount).toBe(0);
});

it("distinguishes fresh device cadence from synthetic, invalid and stale frames", async () => {
  const { rerender, container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  await screen.findByLabelText("Volume layers");
  container.querySelector(".volume-scene")!.scrollIntoView();
  const fallback = /Illustrative pulse/;
  expect(await screen.findByText(fallback)).toBeVisible();
  const now = Date.now() / 1000;
  const connection = {
    device_type: "polar_h10",
    display_name: "Strap A",
    category: "hr",
    samples_received: 5,
    connected_at: now - 60,
    last_sample_time: now,
  };
  const frame = { device_id: "a", timestamp: now, hr_rr_ms: 820 };
  rerender(<SensoryBodyMap {...props} connections={{ a: connection }} deviceData={frame} />);
  expect(await screen.findByText(/Strap A · R–R 820 ms/)).toBeVisible();
  rerender(
    <SensoryBodyMap
      {...props}
      connections={{ a: connection }}
      deviceData={{ ...frame, timestamp: now - 6 }}
    />,
  );
  expect(await screen.findByText(fallback)).toBeVisible();
  const synthetic = { ...connection, device_type: "synthetic_hr" };
  rerender(
    <SensoryBodyMap
      {...props}
      connections={{ a: synthetic }}
      deviceData={{
        ...frame,
        timestamp: Date.now() / 1000,
        hr_rr_ms: null,
        rr_intervals_ms: [700, 750],
      }}
    />,
  );
  expect(await screen.findByText(/Simulated · R–R 750 ms/)).toBeVisible();
  rerender(
    <SensoryBodyMap
      {...props}
      connections={{ a: connection }}
      deviceData={{ ...frame, hr_rr_ms: Infinity }}
    />,
  );
  expect(await screen.findByText(fallback)).toBeVisible();
  for (const invalid of [
    { ...frame, device_id: "b" },
    { ...frame, timestamp: now - 61 },
    { ...frame, hr_rr_ms: 0 },
    { ...frame, hr_rr_ms: 1 },
    { ...frame, hr_rr_ms: 10000 },
  ]) {
    rerender(<SensoryBodyMap {...props} connections={{ a: connection }} deviceData={invalid} />);
    await new Promise(requestAnimationFrame);
    expect(screen.queryByText(/Pulse tempo/)).toBeNull();
  }
});
