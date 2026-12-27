// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — A sensor that the running session refuses, over a real local socket

import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { WebSocket as NodeSocket, WebSocketServer } from "ws";
import { announceWithdrawal } from "@/lib/privacy-choice";

const SENTENCE = "The running session no longer takes readings from this sensor, because too many were missing or "
  + "unusable. Start the session again to use the sensor.";
const PROJECTION = { channels: [{ tier: "tier2_macro_control", phase_rad: 1.5, quality: 0.92 }] };

// The socket of the test page refuses its own events on this Node release, so the page uses the client of the
// server's library, which speaks the same protocol over the same connection.
const previousSocket = Object.getOwnPropertyDescriptor(globalThis, "WebSocket")!;

let server: WebSocketServer;
let Panel: typeof import("./BrowserSensorBusPanel").BrowserSensorBusPanel;
/** What the server says about the next frame, as its device socket answers it. */
let verdict: { admission?: string; reason: string };
let heard: string[];
let beat: () => void;

beforeAll(async () => {
  server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  server.on("connection", (client) => {
    client.on("message", (data) => {
      const message = JSON.parse(String(data)) as { action: string; stream_id?: string; frame?: { stream_id: string } };
      heard.push(message.action);
      if (message.action === "unplug_sensor_stream") {
        client.send(JSON.stringify({ type: "sensor_stream_unplugged", stream_id: message.stream_id }));
      }
      if (message.action !== "ingest_frame") return;
      const admitted = verdict.admission === "admit";
      client.send(JSON.stringify({
        type: "frame_ingested", stream_id: message.frame?.stream_id, admitted, ...verdict,
        projection: admitted ? PROJECTION : null, adaptation: null,
      }));
    });
  });
  Object.defineProperty(globalThis, "WebSocket", { configurable: true, writable: true, value: NodeSocket });
  // The address is read when the modules load, so they are loaded after the server.
  vi.stubEnv("NEXT_PUBLIC_API_BASE", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  ({ BrowserSensorBusPanel: Panel } = await import("./BrowserSensorBusPanel"));
});
afterAll(async () => {
  for (const client of server.clients) client.terminate();
  await new Promise((closed) => server.close(closed));
  Object.defineProperty(globalThis, "WebSocket", previousSocket);
  vi.unstubAllEnvs();
});

/** The radio of a chest strap is not here, so an object of its shape gives one heart beat on demand. */
class HeartRate extends EventTarget {
  readonly value = new DataView(new Uint8Array([0x10, 60, 0, 4]).buffer);
  async startNotifications() { return this; }
  async stopNotifications() { return this; }
}
const previousRadio = Object.getOwnPropertyDescriptor(navigator, "bluetooth");
beforeEach(() => {
  heard = [];
  const strap = new HeartRate();
  beat = () => { strap.dispatchEvent(new Event("characteristicvaluechanged")); };
  const gatt = {
    connected: true, disconnect: () => undefined,
    connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async () => strap }) }),
  };
  Object.defineProperty(navigator, "bluetooth", {
    configurable: true, value: { requestDevice: async () => ({ id: "strap", name: "Chest strap", gatt }) },
  });
});
afterEach(() => {
  cleanup();
  if (previousRadio) Object.defineProperty(navigator, "bluetooth", previousRadio);
  else Reflect.deleteProperty(navigator, "bluetooth");
});

/** Pair the strap and wait until the server has taken its first reading. */
async function pairStrap() {
  verdict = { admission: "admit", reason: "contiguous" };
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /Pair BLE Heart Rate & RR/ }));
  await screen.findByRole("button", { name: "Unplug stream" });
  beat();
  await screen.findByText(/Tier 2 · Macro rate control/);
  return user;
}

/** Let the server refuse every frame until the session is started again. */
async function refuseForGood() {
  verdict = { admission: "off", reason: "stale_beyond_bound" };
  beat();
  expect(await screen.findByText(SENTENCE)).toHaveAttribute("role", "alert");
}

it("says that the session has to be started again, until the server takes the sensor again", async () => {
  render(<Panel />);
  await pairStrap();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await refuseForGood();
  expect(screen.queryByText(/Tier 2|Awaiting first admitted SignalFrame/)).not.toBeInTheDocument();
  verdict = { admission: "off", reason: "latched_off" };
  const before = heard.length;
  beat();
  await waitFor(() => expect(heard.length).toBe(before + 1));
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  // After a new start the first frame waits, and the next one is taken.
  verdict = { admission: "hold", reason: "untrusted:new_epoch" };
  beat();
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  verdict = { admission: "admit", reason: "contiguous" };
  beat();
  expect(await screen.findByText(/Tier 2 · Macro rate control/)).toBeVisible();
});

it.each([
  ["a frame that waits", { admission: "hold", reason: "untrusted:new_epoch" }],
  ["an answer that the page does not know", { admission: "later", reason: "unknown" }],
  ["a server without the field", { reason: "refused" }],
])("does not ask for a new start after %s", async (_case, answer) => {
  render(<Panel />);
  await pairStrap();
  verdict = answer;
  beat();
  expect(await screen.findByText(/Awaiting first admitted SignalFrame/)).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("forgets the refusal with the sensor, so a sensor that is paired again starts without it", async () => {
  render(<Panel />);
  const user = await pairStrap();
  await refuseForGood();
  await user.click(screen.getByRole("button", { name: "Unplug stream" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await user.click(await screen.findByRole("button", { name: /Pair BLE Heart Rate & RR/ }));
  await screen.findByText(/Awaiting first admitted SignalFrame/);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("forgets the refusal when the connection to the server ends", async () => {
  render(<Panel />);
  await pairStrap();
  await refuseForGood();
  for (const client of server.clients) client.close();
  await waitFor(() => expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument());
  expect(screen.getByText(/Awaiting first admitted SignalFrame/)).toBeVisible();
});

it("forgets the refusal when the biometric choice is withdrawn", async () => {
  render(<Panel />);
  await pairStrap();
  await refuseForGood();
  act(() => announceWithdrawal("PUR-BIOMETRIC"));
  expect(await screen.findByText(/Biometric consent is required/)).toBeVisible();
  expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument();
  await pairStrap();
  expect(screen.queryByText(SENTENCE)).not.toBeInTheDocument();
});
