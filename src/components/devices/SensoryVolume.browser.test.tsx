// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Device atlas lifecycle with a real WebGL 2 context
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";
import { API_BASE } from "@/lib/config";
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
/** Count the drawn pixels in the outer sixth on the left and on the right of a canvas. */
function sideInk(canvas: HTMLCanvasElement) {
  const width = Math.floor(canvas.width / 6);
  return [0, canvas.width - width].map(x => {
    const { data } = canvas.getContext("2d")!.getImageData(x, 0, width, canvas.height);
    return data.filter((value, index) => index % 4 === 3 && value > 0).length;
  });
}
/** Count the opaque pixels of a canvas that hold more red than blue. */
function warmInk(canvas: HTMLCanvasElement) {
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  return data.filter((value, index) => index % 4 === 0 && data[index + 3] === 255 && value > data[index + 2]).length;
}
let originalFetch: typeof fetch | undefined;
afterEach(() => {
  try {
    cleanup();
  } finally {
    if (originalFetch) globalThis.fetch = originalFetch;
    originalFetch = undefined;
  }
});

it("keeps one GPU context across live updates and disposes it on return to the atlas", async () => {
  const { rerender, container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const list = await screen.findByLabelText("Inspect sensory site");
  const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
  canvas.scrollIntoView();
  const gl = canvas.getContext("webgl2")!;
  await waitFor(() => expect(gl.getParameter(gl.CURRENT_PROGRAM)).toBeTruthy());
  expect(list.querySelectorAll("option")).toHaveLength(20);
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
  expect(list.querySelectorAll("option").length).toBeLessThan(20);
  click("2D atlas");
  expect(canvas.isConnected).toBe(false);
  expect(gl.getParameter(gl.CURRENT_PROGRAM)).toBeNull();
});

it("uploads the original skin, airway, circulation and neural channels", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  await screen.findByLabelText("Volume layers");
  const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
  const gl = canvas.getContext("webgl2")!;
  const volume = gl.getParameter(gl.TEXTURE_BINDING_3D);
  const target = gl.createFramebuffer();
  const prior = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
  const slice = 192 * 384 * 4;
  const pixels = new Uint8Array(slice * 72);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target);
  try {
    for (let z = 0; z < 72; z++) {
      gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, volume, 0, z);
      gl.readPixels(0, 0, 192, 384, gl.RGBA, gl.UNSIGNED_BYTE, pixels, z * slice);
    }
  } finally {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prior);
    gl.deleteFramebuffer(target);
  }
  expect(gl.getError()).toBe(gl.NO_ERROR);
  // Reference texture from the original three full-volume passes, in increasing Z order.
  const hash = await crypto.subtle.digest("SHA-256", pixels);
  expect(Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, "0")).join(""))
    .toBe("b92db05f656516cd85dbb106ad49f4b7fe96f18db5d5cfb5499a915f228292ee");
});

it("uses the chosen breathing source in the volume and keeps refusal across both views", async () => {
  const { container, rerender } = render(<SensoryBodyMap {...props} />);
  const pause = screen.queryByRole("button", { name: "Pause motion" });
  if (pause) fireEvent.click(pause);
  click(/Breath Pacer/);
  const input = screen.getByLabelText("Illustrative measurement input");
  fireEvent.change(input, { target: { value: "mouth-nose-breath" } });
  click("3D volume");
  const sites = await screen.findByLabelText("Inspect sensory site", {}, { timeout: 120_000 });
  expect(sites).toHaveValue("mouth-nose-breath");
  click("Expand 3D");
  const flow = screen.getByLabelText("Illustrative feedback path");
  const measure = flow.querySelector("button")!;
  expect(flow).toBeVisible();
  expect(measure).toHaveTextContent("Acoustic Breath Phase");
  expect(measure).not.toHaveTextContent("Respiration Belt");
  fireEvent.click(measure);
  expect(measure).toHaveAttribute("aria-pressed", "true");
  click("Close view");
  fireEvent.change(sites, { target: { value: "thorax-breath" } });
  expect(input).toHaveValue("thorax-breath");
  click("Expand 3D");
  expect(measure).toHaveTextContent("Respiration Belt");
  expect(measure).not.toHaveTextContent("Acoustic Breath Phase");
  rerender(
    <SensoryBodyMap
      {...props}
      busSnapshot={{ sessions: [], projections: {}, busError: "Consent required" }}
    />,
  );
  expect(flow).toBeVisible();
  expect(flow).toHaveTextContent("Output blocked");
  const controls = flow.querySelectorAll("button");
  expect(controls).toHaveLength(3);
  for (const control of controls) expect(control).toBeDisabled();
  expect(controls[1]).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(measure);
  expect(controls[1]).toHaveAttribute("aria-pressed", "true");
  click("Close view");
  click("2D atlas");
  expect(input).toBeDisabled();
  expect(screen.getByRole("button", { name: "Act" })).toBeDisabled();
  expect(container.querySelector("animateMotion")).toBeNull();
});

it("restores the atlas after actual GPU loss and survives a cancelled lazy mount", async () => {
  const { container, unmount } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  await screen.findByLabelText("Volume layers");
  const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
  click("Expand 3D");
  const dialog = screen.getByRole("dialog", { name: "Expanded anatomy" });
  expect(dialog.contains(document.activeElement)).toBe(true);
  canvas.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext();
  expect(await screen.findByText(/3D unavailable/)).toBeVisible();
  expect(screen.getByRole("group", { name: /Anatomical anterior/ })).toBeVisible();
  expect(dialog.isConnected).toBe(false);
  expect(screen.getByRole("button", { name: "3D volume" })).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await screen.findByLabelText("Volume layers");
  const other = screen.getByRole("button", { name: "posterior" });
  other.focus();
  const next = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
  next.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext();
  expect(await screen.findByText(/3D unavailable/)).toBeVisible();
  expect(other).toHaveFocus();
  click("3D volume");
  unmount();
  expect(container.childElementCount).toBe(0);
});

it("keeps the selected 3D marker in sync with signal expiry without replacing the canvas", async () => {
  const { rerender, container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const list = await screen.findByLabelText("Inspect sensory site");
  const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
  fireEvent.change(list, { target: { value: "chest-hr" } });
  const badge = screen.getByRole("status", { name: "Selected site signal" });
  expect(badge).toHaveTextContent("Idle");
  const show = (remaining_ms: number, simulated: boolean) => {
    const strap = {
      device_type: "polar_h10", display_name: "Strap", category: "hr",
      samples_received: 12, connected_at: 1, last_sample_time: 2,
      recent_signals: { rr: { channels: 1, remaining_ms, simulated } },
    };
    rerender(<SensoryBodyMap {...props} connections={{ strap }} />);
  };
  const overlay = container.querySelector<HTMLCanvasElement>(".volume-scene canvas[tabindex]")!;
  overlay.scrollIntoView();
  const signalInk = () => {
    const pixels = overlay.getContext("2d")!.getImageData(0, 0, overlay.width, overlay.height).data;
    const inks = new Set<string>();
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 220) continue;
      const rgb = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2];
      if (rgb === 0x34d399) inks.add("live");
      if (rgb === 0xfbbf24) inks.add("simulated");
    }
    return [...inks];
  };
  show(4500, false);
  expect(badge).toHaveTextContent("Live");
  expect(badge).toHaveAttribute("data-state", "live");
  await waitFor(() => expect(signalInk()).toEqual(["live"]));
  show(4500, true);
  expect(badge).toHaveTextContent("Simulated stream");
  await waitFor(() => expect(signalInk()).toEqual(["simulated"]));
  show(0, true);
  await waitFor(() => expect(signalInk()).toEqual([]));
  expect(badge).toHaveTextContent("Idle");
  rerender(<SensoryBodyMap {...props} busSnapshot={{ sessions: [], projections: {}, busError: "Consent required" }} />);
  expect(badge).toHaveTextContent("Refused / quality gated");
  expect(list).toHaveValue("chest-hr");
  expect(container.querySelector(".volume-scene canvas")).toBe(canvas);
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
  const rr = { channels: 1, remaining_ms: 4000, simulated: true };
  const replay = { ...connection, recent_signals: { rr } };
  const fresh = { ...frame, timestamp: Date.now() / 1000 };
  rerender(<SensoryBodyMap {...props} connections={{ a: replay }} deviceData={fresh} />);
  expect(await screen.findByText(/Simulated · R–R 820 ms/)).toBeVisible();
  const expired = { ...connection, recent_signals: {} };
  rerender(<SensoryBodyMap {...props} connections={{ a: expired }} deviceData={fresh} />);
  expect(await screen.findByText(fallback)).toBeVisible();
  const strap = { ...connection, device_type: "generic_ble_hr", display_name: "BLE strap" };
  const bpmOnly = { device_id: "a", timestamp: Date.now() / 1000, hr_bpm: 75 };
  rerender(<SensoryBodyMap {...props} connections={{ a: strap }} deviceData={bpmOnly} />);
  expect(await screen.findByText(fallback)).toBeVisible();
  const interval = { ...bpmOnly, hr_rr_ms: 802 };
  rerender(<SensoryBodyMap {...props} connections={{ a: strap }} deviceData={interval} />);
  expect(await screen.findByText(/BLE strap · R–R 802 ms/)).toBeVisible();
  const recorded = { ...fresh, hr_rr_ms: 815, frame: { source: { simulated: true } } };
  rerender(<SensoryBodyMap {...props} connections={{ a: connection }} deviceData={recorded} />);
  expect(await screen.findByText(/Simulated · R–R 815 ms/)).toBeVisible();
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

function serveReferenceFiles(only?: string, onRequest?: () => void) {
  originalFetch = globalThis.fetch;
  const network = originalFetch.bind(globalThis);
  globalThis.fetch = (input, init) => {
    const pack = typeof input === "string"
      ? input.match(/\/catalogue\/anatomy\/(female|male|thorax|head|body)\?/)
      : null;
    if (pack) onRequest?.();
    return network(pack ? "/tests/fixtures/sensory/" + (only ?? pack[1]) + ".bin" : input, init);
  };
}

it("uses both open references offline across links and controls, then releases them", async () => {
  const original = location.href;
  const store = await caches.open("fluctara-anatomy-v1");
  const base = API_BASE + "/api/v1/catalogue/anatomy/";
  const models = ["female", "male"];
  const previous = await Promise.all(models.map((name) => store.match(base + name)));
  const browser = cdp();
  const step = { timeout: 120_000 };
  await browser.send("Network.enable");
  try {
    await browser.send("Network.setBlockedURLs", { urls: ["*/api/v1/catalogue/anatomy/*"] });
    for (const name of models) {
      const response = await fetch("/tests/fixtures/sensory/" + name + ".bin");
      expect(response.ok).toBe(true);
      await store.put(base + name, response);
    }
    history.replaceState(history.state, "", "#structure/female/uterus");
    render(<SensoryBodyMap {...props} />);
    await screen.findByRole("button", { name: "Compare male" }, step);
    const ref = screen.getByLabelText("Reference anatomy");
    expect(ref).toHaveValue("female");
    // Each model can be read from disk only once. The open view can keep using it.
    expect(await store.delete(base + "female")).toBe(true);
    click("Compare male");
    await screen.findByRole("button", { name: "Compare female" }, step);
    expect(ref).toHaveValue("male");
    expect(await store.delete(base + "male")).toBe(true);
    location.hash = "structure/male/kidneys";
    await screen.findByRole("link", { name: "Kidneys · Human Holonomic Atlas" }, step);
    click("Compare female");
    await waitFor(() => expect(ref).toHaveValue("female"), step);

    click("2D atlas");
    expect(screen.queryByLabelText("Reference anatomy")).toBeNull();
    location.hash = "structure/female/uterus";
    await screen.findByText("Reference anatomy unavailable. The view is unchanged.", {}, step);
    expect(screen.getByRole("button", { name: "3D volume" })).toHaveAttribute("aria-pressed", "false");
  } finally {
    history.replaceState(history.state, "", original);
    await browser.send("Network.setBlockedURLs", { urls: [] });
    for (const [index, name] of models.entries()) {
      const saved = previous[index];
      if (saved) await store.put(base + name, saved);
      else await store.delete(base + name);
    }
  }
}, 600_000);

it("keeps the nerve outline independent of depth and identifies the source of each layer", async () => {
  const store = await caches.open("fluctara-anatomy-v1");
  const base = API_BASE + "/api/v1/catalogue/anatomy/";
  const models = ["thorax", "head", "nerves", "body"];
  const previous = await Promise.all(models.map((name) => store.match(base + name)));
  const step = { timeout: 120_000 };
  try {
    for (const name of models) {
      const response = await fetch("/tests/fixtures/sensory/" + name + ".bin");
      expect(response.ok).toBe(true);
      await store.put(base + name, response);
    }
    const { container } = render(<SensoryBodyMap {...props} />);
    click("3D volume");
    await screen.findByRole("button", { name: "Body atlas" }, step);
    click("Body atlas");
    const structures = await screen.findByLabelText("Body structures", {}, step);
    const scene = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
    scene.scrollIntoView();
    const gl = scene.getContext("webgl2")!;
    expect(screen.queryByRole("button", { name: "Body outline" })).toBeNull();
    for (const [value, count, source] of [
      ["peripheral", 8, "BodyParts3D"], ["arm", 6, "Z-Anatomy"],
      ["legs", 6, "symmetric reference"], ["limbs", 20, "BodyParts3D"],
    ] as const) {
      fireEvent.change(structures, { target: { value } });
      expect(container.querySelectorAll(".thorax-layers input:checked")).toHaveLength(count);
      expect(container.querySelector(".nerve-guide")).toHaveTextContent(source);
    }
    await waitFor(() => expect(gl.getParameter(gl.CURRENT_PROGRAM)).toBeTruthy(), step);
    const outline = screen.getByRole("button", { name: "Body outline" });
    expect(outline).toHaveAttribute("aria-pressed", "true");
    click("Inspect depth");
    expect(outline).toBeDisabled();
    expect(outline).toHaveAttribute("aria-pressed", "false");
    click("Inspect depth");
    expect(outline).toBeEnabled();
    expect(outline).toHaveAttribute("aria-pressed", "true");
    click("Body outline");
    expect(outline).toHaveAttribute("aria-pressed", "false");
    expect(container.querySelectorAll(".thorax-layers input:checked")).toHaveLength(20);
    fireEvent.click(container.querySelector(".thorax-layers summary")!);
    const right = screen.getByRole("checkbox", { name: "Right median" });
    expect(right).toHaveAccessibleDescription(/Symmetric reference · Z-Anatomy/);
    expect(right.closest("label")?.querySelector("circle")).toHaveAttribute("fill", "#ffaf52");
    expect(screen.getByRole("checkbox", { name: "Left brachial plexus" }))
      .toHaveAccessibleDescription(/BodyParts3D · FMA65364/);
    fireEvent.click(right);
    expect(structures).toHaveValue("custom");
    expect(outline).not.toBeVisible();
    expect(gl.getError()).toBe(gl.NO_ERROR);
    click("2D atlas");
    expect(container.querySelector(".nerve-guide")).toBeNull();
  } finally {
    for (const [index, name] of models.entries()) {
      const saved = previous[index];
      if (saved) await store.put(base + name, saved);
      else await store.delete(base + name);
    }
  }
}, 180_000);

/** Offer the small test packs as finished downloads during the steps, then put the former downloads back. */
async function withAnatomy(models: string[], steps: () => Promise<void>) {
  const store = await caches.open("fluctara-anatomy-v1");
  const address = (name: string) => API_BASE + "/api/v1/catalogue/anatomy/" + name;
  const previous = await Promise.all(models.map((name) => store.match(address(name))));
  try {
    for (const name of models) await store.put(address(name), await fetch("/tests/fixtures/sensory/" + name + ".bin"));
    await steps();
  } finally {
    for (const [index, name] of models.entries()) {
      const saved = previous[index];
      if (saved) await store.put(address(name), saved);
      else await store.delete(address(name));
    }
  }
}

it("draws one probed layer alone, without the rest of the body", async () => {
  await withAnatomy(["thorax", "head", "nerves", "body"], async () => {
    const { container } = render(<SensoryBodyMap {...props} />);
    click("3D volume");
    await screen.findByRole("button", { name: "Body atlas" });
    click("Body atlas");
    await screen.findByLabelText("Body structures");
    const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
    const gl = canvas.getContext("webgl2")!;
    canvas.scrollIntoView();
    click("Inspect depth");
    const isolate = screen.getByLabelText<HTMLSelectElement>("Isolate probed layer");
    await waitFor(() => expect(isolate.options.length).toBeGreaterThan(2));
    /** Count the drawn pixels of a frame that was painted just before. */
    const ink = async (key: string) => {
      fireEvent.change(isolate, { target: { value: key } });
      await new Promise(requestAnimationFrame);
      const pixels = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels.filter((alpha, index) => index % 4 === 3 && alpha > 0).length;
    };
    const inner = [...isolate.options].find((option) => option.value && !option.text.includes("Skin"))!;
    await waitFor(async () => expect(await ink("")).toBeGreaterThan(1000));
    const all = await ink("");
    const alone = await ink(inner.value);
    expect(alone).toBeGreaterThan(0);
    expect(alone).toBeLessThan(all / 2);
    expect(isolate).toHaveValue(inner.value);
  });
});

it("opens a local scan without a source key or a nerve outline", async () => {
  // The distributed skin again, as a person's own OBJ in metres.
  const pack = new Uint8Array(await (await fetch("/tests/fixtures/sensory/body.bin")).arrayBuffer());
  const end = pack.indexOf(10);
  const { layers } = JSON.parse(new TextDecoder().decode(pack.subarray(0, end)));
  const skin = layers.at(-1);
  expect(skin.title).toBe("Skin");
  const body = new Blob([pack.slice(end + 1)]).stream().pipeThrough(new DecompressionStream("gzip"));
  const data = new DataView(await new Response(body).arrayBuffer());
  const faces = data.byteLength - 2 * skin.indices;
  const rows: string[] = [];
  for (let i = faces - 6 * skin.vertices; i < faces; i += 6)
    rows.push("v " + [0, 2, 4].map((k) => data.getInt16(i + k, true) / (k === 2 ? -16000 : 16000)).join(" "));
  for (let i = faces; i < data.byteLength; i += 6)
    rows.push("f " + [0, 2, 4].map((k) => data.getUint16(i + k, true) - skin.vertices).join(" "));

  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const file = await screen.findByLabelText("Body scan OBJ");
  fireEvent.change(file, { target: { files: [new File([rows.join("\n")], "surface.obj")] } });
  await waitFor(() => expect(screen.getByLabelText("Reference anatomy")).toHaveValue("scan"));
  const own = container.querySelectorAll('.thorax-layers input[type="checkbox"]');
  expect(own).toHaveLength(1);
  expect(own[0]).not.toHaveAttribute("aria-description");
  expect(own[0].closest("label")!.querySelector("svg")).toBeNull();
  expect(container.querySelector(".nerve-guide")).toBeNull();
});

it("restores the chosen body outline from the snapshot of a view", async () => {
  await withAnatomy(["thorax", "head", "nerves", "body"], async () => {
    const atlas = await import("./sensory-thorax.js");
    const geometry = await atlas.unpackAtlas(true, "bp3d", new Map());
    const { container } = render(<div><canvas /><input type="range" /><select /></div>);
    const canvas = container.querySelector("canvas")!;
    const mount = (previous: ReturnType<ReturnType<typeof atlas.mountAtlas>["snapshot"]> | null) => atlas.mountAtlas(
      canvas, geometry, canvas, () => {}, true, container.querySelector("input"), "bp3d", () => {}, new Map(),
      previous, new Map(), container.querySelector("select"),
    );
    const first = mount(null);
    fireEvent.change(first.preset, { target: { value: "limbs" } });
    expect(first.snapshot().outline).toBe(true);
    click("Body outline");
    const snapshot = first.snapshot();
    expect(snapshot.outline).toBe(false);
    first.dispose();
    expect(screen.queryByRole("button", { name: "Body outline" })).toBeNull();
    const next = mount(snapshot);
    expect(next.snapshot().outline).toBe(false);
    next.dispose();
  });
});

it("keeps the full camera scale when trimming the reference anatomy", async () => {
  serveReferenceFiles();
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const ref = await screen.findByLabelText("Reference anatomy");
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  scene.style.cssText += ";width:760px;max-width:none;height:490px";
  scene.scrollIntoView();
  const body = scene.querySelector("canvas")!;
  const overlay = scene.querySelector<HTMLCanvasElement>("canvas[tabindex]")!;
  const gl = body.getContext("webgl2")!;
  fireEvent.change(ref, { target: { value: "male" } });
  await waitFor(() => expect(ref).toBeEnabled());
  for (const value of ["full", "left", "full"]) {
    fireEvent.change(screen.getByLabelText("Atlas region"), { target: { value } });
    await waitFor(() => {
      const [x, , width, height] = gl.getParameter(gl.VIEWPORT);
      const box = body.getBoundingClientRect();
      const labels = overlay.getBoundingClientRect();
      expect(height).toBeGreaterThan(490);
      expect(width / height).toBeCloseTo(760 / 490, 2);
      expect(body.width).toBe(width + 2 * x);
      expect(box.width).toBeCloseTo((labels.width * body.width) / width, 1);
      expect(box.left + box.right).toBeCloseTo(labels.left + labels.right, 1);
      if (value === "full") expect(body.width).toBeLessThan(width / 2);
      else expect(x).toBe(0);
    });
  }
});

it("keeps fresh cadence on reference changes and suspends it away from the heart", async () => {
  serveReferenceFiles();
  const { container, rerender } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const ref = await screen.findByLabelText("Reference anatomy");
  const scene = container.querySelector(".volume-scene")!;
  scene.scrollIntoView();
  const gl = scene.querySelector("canvas")!.getContext("webgl2")!;
  let femaleProgram: WebGLProgram | null = null;
  for (const id of ["female", "male"]) {
    fireEvent.change(ref, { target: { value: id } });
    await waitFor(() => expect(ref).toBeEnabled());
    expect(ref).toHaveValue(id);
    const region = screen.getByLabelText("Atlas region");
    if (id === "male") expect(region).toHaveValue("head");
    fireEvent.change(region, { target: { value: "chest" } });
    scene.scrollIntoView();
    const now = Date.now() / 1000;
    const connection = {
      device_type: "synthetic_hr",
      display_name: "Demo",
      category: "hr",
      samples_received: 5,
      connected_at: now - 30,
      last_sample_time: now,
    };
    rerender(
      <SensoryBodyMap
        {...props}
        connections={{ demo: connection }}
        deviceData={{ device_id: "demo", timestamp: now, hr_rr_ms: 810 }}
      />,
    );
    expect(await screen.findByText(/Simulated · R–R 810 ms/)).toBeVisible();
    if (id === "female") femaleProgram = gl.getParameter(gl.CURRENT_PROGRAM);
    fireEvent.change(region, { target: { value: "head" } });
    await waitFor(() => expect(screen.queryByText(/Pulse tempo|Illustrative pulse/)).toBeNull());
  }
  const maleProgram = gl.getParameter(gl.CURRENT_PROGRAM);
  expect(maleProgram).toBeTruthy();
  expect(femaleProgram).toBeTruthy();
  expect(maleProgram).not.toBe(femaleProgram);
  click("Compare female");
  await waitFor(() => expect(gl.getParameter(gl.CURRENT_PROGRAM)).toBe(femaleProgram));
  expect(ref).toHaveValue("female");
  click("Body atlas");
  await waitFor(() => expect(gl.isProgram(femaleProgram)).toBe(false));
  expect(gl.isProgram(maleProgram)).toBe(false);
});

it("centres a catalogue location once and leaves subsequent camera changes intact", async () => {
  const catalog = [{
    device_type: "muse_2", display_name: "Muse 2", category: "eeg", sample_rate: 256, eeg_channels: [],
  }];
  const inspection = {
    owner: "atlas", deviceType: "muse_2", siteId: "head-motion", returnToCard: vi.fn(),
  };
  const { rerender, container } = render(<SensoryBodyMap {...props} catalog={catalog} />);
  click("3D volume");
  const framing = await screen.findByLabelText("Volume framing");
  fireEvent.change(framing, { target: { value: "chest" } });
  rerender(<SensoryBodyMap {...props} catalog={catalog} inspection={inspection} />);
  expect(framing).toHaveValue("full");
  click("View 3D scene");
  expect(container.querySelector(".volume-scene canvas[tabindex]")).toHaveFocus();
  fireEvent.change(framing, { target: { value: "torso" } });
  rerender(<SensoryBodyMap {...props} catalog={catalog} inspection={inspection} audioArmed />);
  expect(framing).toHaveValue("torso");
  click("Head Motion IMU");
  expect(framing).toHaveValue("full");
});

it("keeps three mobile route names on the right through a resize", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click(/0.1 Hz RSA/);
  click("3D volume");
  await screen.findByLabelText("Cut depth from the front");
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  const canvas = scene.querySelector<HTMLCanvasElement>("canvas[tabindex]")!;
  scene.style.height = "500px";
  scene.scrollIntoView();
  for (const width of [288, 390, 560]) {
    scene.style.width = width + "px";
    await waitFor(() => {
      expect(canvas.width).toBe(Math.round(width * Math.min(devicePixelRatio, 2)));
      const x = Math.floor(canvas.width * 0.74);
      const w = canvas.width - x;
      const pixels = canvas.getContext("2d")!.getImageData(x, 0, w, canvas.height).data;
      let last = -100;
      let groups = 0;
      for (let y = 0; y < canvas.height; y++) {
        let ink = 0;
        for (let col = 0; col < w; col++) {
          const i = 4 * (y * w + col);
          if (pixels[i] > 215 && pixels[i + 1] > 230 &&
              pixels[i + 2] > 235 && pixels[i + 3] > 150) ink++;
        }
        if (ink < 4) continue;
        if (y - last > 18 * canvas.width / width) groups++;
        last = y;
      }
      expect(groups).toBe(3);
    });
  }
});

it("wraps cut route captions on a narrow canvas and restores one line on resize", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click(/0.1 Hz RSA/);
  click("3D volume");
  const cut = await screen.findByLabelText("Cut depth from the front");
  fireEvent.input(cut, { target: { value: "-18" } });
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  const overlay = scene.querySelector<HTMLCanvasElement>("canvas[tabindex]")!;
  scene.style.height = "500px";
  scene.scrollIntoView();
  for (const width of [288, 720, 288]) {
    scene.style.width = width + "px";
    await waitFor(() => {
      const scale = Math.min(devicePixelRatio, 2);
      expect(overlay.width).toBe(Math.round(width * scale));
      const ctx = overlay.getContext("2d")!;
      // The two output captions are orange. Sample above the endpoint discs.
      const ink = (top: number, bottom: number) => {
        const x = Math.round(overlay.width / 3);
        const pixels = ctx.getImageData(
          x, Math.round(top * scale), overlay.width - x, Math.round((bottom - top) * scale),
        ).data;
        return pixels.some((v, i) => i % 4 === 0 && v > 180);
      };
      if (width === 288) {
        expect(ink(5, 12)).toBe(true);
        expect(ink(23, 30)).toBe(true);
      } else {
        expect(ink(14, 21)).toBe(true);
        expect(ink(5, 11)).toBe(false);
        expect(ink(25, 30)).toBe(false);
      }
    });
  }
});

it("restores keyboard focus when reopening a linked structure", async () => {
  serveReferenceFiles();
  const original = location.href;
  try {
    history.replaceState(history.state, "", "#structure/female/uterus");
    const { container } = render(<SensoryBodyMap {...props} />);
    await waitFor(() => {
      expect(container.querySelector(".thorax-layers input:checked")?.parentElement)
        .toHaveTextContent("Uterus");
    });
    await userEvent.click(screen.getByRole("button", { name: "2D atlas" }));
    screen.getByRole("button", { name: "3D volume" }).focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByLabelText("Inspect sensory site");
    await waitFor(() => expect(container.querySelector(".volume-scene canvas[tabindex]")).toHaveFocus());
  } finally {
    history.replaceState(history.state, "", original);
  }
});

it("returns to the linked layer after a change of region or manual layering", async () => {
  serveReferenceFiles();
  const original = location.href;
  try {
    history.replaceState(history.state, "", "#structure/female/uterus");
    const { container } = render(<SensoryBodyMap {...props} />);
    const active = () => container.querySelectorAll(".thorax-layers input:checked");
    await waitFor(() => expect(active()).toHaveLength(1));
    const region = screen.getByLabelText("Atlas region");
    const choose = (value: string) => fireEvent.change(region, { target: { value } });
    choose("full");
    expect(active().length).toBeGreaterThan(1);
    choose("structure");
    expect(active()).toHaveLength(1);
    expect(active()[0].parentElement).toHaveTextContent("Uterus");
    fireEvent.click(container.querySelector(".thorax-layers summary")!);
    fireEvent.input(screen.getByLabelText("Atlas zoom"), { target: { value: "200" } });
    fireEvent.click(screen.getByLabelText("Brain regions"));
    expect(region).toHaveValue("layers");
    expect(screen.getByLabelText("Atlas zoom")).toHaveValue("100");
    expect(active()).toHaveLength(2);
    choose("structure");
    expect(active()).toHaveLength(1);
    expect(active()[0].parentElement).toHaveTextContent("Uterus");
  } finally {
    history.replaceState(history.state, "", original);
  }
});

it("leaves the view alone when the person acts before the structure has loaded", async () => {
  serveReferenceFiles();
  const original = location.href;
  const address = "#structure/female/uterus";
  try {
    history.replaceState(history.state, "", address);
    render(<SensoryBodyMap {...props} />);
    fireEvent.pointerDown(screen.getByRole("group", { name: /Anatomical anterior/ }));
    // A second download of the same structure ends after the one that the action stopped.
    const { loadStructure } = await import("./sensory-thorax.js");
    expect(await loadStructure(address, new AbortController().signal, new Map())).not.toBeNull();
    expect(screen.getByRole("button", { name: "3D volume" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByLabelText("Reference anatomy")).toBeNull();
    expect(screen.queryByText(/The view is unchanged/)).toBeNull();
  } finally {
    history.replaceState(history.state, "", original);
  }
});

it("stays silent about a wrong download that the person's action has made irrelevant", async () => {
  await caches.delete("fluctara-anatomy-v1");
  let requests = 0;
  serveReferenceFiles("male", () => {
    requests += 1;
    // The person acts while the download runs.
    fireEvent.pointerDown(screen.getByRole("group", { name: /Anatomical anterior/ }));
  });
  const original = location.href;
  const address = "#structure/female/uterus";
  try {
    history.replaceState(history.state, "", address);
    render(<SensoryBodyMap {...props} />);
    await waitFor(() => expect(requests).toBe(1));
    // Two more downloads, one after the other, are refused after the one of the page.
    const { loadStructure } = await import("./sensory-thorax.js");
    for (let turn = 0; turn < 2; turn++)
      await expect(loadStructure(address, new AbortController().signal, new Map())).rejects.toThrow();
    await new Promise(requestAnimationFrame);
    expect(screen.queryByText(/The view is unchanged/)).toBeNull();
    expect(screen.queryByLabelText("Reference anatomy")).toBeNull();
  } finally {
    history.replaceState(history.state, "", original);
  }
});

it("leaves focus and position alone when the reader moves on before the volume arrives", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  const start = screen.getByRole("button", { name: "3D volume" });
  start.focus();
  fireEvent.click(start);
  const other = screen.getByRole("button", { name: "posterior" });
  other.focus();
  expect(container.querySelector(".volume-scene")).toBeNull();
  await screen.findByLabelText("Volume layers");
  await new Promise(requestAnimationFrame);
  expect(other).toHaveFocus();
});

it("says that the anatomy is unavailable when the download is not the named body", async () => {
  await caches.delete("fluctara-anatomy-v1");
  serveReferenceFiles("male");
  const original = location.href;
  try {
    history.replaceState(history.state, "", "#structure/female/uterus");
    render(<SensoryBodyMap {...props} />);
    expect(
      await screen.findByText(
        "Reference anatomy unavailable. The view is unchanged.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("group", { name: /Anatomical anterior/ })).toBeVisible();
    expect(screen.queryByLabelText("Reference anatomy")).toBeNull();
  } finally {
    history.replaceState(history.state, "", original);
  }
});

it("follows the structure address without changing a device selection", async () => {
  serveReferenceFiles();
  const original = location.href;
  try {
    history.replaceState(history.state, "", "#structure/female/uterus");
    const { container } = render(<SensoryBodyMap {...props} />);
    const checked = () => container.querySelectorAll(".thorax-layers input[type=checkbox]:checked");
    await waitFor(() => expect(checked()).toHaveLength(1));
    expect(screen.getByLabelText("Atlas region")).toHaveValue("structure");
    expect(checked()[0].parentElement).toHaveTextContent("Uterus");
    location.hash = "structure/male/uterus";
    await screen.findByText(
      "The male reference has no structure “Uterus and cervix”. Shown: Uterus and cervix, female reference.",
    );
    expect(screen.getByLabelText("Reference anatomy")).toHaveValue("female");
    expect(checked()[0].parentElement).toHaveTextContent("Uterus");
    const sites = screen.getByLabelText("Inspect sensory site");
    fireEvent.change(sites, { target: { value: "chest-ecg" } });
    location.hash = "structure/male/kidneys";
    await waitFor(() => expect(screen.getByLabelText("Reference anatomy")).toHaveValue("male"));
    expect(checked()).toHaveLength(1);
    expect(checked()[0].parentElement).toHaveTextContent("Kidneys");
    expect(sites).toHaveValue("chest-ecg");
    expect(screen.getByRole("link", { name: "Kidneys · Human Holonomic Atlas" }))
      .toHaveAttribute("href", "/human-holonomic-atlas/body.html#structure/male/kidneys");
    const overlay = container.querySelector<HTMLCanvasElement>(".volume-scene canvas[tabindex]")!;
    overlay.scrollIntoView();
    const hasInk = () => {
      const { width, height } = overlay;
      const pixels = overlay.getContext("2d")!.getImageData(0, 0, width, height).data;
      return pixels.some((value, index) => index % 4 === 3 && value > 0);
    };
    await waitFor(() => expect(hasInk()).toBe(false));
    fireEvent.change(screen.getByLabelText("Atlas region"), { target: { value: "full" } });
    await waitFor(() => expect(hasInk()).toBe(true));
    expect(sites).toHaveValue("chest-ecg");
  } finally {
    history.replaceState(history.state, "", original);
  }
});

it("keeps wide feedback bends in controller port order for scalp and ear", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  await screen.findByLabelText("Inspect sensory site");
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  scene.style.cssText += ";width:760px;max-width:none;height:490px";
  const canvas = scene.querySelector<HTMLCanvasElement>("canvas[tabindex]")!;
  scene.scrollIntoView();
  click(/SWS PLAS/);
  await waitFor(() => {
    expect(canvas.clientWidth).toBe(760);
    // In the gap between the head and controller the cyan input
    // should stay above the dashed orange output, even at the bend.
    const scale = Math.min(devicePixelRatio, 2);
    expect(canvas.width).toBe(Math.round(760 * scale));
    expect(canvas.height).toBe(Math.round(490 * scale));
    const band = canvas.getContext("2d")!.getImageData(280 * scale, 60 * scale, 22 * scale, 180 * scale);
    let separated = 0;
    for (let x = 0; x < band.width; x++) {
      let input = -1;
      for (let y = 0; y < band.height; y++) {
        const i = (y * band.width + x) * 4;
        if (band.data[i + 3] < 100) continue;
        const contrast = band.data[i + 2] - band.data[i];
        if (contrast > 65) input = y;
        if (contrast < -65 && input >= 0 && y - input > 15 * scale) {
          separated++;
          break;
        }
      }
    }
    expect(separated).toBeGreaterThanOrEqual(3);
  });
});

/** Locate the pale names as painted, including a second line on narrow screens. */
function routeNamePixels(canvas: HTMLCanvasElement) {
  const scale = canvas.width / canvas.clientWidth;
  const left = Math.floor(canvas.width * 0.7);
  const slab = canvas.getContext("2d")!.getImageData(left, 0, canvas.width - left, canvas.height);
  const names: { x: number; y: number }[] = [];
  let last = -Infinity;
  const p = slab.data;
  for (let row = 0; row < slab.height; row++) {
    let ink = 0;
    for (let column = 0; column < slab.width; column++) {
      const i = 4 * (row * slab.width + column);
      if (p[i] < 215 || p[i + 1] < 230 || p[i + 2] < 235 || p[i + 3] < 150) continue;
      if (++ink < 4) continue;
      if (row - last > 18 * scale) names.push({ x: (left + column) / scale, y: row / scale });
      last = row;
      break;
    }
  }
  return names;
}

it.each([348, 720])("selects each printed 3D feedback name at %i px and keeps a refused output blocked", async (width) => {
  const { container } = render(
    <SensoryBodyMap {...props} busSnapshot={{ sessions: [], projections: {}, busError: "Consent required" }} />,
  );
  const pause = screen.queryByRole("button", { name: "Pause motion" });
  if (pause) fireEvent.click(pause);
  click(/0.1 Hz RSA/);
  click("3D volume");
  const sites = await screen.findByLabelText("Inspect sensory site", {}, { timeout: 120_000 });
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  scene.style.cssText += `;width:${width}px;height:490px;max-width:none;max-height:none`;
  const canvas = scene.querySelector<HTMLCanvasElement>("canvas[tabindex]")!;
  click("Back camera view");
  canvas.scrollIntoView({ block: "center", inline: "end" });
  const pose = await screen.findByText("Yaw 180° · Tilt 0°", {}, { timeout: 120_000 });
  const cut = screen.getByLabelText("Cut depth from the front");
  expect(sites).toHaveValue("chest-ecg");
  for (const [index, id] of ["ears-audio", "chest-ecg", "torso-tactile"].entries()) {
    const position = await waitFor(() => {
      expect(canvas.clientWidth).toBe(width);
      expect(canvas.width).toBe(Math.round(width * Math.min(devicePixelRatio, 2)));
      const labels = routeNamePixels(canvas);
      expect(labels).toHaveLength(3);
      return labels[index];
    }, { timeout: 120_000 });
    await userEvent.click(canvas, { position });
    expect(sites).toHaveValue(id);
    expect(cut).toHaveValue("24");
    expect(pose).toHaveTextContent("Yaw 180° · Tilt 0°");
    expect(screen.getByRole("button", { name: "Act" })).toBeDisabled();
  }
  // Moving every endpoint into the cut strip must retire all of the old targets.
  const oldName = routeNamePixels(canvas)[1];
  expect(oldName.y).toBeGreaterThan(60);
  fireEvent.input(cut, { target: { value: "-18" } });
  await waitFor(() => {
    expect(routeNamePixels(canvas).every(({ y }) => y < 50)).toBe(true);
  }, { timeout: 120_000 });
  await userEvent.click(canvas, { position: oldName });
  expect(sites).toHaveValue("torso-tactile");
  await userEvent.click(canvas, { position: { x: width / 6, y: 11 } });
  expect(sites).toHaveValue("ears-audio");
  await userEvent.click(canvas, { position: { x: width / 2, y: 39 } });
  expect(sites).toHaveValue("chest-ecg");
  expect(cut).toHaveValue("-18");
  expect(pose).toHaveTextContent("Yaw 180° · Tilt 0°");
  expect(screen.getByRole("button", { name: "Act" })).toBeDisabled();
});

it("keeps the clipped chest input between the two output ports when selection changes", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click(/0.1 Hz RSA/);
  click("3D volume");
  const cut = await screen.findByLabelText("Cut depth from the front");
  const sites = screen.getByLabelText("Inspect sensory site");
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  scene.style.width = "288px";
  scene.style.height = "500px";
  const canvas = scene.querySelector<HTMLCanvasElement>("canvas[tabindex]")!;
  fireEvent.input(cut, { target: { value: "-18" } });
  scene.scrollIntoView();
  for (const [column, id] of ["ears-audio", "chest-ecg", "torso-tactile"].entries()) {
    fireEvent.change(sites, { target: { value: id } });
    await waitFor(() => {
      expect(sites).toHaveValue(id);
      expect(canvas.clientWidth).toBe(288);
      const scale = canvas.width / canvas.clientWidth;
      const ctx = canvas.getContext("2d")!;
      const x = canvas.width * (column + 0.5) / 3;
      const ring = ctx.getImageData(x - 7 * scale, 32 * scale, 14 * scale, 14 * scale).data;
      expect(ring.some((r, i) =>
        i % 4 === 0 && r > 220 && ring[i + 1] > 220 && ring[i + 2] > 220 && ring[i + 3] > 160,
      )).toBe(true);
      const top = Math.round(canvas.clientHeight * 0.69) - 46;
      // Include both solid and dashed phases of the cyan input.
      const pixels = ctx.getImageData(
        52 * scale, top * scale, 10 * scale, 20 * scale,
      ).data;
      expect(pixels.some((r, i) =>
        i % 4 === 0 && pixels[i + 2] > 175 && pixels[i + 2] > r + 65 && pixels[i + 3] > 100,
      )).toBe(true);
    });
  }
});

it("moves the selection ring between clipped route markers without changing depth", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click(/0.1 Hz RSA/);
  click("3D volume");
  const cut = await screen.findByLabelText("Cut depth from the front");
  fireEvent.input(cut, { target: { value: "-18" } });
  const sites = screen.getByLabelText("Inspect sensory site");
  const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas[tabindex]")!;
  canvas.scrollIntoView();
  for (const id of ["torso-tactile", "ears-audio", "chest-ecg"]) {
    fireEvent.change(sites, { target: { value: id } });
    await waitFor(() => {
      expect(sites).toHaveValue(id);
      expect(cut).toHaveValue("-18");
      const scale = canvas.width / canvas.clientWidth;
      const ctx = canvas.getContext("2d")!;
      const order = ["ears-audio", "chest-ecg", "torso-tactile"];
      order.forEach((site, i) => {
        const x = canvas.width * (i + 0.5) / order.length;
        const pixels = ctx.getImageData(x - 7 * scale, 32 * scale, 14 * scale, 14 * scale).data;
        const ring = pixels.some((r, j) =>
          j % 4 === 0 && r > 220 && pixels[j + 1] > 220 && pixels[j + 2] > 220 && pixels[j + 3] > 160,
        );
        expect(ring).toBe(site === id);
      });
    });
  }
});

it("renders the pending cut before refining a delayed frame", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const cut = await screen.findByLabelText("Cut depth from the front");
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  const [body, overlay] = scene.querySelectorAll("canvas");
  scene.scrollIntoView();
  await waitFor(() => expect(body.height).toBeGreaterThan(300));
  const full = body.height;
  scene.style.display = "none";
  await waitFor(() => expect(overlay.width).toBe(0));
  fireEvent.input(cut, { target: { value: "23" } });
  // Keep the slider available but withhold the drawable area past the idle deadline.
  await new Promise(resolve => setTimeout(resolve, 240));
  const heights: number[] = [];
  const observer = new MutationObserver(() => heights.push(body.height));
  observer.observe(body, { attributes: true, attributeFilter: ["height"] });
  try {
    scene.style.removeProperty("display");
    scene.scrollIntoView();
    await waitFor(() => expect(heights).toHaveLength(2));
    expect(heights[0]).toBeGreaterThan(0);
    expect(heights[0]).toBeLessThan(full);
    expect(heights[1]).toBe(full);
    const gl = body.getContext("webgl2")!;
    const program = gl.getParameter(gl.CURRENT_PROGRAM);
    expect(gl.getUniform(program, gl.getUniformLocation(program, "sectionZ")!)).toBe(23);
  } finally {
    observer.disconnect();
  }
});

it("centres the volume in a wide scene without narrowing the sensor plane", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const framing = await screen.findByLabelText("Volume framing");
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  const [body, overlay] = scene.querySelectorAll("canvas");
  scene.style.width = "960px";
  scene.style.height = "480px";
  scene.scrollIntoView();
  await waitFor(() => {
    const view = body.getBoundingClientRect();
    const plane = overlay.getBoundingClientRect();
    expect(plane.width).toBe(960);
    expect(view.width).toBeGreaterThan(220);
    expect(view.width).toBeLessThan(260);
    expect(view.left + view.right).toBeCloseTo(plane.left + plane.right, 1);
    expect(body.height).toBeGreaterThan(480);
  });
  fireEvent.change(framing, { target: { value: "head" } });
  await waitFor(() => expect(body.getBoundingClientRect().width).toBe(960));
});

it("keeps the far chest behind skin during rotation and after settling", async () => {
  serveReferenceFiles();
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const ref = await screen.findByLabelText("Reference anatomy");
  fireEvent.change(ref, { target: { value: "male" } });
  await waitFor(() => expect(ref).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Inspect sensory site"), { target: { value: "chest-ecg" } });
  click("Turn 180°");
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  scene.scrollIntoView();
  const status = await screen.findByText(/Selected site behind skin/);
  const [body, overlay] = scene.querySelectorAll("canvas");
  const frames: { height: number; covered: boolean }[] = [];
  const observer = new MutationObserver(() => frames.push({
    height: body.height,
    covered: !status.hidden && Boolean(status.textContent?.includes("behind skin")),
  }));
  observer.observe(body, { attributes: true, attributeFilter: ["height"] });
  try {
    fireEvent.keyDown(overlay, { key: "ArrowRight" });
    await waitFor(() => expect(frames).toHaveLength(2));
    expect(frames[0].height).toBeLessThan(frames[1].height);
    expect(frames.map(frame => frame.covered)).toEqual([true, true]);
  } finally {
    observer.disconnect();
  }
});

it("draws settled nerves with more pixels than the full body", async () => {
  serveReferenceFiles();
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const ref = await screen.findByLabelText("Reference anatomy");
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  scene.style.width = "480px";
  scene.style.height = "480px";
  scene.scrollIntoView();
  fireEvent.change(ref, { target: { value: "male" } });
  await waitFor(() => expect(ref).toBeEnabled());
  const [body] = scene.querySelectorAll("canvas");
  const settled = (density: number) =>
    waitFor(() => expect(body.height).toBe(Math.round(480 * density)));
  await settled(Math.max(1.25, devicePixelRatio));
  fireEvent.change(screen.getByLabelText("Body structures"), { target: { value: "neural" } });
  await settled(2);
});

/** Mount the drawing module alone, as the public map does, with one selected site and no feedback route. */
async function mountSite(id: string) {
  const { mountVolume } = await import("./sensory-volume.js");
  const root = document.createElement("div");
  root.style.width = "960px";
  document.body.append(root);
  const viewer = mountVolume(root, () => undefined, () => undefined);
  const show = (
    { back = false, output = false, selected = id, state = undefined as string | undefined } = {},
  ) => viewer.update({
    sites: [{ id, label: "Sensor", output, route: false, refused: false, state, stateLabel: state }],
    selected, focusRequest: null, controller: null, onPhase: () => undefined, phase: 1, blocked: false,
    playing: false, reduced: true, back, scale: 1, bpm: 6, rr: null,
  });
  show();
  root.scrollIntoView();
  return {
    overlay: root.querySelectorAll("canvas")[1],
    show,
    remove() {
      viewer.dispose();
      root.remove();
    },
  };
}

it("names a site without a signal state on either side and hides the empty status", async () => {
  const { overlay, show, remove } = await mountSite("wrist-autonomic");
  try {
    show({ state: "live" });
    const status = screen.getByLabelText("Selected site signal");
    expect(status).toHaveTextContent("live");
    expect(status).toHaveAttribute("data-state", "live");
    show();
    expect(status).toBeEmptyDOMElement();
    expect(status).not.toBeVisible();
    expect(status).toHaveAttribute("data-state", "");
    await waitFor(() => expect(sideInk(overlay).filter(Boolean)).toHaveLength(1));
    const front = sideInk(overlay).map(Boolean);
    show({ back: true });
    await waitFor(() => expect(sideInk(overlay).map(Boolean)).toEqual(front.toReversed()));
    // An input is drawn in blue, an output in orange.
    expect(warmInk(overlay)).toBe(0);
    show({ back: true, output: true });
    await waitFor(() => expect(warmInk(overlay)).toBeGreaterThan(0));
  } finally {
    remove();
  }
});

it("names a selected site that lies behind the skin of the reference body", async () => {
  serveReferenceFiles();
  const { overlay, show, remove } = await mountSite("chest-ecg");
  try {
    const ref = screen.getByLabelText("Reference anatomy");
    fireEvent.change(ref, { target: { value: "male" } });
    await waitFor(() => expect(ref).toBeEnabled());
    show({ back: true });
    expect(await screen.findByText(/Selected site behind skin/)).toBeVisible();
    const ink = () => sideInk(overlay).reduce((sum, side) => sum + side);
    let named = 0;
    await waitFor(() => {
      named = ink();
      expect(named).toBeGreaterThan(0);
    });
    show({ back: true, selected: "" });
    await waitFor(() => expect(ink()).toBeLessThan(named));
  } finally {
    remove();
  }
});

it("frames both hands through rotation on the female and male references", async () => {
  serveReferenceFiles();
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const ref = await screen.findByLabelText("Reference anatomy");
  const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
  const gl = canvas.getContext("webgl2")!;
  for (const [variant, tips] of [
    ["female", [[41.406, 50.319, 4.675], [-42.838, 50.162, 4.538]]],
    ["male", [[44.819, 52.919, 4.281], [-44.731, 52.206, 3.769]]],
  ] as const) {
    fireEvent.change(ref, { target: { value: variant } });
    await waitFor(() => expect(ref).toBeEnabled());
    expect(ref).toHaveValue(variant);
    for (const [i, side] of ["left", "right"].entries()) {
      fireEvent.change(screen.getByLabelText("Atlas region"), { target: { value: side } });
      canvas.scrollIntoView();
      await waitFor(() => {
        const program = gl.getParameter(gl.CURRENT_PROGRAM);
        const uniform = (key: string) => gl.getUniform(program, gl.getUniformLocation(program, key)!);
        const centre = uniform("origin");
        const scale = uniform("scale");
        // The distal skin vertex must fit even when rotating onto the shorter axis.
        const radius = Math.hypot(...tips[i].map((v, j) => v - centre[j]));
        const extent = radius * Math.max(Math.abs(scale[0]), Math.abs(scale[1]));
        expect(extent).toBeGreaterThan(0.5);
        expect(extent).toBeLessThan(0.95);
      });
    }
  }
});

it("draws the skin solid on its own and lets the inner layers show through it", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const layer = await screen.findByLabelText("Volume layers");
  const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
  const gl = canvas.getContext("webgl2")!;
  canvas.scrollIntoView();
  /** Median alpha of a patch on the thigh, away from the lungs and the heart, in a frame painted just before. */
  const thigh = async () => {
    for (const depth of ["17", "18"]) {
      fireEvent.input(screen.getByLabelText("Cut depth from the front"), { target: { value: depth } });
      await new Promise(requestAnimationFrame);
    }
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const row = Math.round(canvas.height * 0.32) * canvas.width;
    const covered = [];
    for (let x = 0; x < canvas.width; x++) covered.push(pixels[(row + x) * 4 + 3]);
    const skin = covered.filter((alpha) => alpha > 60).sort((a, b) => a - b);
    expect(skin.length).toBeGreaterThan(8);
    return skin[Math.floor(skin.length / 2)] / 255;
  };
  fireEvent.change(layer, { target: { value: "skin" } });
  await waitFor(async () => expect(await thigh()).toBeGreaterThan(0.75));
  fireEvent.change(layer, { target: { value: "combined" } });
  await waitFor(async () => expect(await thigh()).toBeLessThan(0.65));
});

it("lights the wrist contour at the original translucent skin opacity", async () => {
  serveReferenceFiles();
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const ref = await screen.findByLabelText("Reference anatomy");
  fireEvent.change(ref, { target: { value: "female" } });
  await waitFor(() => expect(ref).toBeEnabled());
  expect(ref).toHaveValue("female");
  const canvas = container.querySelector<HTMLCanvasElement>(".volume-scene canvas")!;
  const gl = canvas.getContext("webgl2")!;
  canvas.scrollIntoView();
  await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  fireEvent.change(screen.getByLabelText("Atlas region"), { target: { value: "left" } });
  await new Promise(requestAnimationFrame);
  const pixels = new Uint8Array(canvas.width * canvas.height * 4);
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  let skin = 0;
  let lit = 0;
  let edges = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    // Half-covered edges have half the alpha of the original skin layer.
    if (Math.abs(pixels[i + 3] - 28) <= 1) edges++;
    if (Math.abs(pixels[i + 3] - 56) > 1) continue;
    skin++;
    if (pixels[i] >= 31 && pixels[i + 1] >= 46 && pixels[i + 2] >= 47) lit++;
  }
  expect(skin).toBeGreaterThan(1000);
  expect(lit).toBeGreaterThan(0.06 * skin);
  expect(edges).toBeGreaterThan(30);
});

it("keeps the depth crosshair on the screen when the first readout wraps", async () => {
  serveReferenceFiles();
  const { container } = render(<div style={{ width: 320, paddingBlock: 2000 }}><SensoryBodyMap {...props} /></div>);
  click("3D volume");
  const ref = await screen.findByLabelText("Reference anatomy");
  const load = async (value: string) => {
    fireEvent.change(ref, { target: { value } });
    await waitFor(() => expect(ref).toBeEnabled());
  };
  const centre = () => {
    const { top, height } = container.querySelector(".volume-scene")!.getBoundingClientRect();
    return top + height / 2;
  };
  await load("male");
  click("Inspect depth");
  const readout = await screen.findByText(/Near to far/);
  const lines = document.createRange();
  lines.selectNodeContents(readout);
  const text = lines.getBoundingClientRect().height;
  const open = centre();
  click("Inspect depth");
  const grown = open - centre();
  expect(grown).toBeGreaterThan(text);
  // A new reference starts with an empty readout. Leave room for the
  // controls that open with the click and for half of its text.
  await load("female");
  scrollBy(0, centre() + grown - text / 2 - innerHeight);
  click("Inspect depth");
  expect(centre()).toBeLessThan(innerHeight);
  await screen.findByText(/Near to far/);
  await waitFor(() => expect(Math.abs(centre() - innerHeight / 2)).toBeLessThan(2));
});

it("drags the depth crosshair without rotating the anatomy", async () => {
  serveReferenceFiles();
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const ref = await screen.findByLabelText("Reference anatomy");
  fireEvent.change(ref, { target: { value: "male" } });
  await waitFor(() => expect(ref).toBeEnabled());
  click("Inspect depth");
  const overlay = container.querySelector<HTMLCanvasElement>(".volume-scene canvas[tabindex]")!;
  overlay.scrollIntoView();
  await screen.findByText(/Near to far/);
  const { width, height } = overlay.getBoundingClientRect();
  overlay.addEventListener("pointerdown", ({ pointerId, clientX, clientY }) => {
    fireEvent.pointerUp(overlay, { pointerId, clientX: clientX + width / 4, clientY: clientY + height / 4 });
  }, { once: true });
  await userEvent.click(overlay);
  await waitFor(() => {
    const x = Math.round(overlay.width * 0.75);
    const y = Math.round(overlay.height * 0.75);
    const pixels = overlay.getContext("2d")!.getImageData(x - 2, y - 2, 5, 5).data;
    expect(pixels.some((r, i) => i % 4 === 0 && r > 220 && pixels[i + 1] > 220 &&
      pixels[i + 2] < 200 && pixels[i + 3] > 200)).toBe(true);
  });
  expect(screen.getByText("Yaw 0° · Tilt 0°")).toBeVisible();
});

it("rotates through the release coordinates with or without an intermediate move", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  await screen.findByLabelText("Volume layers");
  const overlay = container.querySelector<HTMLCanvasElement>(".volume-scene canvas[tabindex]")!;
  overlay.scrollIntoView();
  await screen.findByText("Yaw 0° · Tilt 0°");
  for (const move of [false, true]) {
    overlay.addEventListener("pointerdown", (event) => {
      const { pointerId, clientX, clientY } = event;
      if (move) {
        fireEvent.pointerMove(overlay, { pointerId, clientX: clientX + 20, clientY: clientY + 10 });
      }
      fireEvent.pointerUp(overlay, { pointerId, clientX: clientX + 30, clientY: clientY + 20 });
    }, { once: true });
    await userEvent.click(overlay);
    await screen.findByText(move ? "Yaw 41° · Tilt 21°" : "Yaw 21° · Tilt 10°");
  }
});

it("keeps rotating when a second contact lifts and stops on primary cancellation", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  await screen.findByLabelText("Volume layers");
  container.querySelector(".volume-scene")!.scrollIntoView();
  await screen.findByText("Yaw 0° · Tilt 0°");
  const overlay = container.querySelector<HTMLCanvasElement>(".volume-scene canvas[tabindex]")!;
  overlay.addEventListener("pointerdown", (event) => {
    const { pointerId, clientX, clientY } = event;
    const other = { pointerId: pointerId + 1, pointerType: "touch", bubbles: true };
    for (const type of ["pointerdown", "pointerup", "lostpointercapture"]) {
      overlay.dispatchEvent(new PointerEvent(type, other));
    }
    fireEvent.pointerMove(overlay, { pointerId, clientX: clientX + 60, clientY });
    fireEvent.pointerCancel(overlay, { pointerId });
    fireEvent.pointerMove(overlay, { pointerId, clientX: clientX + 90, clientY });
  }, { once: true });
  await userEvent.click(overlay);
  await screen.findByText("Yaw 41° · Tilt 0°");
});

it("stops repainting behind a deep cut and resumes as the lungs emerge", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click("3D volume");
  const layer = await screen.findByLabelText("Volume layers");
  const cut = screen.getByLabelText("Cut depth from the front");
  const scene = container.querySelector(".volume-scene")!;
  scene.scrollIntoView();
  await screen.findByText(/Illustrative pulse/);
  const overlay = scene.querySelectorAll("canvas")[1]!;
  const ctx = overlay.getContext("2d")!;
  const mark = new ImageData(new Uint8ClampedArray([53, 211, 119, 255]), 1, 1);
  const pixel = () => ctx.getImageData(0, 0, 1, 1).data;
  const settle = async () => {
    // Wait for the section refinement timer and its queued paint.
    await new Promise((resolve) => setTimeout(resolve, 250));
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  };
  fireEvent.change(layer, { target: { value: "circulation" } });
  fireEvent.input(cut, { target: { value: "-2" } });
  await waitFor(() => expect(screen.queryByText(/Illustrative pulse/)).toBeNull());
  await settle();
  // A new overlay frame clears even the empty corner of the canvas.
  ctx.putImageData(mark, 0, 0);
  await settle();
  expect(pixel()).toEqual(mark.data);
  fireEvent.input(cut, { target: { value: "-1" } });
  await settle();
  ctx.putImageData(mark, 0, 0);
  await waitFor(() => expect(pixel()).not.toEqual(mark.data));
});

it("moves the chest signal by distance along the clipped input curve", async () => {
  const { container } = render(<SensoryBodyMap {...props} />);
  click(/0.1 Hz RSA/);
  click("3D volume");
  const cut = await screen.findByLabelText("Cut depth from the front");
  const scene = container.querySelector<HTMLElement>(".volume-scene")!;
  scene.style.width = "288px";
  scene.style.height = "500px";
  fireEvent.input(cut, { target: { value: "-18" } });
  scene.scrollIntoView();
  const canvas = scene.querySelector<HTMLCanvasElement>("canvas[tabindex]")!;
  const ctx = canvas.getContext("2d")!;
  // The layout changes before ResizeObserver updates the drawing buffer.
  const scale = Math.min(devicePixelRatio, 2);
  await waitFor(() => {
    expect(cut).toHaveValue("-18");
    expect(canvas.width).toBe(Math.round(288 * scale));
    expect(canvas.height).toBe(Math.round(500 * scale));
  });
  // Independent SVG distance measurement on the central input to the narrow controller.
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M144 39 C56 39 56 326 56 326");
  const length = path.getTotalLength();
  const errors: number[] = [];
  const arc = ctx.arc;
  ctx.arc = function (...args) {
    arc.apply(this, args);
    const [x, y, radius] = args;
    if (radius !== 4 || this.strokeStyle !== "#63ebff") return;
    const progress = (Number(document.timeline.currentTime) % 1000) / 1000;
    const point = path.getPointAtLength(progress * length);
    errors.push(Math.hypot(x - point.x, y - point.y));
  };
  try {
    await waitFor(() => expect(errors.length).toBeGreaterThan(4));
    expect(Math.max(...errors)).toBeLessThan(0.5);
  } finally {
    ctx.arc = arc;
  }
});
