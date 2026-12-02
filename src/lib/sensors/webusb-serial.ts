// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser WebUSB FTDI / CP2102 / CDC-ACM serial byte-stream bridge

import type { SerialPortLike } from "../sensor-bus";

/** FTDI USB Vendor ID (OpenBCI Cyton RFDuino USB dongle: FT231X / FT232R). */
export const FTDI_VENDOR_ID = 0x0403;

/** Silicon Labs USB Vendor ID (CP2102 / CP2104 USB-UART adapters). */
export const SILABS_VENDOR_ID = 0x10c4;

/** Standard USB CDC-ACM Communications class code. */
export const USB_CLASS_CDC_COMM = 0x02;

/** Default WebUSB device picker filters covering OpenBCI FTDI, CP2102, and CDC-ACM dongles. */
export const DEFAULT_OPENBCI_USB_FILTERS: readonly WebUsbDeviceFilter[] = [
  { vendorId: FTDI_VENDOR_ID, productId: 0x6015 },
  { vendorId: FTDI_VENDOR_ID, productId: 0x6001 },
  { vendorId: SILABS_VENDOR_ID, productId: 0xea60 },
  { classCode: USB_CLASS_CDC_COMM },
];

/** Recognised USB-UART chip protocol families supported by the WebUSB bridge. */
export type WebUsbChipFamily = "ftdi" | "cp2102" | "cdc_acm";

/** Minimal filter object accepted by navigator.usb.requestDevice. */
export interface WebUsbDeviceFilter {
  /** Optional 16-bit USB vendor ID. */
  vendorId?: number;
  /** Optional 16-bit USB product ID. */
  productId?: number;
  /** Optional 8-bit USB class code. */
  classCode?: number;
}

/** Minimal USB endpoint descriptor surface needed for bulk transfers. */
export interface WebUsbEndpointLike {
  /** Endpoint number (1..15). */
  endpointNumber: number;
  /** Transfer direction ("in" or "out"). */
  direction: "in" | "out";
  /** Endpoint transfer type ("bulk", "interrupt", etc.). */
  type: string;
  /** Maximum USB packet payload size in bytes (typically 64 for Full Speed). */
  packetSize: number;
}

/** Minimal USB alternate interface descriptor surface. */
export interface WebUsbAlternateInterfaceLike {
  /** Alternate setting number. */
  alternateSetting: number;
  /** USB interface class code. */
  interfaceClass: number;
  /** Endpoints exposed by this alternate setting. */
  endpoints: readonly WebUsbEndpointLike[];
}

/** Minimal USB interface surface. */
export interface WebUsbInterfaceLike {
  /** Zero-based interface index. */
  interfaceNumber: number;
  /** Currently active alternate setting. */
  alternate: WebUsbAlternateInterfaceLike;
  /** All alternate settings exposed by the interface. */
  alternates?: readonly WebUsbAlternateInterfaceLike[];
}

/** Minimal USB configuration surface. */
export interface WebUsbConfigurationLike {
  /** Configuration selector value. */
  configurationValue: number;
  /** Interfaces in this configuration. */
  interfaces: readonly WebUsbInterfaceLike[];
}

/** Control transfer setup packet parameters. */
export interface WebUsbControlTransferParams {
  /** USB request type ("standard" | "class" | "vendor"). */
  requestType: "standard" | "class" | "vendor";
  /** USB recipient ("device" | "interface" | "endpoint" | "other"). */
  recipient: "device" | "interface" | "endpoint" | "other";
  /** 8-bit bRequest opcode. */
  request: number;
  /** 16-bit wValue parameter. */
  value: number;
  /** 16-bit wIndex parameter. */
  index: number;
}

/** Result returned by USBDevice.transferIn. */
export interface WebUsbInTransferResultLike {
  /** Transfer completion status ("ok" | "stall" | "babble"). */
  status: string;
  /** Optional payload received from the bulk-IN endpoint. */
  data?: DataView | null;
}

/** Result returned by USBDevice.transferOut or controlTransferOut. */
export interface WebUsbOutTransferResultLike {
  /** Transfer completion status ("ok" | "stall"). */
  status: string;
  /** Number of bytes accepted by the device. */
  bytesWritten?: number;
}

/** Minimal WebUSB USBDevice contract for browser serial bridging. */
export interface WebUsbDeviceLike {
  /** USB Vendor ID. */
  vendorId: number;
  /** USB Product ID. */
  productId: number;
  /** Optional human-readable product string. */
  productName?: string | null;
  /** Optional active USB configuration. */
  configuration?: WebUsbConfigurationLike | null;
  /** All device configurations. */
  configurations?: readonly WebUsbConfigurationLike[];
  /** Open the USB device handle. */
  open(): Promise<void>;
  /** Close the USB device handle. */
  close(): Promise<void>;
  /** Select a USB configuration value. */
  selectConfiguration(configurationValue: number): Promise<void>;
  /** Claim exclusive access to a USB interface. */
  claimInterface(interfaceNumber: number): Promise<void>;
  /** Release a claimed USB interface. */
  releaseInterface(interfaceNumber: number): Promise<void>;
  /** Issue a host-to-device control transfer. */
  controlTransferOut(
    setup: WebUsbControlTransferParams,
    data?: BufferSource,
  ): Promise<WebUsbOutTransferResultLike>;
  /** Read from a bulk-IN endpoint. */
  transferIn(endpointNumber: number, length: number): Promise<WebUsbInTransferResultLike>;
  /** Write to a bulk-OUT endpoint. */
  transferOut(endpointNumber: number, data: BufferSource): Promise<WebUsbOutTransferResultLike>;
}

/** Minimal navigator.usb surface. */
export interface NavigatorUsbLike {
  /** Prompt the user to select a matching WebUSB peripheral. */
  requestDevice(options: { filters: readonly WebUsbDeviceFilter[] }): Promise<WebUsbDeviceLike>;
}

/** Transport-agnostic streaming byte pipe shared by WebSerial and WebUSB drivers. */
export interface ByteStreamTransportLike {
  /** Human-readable device label. */
  readonly label: string;
  /** Underlying browser transport identifier. */
  readonly transportKind: "web_serial" | "web_usb";
  /** Read the next chunk of payload bytes, or null on clean stream close. */
  read(): Promise<Uint8Array | null>;
  /** Write command bytes to the connected peripheral. */
  write(data: Uint8Array): Promise<void>;
  /** Stop transfers and release the underlying hardware handle cleanly. */
  close(): Promise<void>;
}

/** Encoded FTDI SIO_SET_BAUD_RATE control-transfer register pair. */
export interface FtdiBaudDivisor {
  /** Low 16-bit divisor + fractional sub-bits (wValue). */
  value: number;
  /** High fractional bit + channel index (wIndex). */
  index: number;
  /** Actual achieved baud rate in bits per second. */
  actualBaudRate: number;
}

const FTDI_BASE_CLOCK_HZ = 3_000_000;
const FTDI_FRAC_CODE = [0, 3, 2, 4, 1, 5, 6, 7] as const;

/**
 * Compute FTDI FT232R/FT231X SIO_SET_BAUD_RATE (wValue, wIndex) registers for a target baud rate.
 * Uses the hardware 3 MHz base clock with 1/8-divisor sub-integer fractional encoding.
 */
export function computeFtdiBaudDivisor(baudRate: number): FtdiBaudDivisor {
  if (!Number.isFinite(baudRate) || baudRate < 300 || baudRate > 3_000_000) {
    throw new Error("FTDI baudRate must lie within [300, 3000000]");
  }
  const bestEighths = Math.max(8, Math.round((FTDI_BASE_CLOCK_HZ * 8) / baudRate));
  const integerDivisor = Math.floor(bestEighths / 8);
  const fracIdx = bestEighths % 8;
  const fracCode = FTDI_FRAC_CODE[fracIdx];
  const encoded = (integerDivisor & 0x3fff) | ((fracCode & 0x07) << 14);
  const value = encoded & 0xffff;
  const index = (encoded >>> 16) & 0x01;
  const actualBaudRate = (FTDI_BASE_CLOCK_HZ * 8) / bestEighths;
  return { value, index, actualBaudRate };
}

/**
 * Strip the 2-byte FTDI modem/line status prefix from every Full/High-Speed bulk-IN USB packet.
 * Status-only 2-byte keep-alive packets yield zero payload bytes.
 */
export function stripFtdiModemStatusHeaders(
  raw: Uint8Array,
  maxPacketSize = 64,
): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(maxPacketSize) || maxPacketSize <= 2) {
    throw new Error("maxPacketSize must be an integer greater than 2");
  }
  if (raw.byteLength <= 2) {
    return new Uint8Array(new ArrayBuffer(0));
  }
  const chunks: Uint8Array[] = [];
  let totalLen = 0;
  for (let offset = 0; offset < raw.byteLength; offset += maxPacketSize) {
    const end = Math.min(offset + maxPacketSize, raw.byteLength);
    if (end - offset > 2) {
      const slice = raw.subarray(offset + 2, end);
      chunks.push(slice);
      totalLen += slice.byteLength;
    }
  }
  const out = new Uint8Array(new ArrayBuffer(totalLen));
  let writePos = 0;
  for (const chunk of chunks) {
    out.set(chunk, writePos);
    writePos += chunk.byteLength;
  }
  return out;
}

/** Encode a Silicon Labs CP2102 SET_BAUDRATE 4-byte little-endian uint32 payload. */
export function encodeCp2102BaudRate(baudRate: number): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(baudRate) || baudRate < 300 || baudRate > 3_000_000) {
    throw new Error("CP2102 baudRate must be an integer within [300, 3000000]");
  }
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setUint32(0, baudRate, true);
  return new Uint8Array(buf);
}

/** Encode a USB CDC-ACM SET_LINE_CODING 7-byte payload (baud, 1 stop bit, no parity, 8 data bits). */
export function encodeCdcLineCoding(baudRate: number): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(baudRate) || baudRate < 300 || baudRate > 3_000_000) {
    throw new Error("CDC baudRate must be an integer within [300, 3000000]");
  }
  const buf = new ArrayBuffer(7);
  const view = new DataView(buf);
  view.setUint32(0, baudRate, true);
  view.setUint8(4, 0); // 1 stop bit
  view.setUint8(5, 0); // no parity
  view.setUint8(6, 8); // 8 data bits
  return new Uint8Array(buf);
}

/** Identify the USB-UART chip protocol family from vendor ID and USB interface classes. */
export function detectWebUsbChipFamily(
  device: WebUsbDeviceLike,
  interfaces: readonly WebUsbInterfaceLike[],
): WebUsbChipFamily {
  if (device.vendorId === FTDI_VENDOR_ID) {
    return "ftdi";
  }
  if (device.vendorId === SILABS_VENDOR_ID) {
    return "cp2102";
  }
  const hasCdc = interfaces.some((iface) => iface.alternate.interfaceClass === USB_CLASS_CDC_COMM);
  if (hasCdc) {
    return "cdc_acm";
  }
  throw new Error(
    `Unsupported WebUSB serial adapter (VID 0x${device.vendorId.toString(16).padStart(4, "0")})`,
  );
}

function toArrayBufferView(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(data.byteLength));
  copy.set(data);
  return copy;
}

/**
 * Open a Chromium WebUSB FTDI, Silicon Labs CP2102, or CDC-ACM serial dongle and expose it
 * behind the same ByteStreamTransportLike interface as WebSerial.
 */
export async function openWebUsbSerialTransport(options: {
  usb: NavigatorUsbLike;
  baudRate?: number;
  filters?: readonly WebUsbDeviceFilter[];
}): Promise<ByteStreamTransportLike> {
  const baudRate = options.baudRate ?? 115_200;
  const device = await options.usb.requestDevice({
    filters: options.filters ?? DEFAULT_OPENBCI_USB_FILTERS,
  });
  await device.open();
  const claimedInterfaces: number[] = [];
  let family: WebUsbChipFamily;
  let inEndpoint: WebUsbEndpointLike;
  let outEndpoint: WebUsbEndpointLike;
  let ifaceIdx = 0;
  try {
    if (!device.configuration) {
      const fallbackConfig = device.configurations?.[0]?.configurationValue ?? 1;
      await device.selectConfiguration(fallbackConfig);
    }
    const config = device.configuration ?? device.configurations?.[0];
    if (!config || config.interfaces.length === 0) {
      throw new Error("WebUSB device does not expose an active USB configuration");
    }

    family = detectWebUsbChipFamily(device, config.interfaces);
    let dataInterface: WebUsbInterfaceLike | null = null;
    let foundIn: WebUsbEndpointLike | null = null;
    let foundOut: WebUsbEndpointLike | null = null;
    for (const iface of config.interfaces) {
      const bulkIn = iface.alternate.endpoints.find(
        (ep) => ep.direction === "in" && ep.type === "bulk",
      );
      const bulkOut = iface.alternate.endpoints.find(
        (ep) => ep.direction === "out" && ep.type === "bulk",
      );
      if (bulkIn && bulkOut) {
        dataInterface = iface;
        foundIn = bulkIn;
        foundOut = bulkOut;
        break;
      }
    }
    if (!dataInterface || !foundIn || !foundOut) {
      throw new Error("WebUSB serial adapter lacks paired bulk IN/OUT endpoints");
    }
    inEndpoint = foundIn;
    outEndpoint = foundOut;

    const controlInterfaceNum =
      family === "cdc_acm"
        ? (config.interfaces.find((i) => i.alternate.interfaceClass === USB_CLASS_CDC_COMM)
            ?.interfaceNumber ?? dataInterface.interfaceNumber)
        : dataInterface.interfaceNumber;

    await device.claimInterface(controlInterfaceNum);
    claimedInterfaces.push(controlInterfaceNum);
    if (dataInterface.interfaceNumber !== controlInterfaceNum) {
      await device.claimInterface(dataInterface.interfaceNumber);
      claimedInterfaces.push(dataInterface.interfaceNumber);
    }

    ifaceIdx = controlInterfaceNum;
    if (family === "ftdi") {
      const div = computeFtdiBaudDivisor(baudRate);
      await device.controlTransferOut({
        requestType: "vendor",
        recipient: "device",
        request: 0x00, // SIO_RESET
        value: 0x0000,
        index: ifaceIdx,
      });
      await device.controlTransferOut({
        requestType: "vendor",
        recipient: "device",
        request: 0x04, // SIO_SET_DATA (8N1)
        value: 0x0008,
        index: ifaceIdx,
      });
      await device.controlTransferOut({
        requestType: "vendor",
        recipient: "device",
        request: 0x02, // SIO_SET_FLOW_CTRL (none)
        value: 0x0000,
        index: ifaceIdx,
      });
      await device.controlTransferOut({
        requestType: "vendor",
        recipient: "device",
        request: 0x03, // SIO_SET_BAUD_RATE
        value: div.value,
        index: div.index | ifaceIdx,
      });
    } else if (family === "cp2102") {
      await device.controlTransferOut({
        requestType: "vendor",
        recipient: "interface",
        request: 0x00, // IFC_ENABLE
        value: 0x0001,
        index: ifaceIdx,
      });
      await device.controlTransferOut({
        requestType: "vendor",
        recipient: "interface",
        request: 0x03, // SET_LINE_CTL (8N1)
        value: 0x0800,
        index: ifaceIdx,
      });
      await device.controlTransferOut(
        {
          requestType: "vendor",
          recipient: "interface",
          request: 0x1e, // SET_BAUDRATE
          value: 0x0000,
          index: ifaceIdx,
        },
        encodeCp2102BaudRate(baudRate),
      );
    } else {
      await device.controlTransferOut({
        requestType: "class",
        recipient: "interface",
        request: 0x22, // SET_CONTROL_LINE_STATE (DTR+RTS)
        value: 0x0003,
        index: ifaceIdx,
      });
      await device.controlTransferOut(
        {
          requestType: "class",
          recipient: "interface",
          request: 0x20, // SET_LINE_CODING
          value: 0x0000,
          index: ifaceIdx,
        },
        encodeCdcLineCoding(baudRate),
      );
    }
  } catch (setupErr) {
    for (const ifaceNum of [...claimedInterfaces].reverse()) {
      try {
        await device.releaseInterface(ifaceNum);
      } catch {
        // Ignore release errors during rollback to preserve primary setup failure.
      }
    }
    try {
      await device.close();
    } catch {
      // Ignore close errors during rollback to preserve primary setup failure.
    }
    throw setupErr;
  }

  let closed = false;
  const maxPacket = Math.max(8, inEndpoint.packetSize || 64);
  const readSize = Math.max(maxPacket, 512);
  const label = device.productName || `WebUSB ${family.toUpperCase()} Serial`;

  return {
    label,
    transportKind: "web_usb",
    async read(): Promise<Uint8Array | null> {
      if (closed) return null;
      const res = await device.transferIn(inEndpoint.endpointNumber, readSize);
      if (closed) return null;
      if (res.status !== "ok") {
        throw new Error(`WebUSB bulk-IN transfer failed (${res.status})`);
      }
      if (!res.data || res.data.byteLength === 0) {
        return new Uint8Array(new ArrayBuffer(0));
      }
      const raw = new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength);
      if (family === "ftdi") {
        return stripFtdiModemStatusHeaders(raw, maxPacket);
      }
      return toArrayBufferView(raw);
    },
    async write(data: Uint8Array): Promise<void> {
      if (closed) return;
      const res = await device.transferOut(outEndpoint.endpointNumber, toArrayBufferView(data));
      if (res.status !== "ok") {
        throw new Error(`WebUSB bulk-OUT transfer failed (${res.status})`);
      }
    },
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      if (family === "cp2102") {
        try {
          await device.controlTransferOut({
            requestType: "vendor",
            recipient: "interface",
            request: 0x00,
            value: 0x0000,
            index: ifaceIdx,
          });
        } catch {
          // Device may already be physically unplugged.
        }
      }
      for (const num of claimedInterfaces) {
        try {
          await device.releaseInterface(num);
        } catch {
          // Ignore already-released interface during hot-unplugging.
        }
      }
      try {
        await device.close();
      } catch {
        // Ignore already-closed device.
      }
    },
  };
}

/** Adapt an open WebSerial port into the shared ByteStreamTransportLike interface. */
export function wrapWebSerialTransport(
  port: SerialPortLike,
  label = "WebSerial OpenBCI",
): ByteStreamTransportLike {
  if (!port.readable) {
    throw new Error("Serial port did not expose a readable stream");
  }
  const reader = port.readable.getReader();
  const writer = port.writable ? port.writable.getWriter() : null;
  let closed = false;

  return {
    label,
    transportKind: "web_serial",
    async read(): Promise<Uint8Array | null> {
      if (closed) return null;
      const { value, done } = await reader.read();
      if (done || closed) return null;
      return value ?? new Uint8Array(new ArrayBuffer(0));
    },
    async write(data: Uint8Array): Promise<void> {
      if (closed || !writer) return;
      await writer.write(toArrayBufferView(data));
    },
    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      try {
        await reader.cancel();
      } catch {
        // Reader may already have ended.
      }
      try {
        reader.releaseLock();
      } catch {
        // Lock may already be released.
      }
      if (writer) {
        try {
          writer.releaseLock();
        } catch {
          // Ignore lock release on closed stream.
        }
      }
      try {
        await port.close();
      } catch {
        // Port may already be closed.
      }
    },
  };
}
