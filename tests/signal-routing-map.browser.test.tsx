// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Accessible bounded native map navigation and unavailable authored state
import { useState } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";
import { SignalMap } from "../src/components/inspection/SignalMap";
import { SignalInspector } from "../src/components/inspection/SignalInspector";
import { timelineParameters } from "../src/lib/inspection/timeline";
import { signalVoices } from "../src/lib/inspection/signal";
import { parseStudioTimeline } from "../src/lib/studio-timeline";
import { CHANNEL_ROUTE_VERSION } from "../src/lib/channel-route";
import { connectSignalNodes, describeSignalNode, disconnectSignalNode, readSignalGraph } from "../src/lib/signal-graph";
import fixture from "./fixtures/studio-timeline.json";

afterEach(cleanup);

/** Read the public owner from a native context; pagination cannot manufacture relationships. */
function graph(context: OfflineAudioContext, master: AudioNode, pageNumber = 0) {
  return readSignalGraph(context, { transportEpoch: 1,
    requestedRoute: { version: CHANNEL_ROUTE_VERSION, mode: "stereo-identity", pan: 0 },
    configuredMatrix: [[1, 0], [0, 1]], requestedVolume: 1, playing: false }, master, pageNumber);
}

/** Keep page requests bound to the same actual native context. */
function PagedMap({ context, master }: { context: OfflineAudioContext; master: AudioNode }) {
  const [current, setCurrent] = useState(0);
  return <SignalMap graph={graph(context, master, current)} onPage={setCurrent}/>;
}

it("filters actual nodes, selects native details and pages both relations and bounded graphs", async () => {
  const context = new OfflineAudioContext(2, 128, 48000), master = context.createGain();
  const nodes = Array.from({ length: 260 }, () => context.createGain());
  for (const node of nodes) connectSignalNodes(context, node, master);
  const oscillator = context.createOscillator();
  describeSignalNode(context, oscillator, { role: "generator", source: "native-oscillator", declaredOutputChannels: 1, configuration: { frequency: oscillator.frequency.value } });
  connectSignalNodes(context, oscillator, master);
  const old = context.createGain();
  describeSignalNode(context, old, { role: "retiring-bus", source: null, declaredOutputChannels: null, configuration: {} });
  connectSignalNodes(context, old, context.destination);
  connectSignalNodes(context, master, context.destination);
  const view = render(<PagedMap context={context} master={master}/>);
  try {
    const first = graph(context, master);
    await expect.element(page.getByRole("table", { name: "Native signal nodes" })).toHaveTextContent("GainNode");
    await page.getByRole("button", { name: `${first.nodes[0].id} · ${first.nodes[0].role}`, exact: true }).click();
    await expect.element(page.getByRole("complementary", { name: "Selected signal details" })).toHaveTextContent("Browser native node");
    await page.getByRole("button", { name: first.edges[0].id, exact: true }).click();
    await expect.element(page.getByRole("complementary", { name: "Selected signal details" })).toHaveTextContent("native connect receipt");
    await page.getByRole("button", { name: "Next relations", exact: true }).click();
    await expect.element(page.getByRole("navigation", { name: "Signal relation pages" })).toHaveTextContent("Relations page 2");
    await page.getByRole("button", { name: "Previous relations", exact: true }).click();
    await page.getByLabelText("Search native nodes").fill("DOES-NOT-EXIST");
    await expect.element(page.getByText("No matching native nodes.", { exact: true })).toBeVisible();
    await expect.element(page.getByText("No matching native relations.", { exact: true })).toBeVisible();
    await page.getByLabelText("Search native nodes").fill("");
    await page.getByRole("button", { name: "Next graph page", exact: true }).click();
    await expect.element(page.getByRole("table", { name: "Native signal nodes" })).toHaveTextContent("OscillatorNode");
    const source = graph(context, master, 1).nodes.find(node => node.role === "generator")!;
    await page.getByRole("button", { name: `${source.id} · generator`, exact: true }).click();
    await expect.element(page.getByRole("complementary", { name: "Selected signal details" })).toHaveTextContent("native-oscillator");
    await page.getByLabelText("Search native nodes").fill("NATIVE-OSCILLATOR");
    await expect.element(page.getByRole("table", { name: "Native signal nodes" })).toHaveTextContent("OscillatorNode");
    await expect.element(page.getByRole("table", { name: "Native signal nodes" })).not.toHaveTextContent("GainNode");
    await page.getByLabelText("Search native nodes").fill("");
    await page.getByRole("button", { name: "Previous graph page", exact: true }).click();
    await expect.element(page.getByRole("table", { name: "Native signal nodes" })).not.toHaveTextContent("OscillatorNode");
  } finally { view.unmount(); for (const node of [...nodes, oscillator, old, master]) disconnectSignalNode(node); }
});

it("does not retain selected details across native context replacement", async () => {
  const context = new OfflineAudioContext(2, 128, 48000), master = context.createGain();
  connectSignalNodes(context, master, context.destination);
  const before = graph(context, master), view = render(<SignalMap graph={before} onPage={() => undefined}/>);
  await page.getByRole("button", { name: `${before.nodes[0].id} · native-node`, exact: true }).click();
  await expect.element(page.getByRole("complementary", { name: "Selected signal details" })).toHaveTextContent("Factory/arming inputs");
  const next = new OfflineAudioContext(2, 128, 44100), bus = next.createGain();
  connectSignalNodes(next, bus, next.destination);
  view.rerender(<SignalMap graph={graph(next, bus)} onPage={() => undefined}/>);
  await expect.element(page.getByRole("complementary", { name: "Selected signal details" })).toHaveTextContent("Choose a native node");
  view.unmount(); disconnectSignalNode(master); disconnectSignalNode(bus);
});

it("shows authored-only parameters and explicit invalid-frame/document refusals without starting audio", async () => {
  const draft = parseStudioTimeline(fixture);
  const view = render(<SignalInspector read={() => null} draft={draft} saved={null} selectedFrame={null} refusal={null}/>);
  try {
    await page.getByRole("button", { name: "Show signal inspector", exact: true }).click();
    await page.getByRole("button", { name: "Parameters", exact: true }).click();
    await expect.element(page.getByRole("alert")).toHaveTextContent("Select a whole frame");
    view.rerender(<SignalInspector read={() => null} draft={draft} saved={null} selectedFrame={0} refusal={null}/>);
    await expect.element(page.getByRole("table", { name: "Requested and current parameters" })).toHaveTextContent("Native configuration unavailable");
    await page.getByRole("button", { name: "Structure", exact: true }).click();
    await expect.element(page.getByRole("region", { name: "Structure map" })).toHaveTextContent("Not saved");
    await expect.element(page.getByRole("region", { name: "Structure map" })).toHaveTextContent("None observed");
    expect(timelineParameters(draft, -1, null, null).refusal).toMatch(/frame/i);
    expect(timelineParameters({ ...draft, scenes: [] }, 0, null, null).refusal).not.toBeNull();
    // A hostile document accessor is a negative boundary, never a successful playback substitute.
    const broken = { ...draft };
    Object.defineProperty(broken, "schema_version", { enumerable: true, get() { throw new Error("Unreadable document"); } });
    expect(timelineParameters(broken, 0, null, null).refusal).toBe("The selected timeline cannot be inspected.");
    for (const body of [
      { type: "isochronic" as const, carrier_hz: 220, pulse_hz: 4, duty_cycle: 0.5, amplitude: 0.25 },
      { type: "solfeggio" as const, frequency_hz: 528, amplitude: 0.25 },
      { type: "noise" as const, color: "brown" as const, amplitude: 0.25 },
    ]) {
      const content = parseStudioTimeline({ ...draft, markers: [], scenes: [{ ...draft.scenes[0], body }] });
      const parameters = timelineParameters(content, 0, null, null);
      expect(parameters.refusal).toBeNull();
      expect(parameters.rows.every(row => row.current === null && row.unavailableReason !== null)).toBe(true);
    }
  } finally { view.unmount(); }
});

it("resolves only real upstream paths and keeps missing clocks or parents unavailable", () => {
  const context = new OfflineAudioContext(2, 128, 48000), master = context.createGain();
  const envelopes = Array.from({ length: 4 }, () => context.createGain());
  for (const [index, envelope] of envelopes.entries()) {
    describeSignalNode(context, envelope, { role: "scene-envelope", source: null, declaredOutputChannels: 2,
      configuration: { sceneId: "same-scene", ...(index === 0 ? {} : { startFrame: index === 1 ? 128 : 0, stopFrame: index === 2 ? 0 : 256 }) } });
    connectSignalNodes(context, envelope, master);
  }
  const voices = signalVoices(graph(context, master), "same-scene");
  expect(voices[0].state).toBe("current");
  expect(new Set(voices.map(voice => voice.state))).toEqual(new Set(["current", "scheduled", "retiring", "timing-unavailable"]));
  expect(voices.every(voice => voice.generator === null && voice.automation === null)).toBe(true);
  expect(signalVoices(graph(context, master), "absent-scene")).toHaveLength(0);
  const delay = context.createDelay();
  connectSignalNodes(context, envelopes[0], delay);
  connectSignalNodes(context, delay, envelopes[0]);
  expect(signalVoices(graph(context, master), "same-scene")).toHaveLength(4);
  disconnectSignalNode(delay);
  for (const envelope of envelopes) disconnectSignalNode(envelope);
});
