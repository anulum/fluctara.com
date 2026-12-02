// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — WebUSB FTDI / CP2102 / CDC-ACM serial bridge tests

import { describe, expect, it, vi } from "vitest";
import type { SignalFrameV1 } from "../sensor-bus";
import {
  OPENBCI_PACKET_BYTES,
  OPENBCI_START_BYTE,
  OPENBCI_STOP_STANDARD_ACCEL,
  OpenBciCytonParser,
  connectOpenBciCytonSensor,
} from "./openbci-cyton";
import {
  FTDI_VENDOR_ID,
  SILABS_VENDOR_ID,
  USB_CLASS_CDC_COMM,
  computeFtdiBaudDivisor,
  encodeCdcLineCoding,
  encodeCp2102BaudRate,
  openWebUsbSerialTransport,
  stripFtdiModemStatusHeaders,
  wrapWebSerialTransport,
  type NavigatorUsbLike,
  type WebUsbControlTransferParams,
  type WebUsbDeviceLike,
} from "./webusb-serial";

function createMockUsbDevice(
  vendorId: number,
  productId: number,
  interfaceClass: number,
  inPayloads: Uint8Array[],
): {
  device: WebUsbDeviceLike;
  controls: Array<{ setup: WebUsbControlTransferParams; data?: Uint8Array }>;
  writes: Uint8Array[];
  closedRef: { closed: boolean; released: number[] };
} {
  const controls: Array<{ setup: WebUsbControlTransferParams; data?: Uint8Array }> = [];
  const writes: Uint8Array[] = [];
  const closedRef = { closed: false, released: [] as number[] };
  let readIdx = 0;

  const config = {
    configurationValue: 1,
    interfaces: [
      {
        interfaceNumber: 0,
        alternate: {
          alternateSetting: 0,
          interfaceClass,
          endpoints: [
            { endpointNumber: 1, direction: "in" as const, type: "bulk", packetSize: 64 },
            { endpointNumber: 2, direction: "out" as const, type: "bulk", packetSize: 64 },
          ],
        },
      },
    ],
  };

  const device: WebUsbDeviceLike = {
    vendorId,
    productId,
    productName: "Mock USB Serial",
    configuration: null,
    configurations: [config],
    async open() {},
    async close() {
      closedRef.closed = true;
    },
    async selectConfiguration() {
      this.configuration = config;
    },
    async claimInterface() {},
    async releaseInterface(num) {
      closedRef.released.push(num);
    },
    async controlTransferOut(setup, data) {
      const copy = data
        ? data instanceof ArrayBuffer
          ? new Uint8Array(data.slice(0))
          : new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))
        : undefined;
      controls.push({ setup, data: copy });
      return { status: "ok", bytesWritten: copy?.byteLength ?? 0 };
    },
    async transferIn() {
      if (readIdx >= inPayloads.length) {
        await new Promise((r) => setTimeout(r, 2));
        return { status: "ok", data: new DataView(new ArrayBuffer(0)) };
      }
      const next = inPayloads[readIdx++];
      return {
        status: "ok",
        data: new DataView(next.buffer, next.byteOffset, next.byteLength),
      };
    },
    async transferOut(_ep, data) {
      const bytes =
        data instanceof ArrayBuffer
          ? new Uint8Array(data)
          : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      writes.push(new Uint8Array(bytes));
      return { status: "ok", bytesWritten: bytes.byteLength };
    },
  };
  return { device, controls, writes, closedRef };
}

describe("WebUSB FTDI / CP2102 / CDC-ACM serial bridge", () => {
  it("computes FTDI 3 MHz divisor and strips 2-byte modem status headers on every 64-byte USB packet", () => {
    const div115200 = computeFtdiBaudDivisor(115_200);
    expect(div115200.value).toBe(0x001a); // divisor 26
    expect(div115200.index).toBe(0);
    expect(Math.abs(div115200.actualBaudRate - 115_200) / 115_200).toBeLessThan(0.002);
    expect(() => computeFtdiBaudDivisor(10)).toThrow();

    // Two Full-Speed 64-byte USB packets + one 2-byte status-only keep-alive:
    const raw = new Uint8Array(64 + 10);
    raw[0] = 0x31; // modem status
    raw[1] = 0x60; // line status
    for (let i = 2; i < 64; i += 1) raw[i] = i - 2; // 62 bytes payload
    raw[64] = 0x31;
    raw[65] = 0x60;
    for (let i = 66; i < 74; i += 1) raw[i] = 100 + (i - 66); // 8 bytes payload

    const stripped = stripFtdiModemStatusHeaders(raw, 64);
    expect(stripped.byteLength).toBe(70);
    expect(stripped[0]).toBe(0);
    expect(stripped[61]).toBe(61);
    expect(stripped[62]).toBe(100);
    expect(stripped[69]).toBe(107);

    // 2-byte status-only keep-alive yields empty payload
    expect(stripFtdiModemStatusHeaders(new Uint8Array([0x31, 0x60]), 64).byteLength).toBe(0);
    expect(() => stripFtdiModemStatusHeaders(raw, 2)).toThrow();
  });

  it("encodes CP2102 4-byte LE baud rate and CDC-ACM 7-byte line coding", () => {
    const cp = encodeCp2102BaudRate(115_200);
    expect(new DataView(cp.buffer).getUint32(0, true)).toBe(115_200);
    const cdc = encodeCdcLineCoding(115_200);
    expect(cdc.byteLength).toBe(7);
    expect(new DataView(cdc.buffer).getUint32(0, true)).toBe(115_200);
    expect(cdc[6]).toBe(8);
    expect(() => encodeCp2102BaudRate(0)).toThrow();
    expect(() => encodeCdcLineCoding(0)).toThrow();
  });

  it("bridges FTDI bulk-IN packets cleanly into OpenBCI Cyton binary parser", async () => {
    // Build a valid 33-byte Cyton packet wrapped with FTDI 2-byte status header!
    const cytonPkt = new Uint8Array(OPENBCI_PACKET_BYTES);
    cytonPkt[0] = OPENBCI_START_BYTE;
    cytonPkt[1] = 7;
    cytonPkt[2] = 0x00;
    cytonPkt[3] = 0x03;
    cytonPkt[4] = 0xe8; // Ch1 = +1000 counts
    cytonPkt[32] = OPENBCI_STOP_STANDARD_ACCEL;

    const usbChunk = new Uint8Array(2 + OPENBCI_PACKET_BYTES);
    usbChunk[0] = 0x31; // FTDI modem status
    usbChunk[1] = 0x60; // FTDI line status
    usbChunk.set(cytonPkt, 2);

    const bannerChunk = new Uint8Array([0x31, 0x60, ...new TextEncoder().encode("OpenBCI V3\r\n$$$")]);
    const { device, controls, writes, closedRef } = createMockUsbDevice(
      FTDI_VENDOR_ID,
      0x6015,
      0xff,
      [bannerChunk, usbChunk],
    );
    const usb: NavigatorUsbLike = { async requestDevice() { return device; } };

    const frames: SignalFrameV1[] = [];
    const session = await connectOpenBciCytonSensor({
      usb,
      frameBatchSamples: 1,
      onFrame: (f) => frames.push(f),
    });
    await new Promise((r) => setTimeout(r, 15));
    await session.disconnect();

    expect(session.pluginId).toBe("usb.openbci_cyton_webusb");
    expect(controls.map((c) => c.setup.request)).toEqual([0x00, 0x04, 0x02, 0x03]);
    expect(writes.map((w) => w[0])).toEqual([0x76, 0x62, 0x73]); // 'v', 'b', then 's'
    expect(frames).toHaveLength(1);
    expect(frames[0].source.source_kind).toBe("neuro.web_usb.openbci_cyton");
    // Ch1 count +1000 scaled to µV (~22.35 µV)
    expect(frames[0].samples.values[0]).toBeCloseTo(22.351744455, 5);
    expect(closedRef.closed).toBe(true);
    expect(closedRef.released).toEqual([0]);

    // Verify Parser rejects corrupted unstripped FTDI status bytes if stripping were absent:
    const parser = new OpenBciCytonParser();
    const resynced = parser.push(usbChunk);
    expect(resynced).toHaveLength(1);
    expect(resynced[0].resyncBytesSkipped).toBe(2);
  });

  it("configures CP2102 and CDC-ACM USB serial adapters and refuses unsupported VIDs", async () => {
    const cp = createMockUsbDevice(SILABS_VENDOR_ID, 0xea60, 0xff, [new Uint8Array([0x01, 0x02])]);
    const cpTransport = await openWebUsbSerialTransport({
      usb: { async requestDevice() { return cp.device; } },
      baudRate: 115_200,
    });
    expect(cp.controls.map((c) => c.setup.request)).toEqual([0x00, 0x03, 0x1e]);
    expect(Array.from((await cpTransport.read()) ?? [])).toEqual([0x01, 0x02]);
    await cpTransport.write(new Uint8Array([0x62]));
    await cpTransport.close();
    // CP2102 disables interface on close (request 0x00 value 0x0000)
    expect(cp.controls[cp.controls.length - 1].setup.value).toBe(0x0000);

    const cdc = createMockUsbDevice(0x2341, 0x0043, USB_CLASS_CDC_COMM, [new Uint8Array([0xaa])]);
    const cdcTransport = await openWebUsbSerialTransport({
      usb: { async requestDevice() { return cdc.device; } },
      baudRate: 115_200,
    });
    expect(cdc.controls.map((c) => c.setup.request)).toEqual([0x22, 0x20]);
    expect(Array.from((await cdcTransport.read()) ?? [])).toEqual([0xaa]);
    await cdcTransport.close();

    const unknown = createMockUsbDevice(0xdead, 0xbeef, 0xff, []);
    await expect(
      openWebUsbSerialTransport({ usb: { async requestDevice() { return unknown.device; } } }),
    ).rejects.toThrow("Unsupported WebUSB serial adapter");
  });

  it("handles missing config, missing endpoints, transfer stalls, and invalid WebSerial port", async () => {
    const emptyDev = createMockUsbDevice(FTDI_VENDOR_ID, 0x6001, 0xff, []).device;
    emptyDev.configurations = [];
    emptyDev.selectConfiguration = async () => {};
    await expect(
      openWebUsbSerialTransport({ usb: { async requestDevice() { return emptyDev; } } }),
    ).rejects.toThrow("active USB configuration");

    const noEp = createMockUsbDevice(FTDI_VENDOR_ID, 0x6001, 0xff, []).device;
    noEp.configurations = [{
      configurationValue: 1,
      interfaces: [{ interfaceNumber: 0, alternate: { alternateSetting: 0, interfaceClass: 0xff, endpoints: [] } }],
    }];
    noEp.selectConfiguration = async () => { noEp.configuration = noEp.configurations?.[0] ?? null; };
    await expect(
      openWebUsbSerialTransport({ usb: { async requestDevice() { return noEp; } } }),
    ).rejects.toThrow("paired bulk IN/OUT endpoints");

    const stalled = createMockUsbDevice(SILABS_VENDOR_ID, 0xea60, 0xff, []);
    stalled.device.transferIn = async () => ({ status: "stall", data: null });
    stalled.device.transferOut = async () => ({ status: "stall", bytesWritten: 0 });
    const t = await openWebUsbSerialTransport({
      usb: { async requestDevice() { return stalled.device; } },
    });
    await expect(t.read()).rejects.toThrow("bulk-IN transfer failed");
    await expect(t.write(new Uint8Array([0x62]))).rejects.toThrow("bulk-OUT transfer failed");
    await t.close();
    expect(await t.read()).toBeNull();
    await t.write(new Uint8Array([0x73])); // no-op when closed

    expect(() =>
      wrapWebSerialTransport({ open: async () => {}, close: async () => {}, readable: null }),
    ).toThrow("readable stream");
  });

  it("releases claimed interfaces and closes the USB device when CP2102 baud setup rejects", async () => {
    const releaseInterface = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);
    const claimInterface = vi.fn().mockResolvedValue(undefined);
    let ctrlCalls = 0;
    const device = {
      vendorId: 0x10c4,
      productId: 0xea60,
      productName: "CP2102N Broken Baud",
      configuration: {
        configurationValue: 1,
        interfaces: [
          {
            interfaceNumber: 0,
            alternate: {
              interfaceClass: 0xff,
              endpoints: [
                { endpointNumber: 1, direction: "in" as const, type: "bulk" as const, packetSize: 64 },
                { endpointNumber: 1, direction: "out" as const, type: "bulk" as const, packetSize: 64 },
              ],
            },
          },
        ],
      },
      open: vi.fn().mockResolvedValue(undefined),
      selectConfiguration: vi.fn().mockResolvedValue(undefined),
      claimInterface,
      releaseInterface,
      close,
      controlTransferOut: vi.fn(async () => {
        ctrlCalls += 1;
        if (ctrlCalls === 3) {
          throw new Error("CP210x SET_BAUDRATE stalled");
        }
        return { status: "ok" as const, bytesWritten: 4 };
      }),
      transferIn: vi.fn(),
      transferOut: vi.fn(),
    };

    await expect(
      openWebUsbSerialTransport({
        usb: { requestDevice: vi.fn().mockResolvedValue(device) },
        baudRate: 115_200,
      }),
    ).rejects.toThrow("CP210x SET_BAUDRATE stalled");

    expect(claimInterface).toHaveBeenCalledWith(0);
    expect(releaseInterface).toHaveBeenCalledWith(0);
    expect(close).toHaveBeenCalledTimes(1);
  });
});
