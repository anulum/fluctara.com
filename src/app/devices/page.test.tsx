// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the device-manager screen
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceConnection } from "@/lib/api";
import { adoptSessionDelivery } from "@/lib/session-delivery";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  deviceCatalog: vi.fn(),
  deviceStatus: vi.fn(),
  deviceData: vi.fn(),
  connectDevice: vi.fn(),
  disconnectDevice: vi.fn(),
  capabilities: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/ConsumerOutputPanel", () => ({
  ConsumerOutputPanel: () => <section>Consumer audio output</section>,
}));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import DevicesPage from "./page";

function descriptor(
  catalogueType: string,
  state: string,
  id: string,
  model: string | null = null,
  unknown = false,
): unknown {
  return {
    descriptor_id: id,
    state,
    identity: { runtime_device_id: id, model_name: model, catalogue_type: catalogueType, unknown_device: unknown },
  };
}

const CATALOG = {
  devices: [
    { device_type: "synthetic_eeg", category: "eeg", display_name: "Synthetic EEG", sample_rate: 256, eeg_channels: [0, 1, 2, 3] },
    { device_type: "synthetic_hr", category: "hr", display_name: "Synthetic HR", sample_rate: 1, eeg_channels: [] },
    {
      device_type: "muse_2", category: "eeg", display_name: "Muse 2", sample_rate: 256, eeg_channels: [1, 2, 3, 4],
      integration: "adapter_implemented_unqualified", server_connectable: true,
      paths: [
        { transport: "brainflow_local", status: "adapter_implemented_unqualified", requirement: "Local installation with Bluetooth Low Energy on the host." },
        { transport: "web_bluetooth", status: "not_integrated", requirement: "Browser Web Bluetooth adapter is not built yet." },
      ],
    },
    {
      device_type: "generic_ble_hr", category: "hr", display_name: "Bluetooth HR",
      sample_rate: 0, eeg_channels: [], integration: "adapter_implemented_unqualified", server_connectable: false,
      paths: [{ transport: "web_bluetooth", status: "adapter_implemented_unqualified", requirement: "Heart Rate Service (0x180D)." }],
    },
    {
      device_type: "movesense_flash", category: "hr", display_name: "Movesense Flash",
      sample_rate: 250, eeg_channels: [], integration: "not_integrated", server_connectable: false,
      paths: [{ transport: "web_bluetooth", status: "not_integrated", requirement: "Movesense GSP decoder only." }],
    },
    {
      device_type: "polar_h10", category: "hr", display_name: "Polar H10", sample_rate: 0, eeg_channels: [],
      integration: "not_integrated", server_connectable: false,
      paths: [{ transport: "quantum_link", status: "not_integrated", requirement: "Nothing exists." }],
    },
  ],
};
function localBoard(device_type: string, display_name: string, sample_rate: number, count: number) {
  return {
    device_type, display_name, sample_rate,
    category: count ? "eeg" : "biofeedback",
    eeg_channels: Array.from({ length: count }, (_, i) => i + 1),
    integration: "adapter_implemented_unqualified",
    server_connectable: true,
    paths: [{
      transport: "brainflow_local", status: "adapter_implemented_unqualified",
      requirement: "Local BrainFlow installation.",
    }],
  };
}

const IMPORTS = [
  { device_type: "fitbit", display_name: "Fitbit", provider: "Google Health" },
  { device_type: "oura_ring", display_name: "Oura Ring", provider: "Oura" },
  { device_type: "whoop_band", display_name: "WHOOP Band", provider: "WHOOP" },
  { device_type: "withings", display_name: "Withings", provider: "Withings" },
];

const CONN: DeviceConnection = {
  device_type: "synthetic_eeg",
  category: "eeg",
  display_name: "Synthetic EEG",
  samples_received: 42,
  last_sample_time: 1,
  connected_at: 1,
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.deviceCatalog.mockReset().mockResolvedValue(CATALOG);
  apiMock.deviceStatus.mockReset().mockResolvedValue({ connections: {} });
  apiMock.deviceData.mockReset().mockResolvedValue({ timestamp: null, eeg_channels: null });
  apiMock.capabilities.mockReset().mockResolvedValue([]);
  apiMock.connectDevice.mockReset().mockResolvedValue({
    device_id: "abc",
    device_type: "synthetic_eeg",
    status: "connected",
  });
  apiMock.disconnectDevice.mockReset().mockResolvedValue({ status: "disconnected" });
});
afterEach(() => {
  cleanup();
  adoptSessionDelivery(null);
});

describe("DevicesPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<DevicesPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it.each([
    ["#structure/female/uterus", "/login#structure/female/uterus"],
    ["#structure/male/kidneys", "/login#structure/male/kidneys"],
    ["#structure/male/https://example.org", "/login"],
    ["#structure/female/brain?next=//example.org", "/login"],
  ])("forwards only an atlas fragment to sign-in for %s", (fragment, target) => {
    const original = location.href;
    try {
      history.replaceState(history.state, "", "/devices" + fragment);
      authState.user = null;
      render(<DevicesPage />);
      expect(router.replace).toHaveBeenCalledWith(target);
    } finally {
      history.replaceState(history.state, "", original);
    }
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<DevicesPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders the catalogue and the empty connected state", async () => {
    render(<DevicesPage />);
    expect(await screen.findByRole("button", { name: /Synthetic EEG/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Muse 2/ })).toBeInTheDocument();
    expect(screen.getByText("No devices connected.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Browser sensor bus" })).toBeInTheDocument();
    expect(screen.getByText("Consumer audio output")).toBeInTheDocument();
  });

  it("shows a frequency input for a synthetic EEG and connects it", async () => {
    apiMock.deviceStatus
      .mockResolvedValueOnce({ connections: {} })
      .mockResolvedValue({ connections: { abc: CONN } });
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /Synthetic EEG/ }));
    fireEvent.change(screen.getByLabelText("Dominant frequency"), { target: { value: "12" } });
    await user.click(screen.getByRole("button", { name: /Connect Synthetic EEG/ }));
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: "synthetic_eeg",
      eeg_frequency_hz: 12,
    });
    expect(await screen.findByText(/^abc · 42 samples/)).toBeInTheDocument();
  });

  it("shows a BPM input for a synthetic HR device and sends hr_bpm", async () => {
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /Synthetic HR/ }));
    fireEvent.change(screen.getByLabelText("Heart rate"), { target: { value: "72" } });
    await user.click(screen.getByRole("button", { name: /Connect Synthetic HR/ }));
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: "synthetic_hr",
      hr_bpm: 72,
    });
  });

  it("points at the matching browser control and distinguishes protocol decoders", async () => {
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Bluetooth HR/ }));
    const link = screen.getByRole("link", { name: /Show pairing controls for BLE Heart Rate/ });
    const panel = screen.getByRole("group", { name: /^BLE Heart Rate/ });
    expect(link).toHaveAttribute("href", `#${panel.id}`);
    expect(panel).toHaveAttribute("tabindex", "-1");
    expect(screen.queryByText(/Bluetooth HR cannot be connected/)).not.toBeInTheDocument();

    const flash = screen.getByRole("button", { name: /^Movesense Flash/ });
    expect(flash).toHaveTextContent("Nominal ECG sampling 250 Hz");
    await user.click(flash);
    expect(screen.getByText(/FLUCTARA can decode Movesense Flash frames/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Show pairing/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Muse 2/ }));
    expect(screen.queryByRole("link", { name: /^Show pairing/ })).not.toBeInTheDocument();
    expect(apiMock.connectDevice).not.toHaveBeenCalled();
  });

  it("explains why a device without an adapter cannot connect", async () => {
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Polar H10/ }));
    expect(screen.getByRole("list", { name: "Polar H10 connection paths" })).toHaveTextContent(
      "quantum_link · Not integrated. Nothing exists.",
    );
    expect(screen.getByText("Polar H10 cannot be connected from this app yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Connect Polar H10/ })).not.toBeInTheDocument();
    expect(apiMock.capabilities).not.toHaveBeenCalled();
  });

  it.each(IMPORTS)("explains $display_name imports without discovery or live connection", async ({
    device_type, display_name, provider,
  }) => {
    const requirement = `Import ${display_name} readings in Settings → Integrations → ${provider} with OAuth consent.`;
    apiMock.deviceCatalog.mockResolvedValue({ devices: [{
      device_type, category: "wearable", display_name,
      sample_rate: 0, eeg_channels: [], server_connectable: false,
      integration: "adapter_implemented_unqualified",
      paths: [{ transport: "cloud_oauth", status: "adapter_implemented_unqualified", requirement }],
    }] });
    const user = userEvent.setup();
    render(<DevicesPage />);
    const card = await screen.findByRole("button", { name: name => name.startsWith(display_name) });
    expect(card).toHaveTextContent(`${provider} sync only`);
    expect(card).toHaveTextContent("Adapter ready · hardware unverified");
    expect(card).not.toHaveTextContent("0 Hz");
    await user.click(card);
    expect(screen.getByRole("list", { name: `${display_name} connection paths` })).toHaveTextContent(requirement);
    expect(screen.getByText(text => text.startsWith(`${display_name} sync imports saved readings only`))).toHaveTextContent(
      `In the built-in web app, open Settings → Integrations → ${provider}. Live connections and feedback loops are unavailable.`,
    );
    expect(screen.queryByText(`${display_name} cannot be connected from this app yet.`)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `Connect ${display_name}` })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Discovered device")).not.toBeInTheDocument();
    expect(apiMock.capabilities).not.toHaveBeenCalled();
    expect(apiMock.connectDevice).not.toHaveBeenCalled();
  });

  it.each(IMPORTS)("does not advertise $display_name sync for a planned cloud path", async ({
    device_type, display_name, provider,
  }) => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [{
      device_type, category: "wearable", display_name,
      sample_rate: 0, eeg_channels: [], server_connectable: false,
      integration: "not_integrated",
      paths: [{ transport: "cloud_oauth", status: "not_integrated", requirement: "Unavailable." }],
    }] });
    const user = userEvent.setup();
    render(<DevicesPage />);
    const card = await screen.findByRole("button", { name: name => name.startsWith(display_name) });
    expect(card).not.toHaveTextContent(`${provider} sync only`);
    await user.click(card);
    expect(screen.getByText(`${display_name} cannot be connected from this app yet.`)).toBeInTheDocument();
    expect(apiMock.capabilities).not.toHaveBeenCalled();
  });

  it("retains live samples while excluding stale imports from Connected", async () => {
    const stale = Object.fromEntries(IMPORTS.map(({ device_type, display_name }) => [
      device_type, { ...CONN, device_type, display_name, category: "wearable", samples_received: 777 },
    ]));
    apiMock.deviceStatus.mockResolvedValue({ connections: { ...stale, live: CONN } });
    apiMock.deviceData.mockResolvedValue({ device_id: "oura_ring", timestamp: 1, eeg_channels: [[1]] });
    render(<DevicesPage />);
    expect(await screen.findByText(/live · 42 samples/)).toBeInTheDocument();
    expect(screen.queryByText(/777 samples/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Disconnect" })).toHaveLength(1);
  });

  it.each([
    { server_connectable: true, transport: "cloud_oauth", status: "adapter_implemented_unqualified" },
    { server_connectable: false, transport: "cloud_oauth", status: "not_integrated" },
    { server_connectable: false, transport: "web_bluetooth", status: "adapter_implemented_unqualified" },
  ])("refuses contradictory WHOOP capabilities %o", async ({ server_connectable, transport, status }) => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [{
      device_type: "whoop_band", category: "wearable", display_name: "WHOOP Band",
      sample_rate: 0, eeg_channels: [], server_connectable,
      integration: "adapter_implemented_unqualified",
      paths: [{ transport, status, requirement: "Check configuration." }],
    }] });
    apiMock.capabilities.mockResolvedValue([descriptor("whoop_band", "present", "stale")]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    const card = await screen.findByRole("button", { name: /^WHOOP Band/ });
    expect(card).not.toHaveTextContent("sync only");
    await user.click(card);
    expect(screen.getByText("WHOOP Band cannot be connected from this app yet.")).toBeInTheDocument();
    expect(apiMock.capabilities).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Connect WHOOP Band" })).not.toBeInTheDocument();
  });

  it("shows the EmotiBit driver hold without offering discovery, montage or live connection", async () => {
    const requirement = "Connections are disabled until a fixed release is available and pinned.";
    apiMock.deviceCatalog.mockResolvedValue({ devices: [{
      device_type: "emotibit", category: "biofeedback", display_name: "EmotiBit",
      sample_rate: 25, eeg_channels: [], server_connectable: false,
      integration: "not_integrated",
      paths: [{ transport: "brainflow_local", status: "not_integrated", requirement }],
    }] });
    apiMock.capabilities.mockResolvedValue([descriptor("emotibit", "present", "old", null, true)]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    const card = await screen.findByRole("button", { name: /^EmotiBit/ });
    expect(card).toHaveTextContent("Not integrated");
    expect(card).not.toHaveTextContent("Adapter ready");
    await user.click(card);
    const paths = screen.getByRole("list", { name: "EmotiBit connection paths" });
    expect(paths).toHaveTextContent("Local installation (BrainFlow) · Not integrated");
    expect(paths).toHaveTextContent(requirement);
    expect(screen.getByText(/^Live EmotiBit connections are disabled/)).toHaveTextContent(
      "replay audited channels from existing files after a version check",
    );
    expect(screen.queryByRole("button", { name: /Connect EmotiBit/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Discovered device")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "ExG montage" })).not.toBeInTheDocument();
    expect(apiMock.capabilities).not.toHaveBeenCalled();
    expect(apiMock.connectDevice).not.toHaveBeenCalled();
  });

  it("requires a discovered device before a physical connection is offered", async () => {
    apiMock.capabilities.mockResolvedValue([descriptor("muse_s", "present", "device_other")]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Muse 2/ }));
    expect(screen.getByText(/Synthetic sources generate test signals/)).toHaveTextContent(
      "No physical device has been verified yet.",
    );
    const status = "Adapter ready · hardware unverified";
    expect(screen.getByRole("button", { name: /^Muse 2/ })).toHaveTextContent(status);
    expect(await screen.findByText(/No discovered Muse 2 is available/)).toBeInTheDocument();
    const paths = screen.getByRole("list", { name: "Muse 2 connection paths" });
    expect(paths).toHaveTextContent(`Local installation (BrainFlow) · ${status}`);
    expect(paths).toHaveTextContent("Browser Bluetooth · Not integrated");
    expect(screen.queryByLabelText("Dominant frequency")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Connect Muse 2/ })).not.toBeInTheDocument();
  });

  it("connects a physical device through its discovered descriptor", async () => {
    apiMock.capabilities.mockResolvedValue([
      descriptor("muse_2", "permission_lost", "device_lost"),
      descriptor("muse_2", "present", "device_a", "Muse 2 A"),
      descriptor("muse_2", "degraded", "device_b", null, true),
    ]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Muse 2/ }));
    const select = await screen.findByLabelText("Discovered device");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Muse 2 A (present)",
      "device_b (degraded)",
    ]);
    await user.click(screen.getByRole("button", { name: "Connect Muse 2" }));
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: "muse_2", discovery_device_id: "device_a", allow_unqualified_device: false,
    });

    await user.selectOptions(select, "device_b");
    const permission = screen.getByLabelText("Use this unrecognised device without qualification");
    await user.click(permission);
    await user.click(permission);
    expect(permission).not.toBeChecked();
    await user.click(screen.getByLabelText("Use this unrecognised device without qualification"));
    await user.click(screen.getByRole("button", { name: "Connect Muse 2" }));
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: "muse_2", discovery_device_id: "device_b", allow_unqualified_device: true,
    });
  });

  // C1 uses real discovery and synthetic connections. The page fixture also lets us
  // switch accounts synchronously while the second catalogue is unavailable.
  it("clears connections, device selection and permission before another account loads", async () => {
    adoptSessionDelivery("1");
    apiMock.deviceStatus.mockResolvedValueOnce({ connections: { abc: CONN } });
    apiMock.capabilities.mockResolvedValue([
      descriptor("muse_2", "present", "same_id", "Personal headset", true),
    ]);
    const user = userEvent.setup();
    const { rerender } = render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Muse 2/ }));
    await user.click(screen.getByRole("button", { name: /^Muse 2/ }));
    const label = "Use this unrecognised device without qualification";
    await user.click(await screen.findByLabelText(label));
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeVisible();
    authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
    rerender(<DevicesPage />);
    expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull();
    expect(screen.queryByLabelText(label)).toBeNull();
    await user.click(await screen.findByRole("button", { name: /^Muse 2/ }));
    expect(await screen.findByLabelText(label)).not.toBeChecked();
    await user.click(screen.getByLabelText(label));
    expect(screen.getByLabelText(label)).toBeChecked();
    // A filter change also ends the selection, even when the model still matches.
    await user.type(screen.getByRole("searchbox", { name: "Search devices" }), "muse");
    expect(screen.queryByLabelText(label)).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Muse 2/ }));
    expect(await screen.findByLabelText(label)).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Connect Muse 2" }));
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: "muse_2", discovery_device_id: "same_id", allow_unqualified_device: false,
    });
  });

  it("does not submit an empty or nonpositive synthetic rate", async () => {
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Synthetic EEG/ }));
    const input = screen.getByLabelText("Dominant frequency");
    const connect = screen.getByRole("button", { name: "Connect Synthetic EEG" });
    for (const value of ["", "-1", "0"]) {
      fireEvent.change(input, { target: { value } });
      expect(connect).toBeDisabled();
    }
    fireEvent.change(input, { target: { value: "0.5" } });
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: "synthetic_eeg", eeg_frequency_hz: 0.5,
    });
  });

  it("keeps the BLED112 port on one discovered headset and leaves native BrainBit wireless", async () => {
    apiMock.deviceCatalog.mockResolvedValue({
      devices: ["brainbit", "brainbit_bled"].map((device_type) => ({
        device_type, category: "eeg", display_name: device_type === "brainbit" ? "BrainBit" : "BrainBit via BLED112",
        sample_rate: 250, eeg_channels: [1, 2, 3, 4], server_connectable: true,
        paths: [{
          transport: "brainflow_local", status: "adapter_implemented_unqualified",
          requirement: "Local BrainFlow installation.",
        }],
      })),
    });
    apiMock.capabilities.mockResolvedValue([
      descriptor("brainbit", "present", "native"),
      descriptor("brainbit_bled", "present", "first"),
      descriptor("brainbit_bled", "present", "second"),
    ]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^BrainBit via BLED112/ }));
    const connect = await screen.findByRole("button", { name: "Connect BrainBit via BLED112" });
    expect(screen.queryByRole("button", { name: "Add montage row" })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("BLED112 serial port"), "   ");
    expect(connect).toBeDisabled();
    await user.type(screen.getByLabelText("BLED112 serial port"), "COM3 ");
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: "brainbit_bled", discovery_device_id: "first",
      serial_port: "COM3", allow_unqualified_device: false,
    });
    await user.selectOptions(screen.getByLabelText("Discovered device"), "second");
    expect(screen.getByLabelText("BLED112 serial port")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: /^BrainBit(?! via)/ }));
    await user.click(await screen.findByRole("button", { name: "Connect BrainBit" }));
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: "brainbit", discovery_device_id: "native", allow_unqualified_device: false,
    });
  });

  it("rejects malformed Enophone addresses and sends only a trimmed paired address", async () => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [localBoard("enophone", "Enophone", 250, 4)] });
    apiMock.capabilities.mockResolvedValue([descriptor("enophone", "present", "paired")]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Enophone/ }));
    const connect = await screen.findByRole("button", { name: "Connect Enophone" });
    expect(screen.getByText(/A2, A1, C4, C3/)).toHaveTextContent("250 Hz");
    expect(screen.queryByText("Add montage row")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/serial port/i)).not.toBeInTheDocument();
    const address = screen.getByLabelText("Paired Bluetooth MAC address");
    expect(address).toHaveAccessibleDescription(/BrainFlow host runs Linux/);
    for (const invalid of ["00:11:22:33:44", "AA:BB:CC:DD:EE:GG", "00:11:22:33:44:55:66"]) {
      fireEvent.change(address, { target: { value: invalid } });
      expect(address).toHaveAttribute("aria-invalid", "true");
      expect(address).toHaveAccessibleDescription(/six hexadecimal pairs/);
      expect(connect).toBeDisabled();
    }
    await user.click(connect);
    expect(apiMock.connectDevice).not.toHaveBeenCalled();
    await user.clear(address);
    await user.type(address, " 02:1B:2C:3D:4E:5F ");
    expect(address).toHaveAttribute("aria-invalid", "false");
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: "enophone", discovery_device_id: "paired", allow_unqualified_device: false,
      mac_address: "02:1B:2C:3D:4E:5F",
    });
  });

  it("clears the Enophone address on descriptor change and omits it for discovery", async () => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [localBoard("enophone", "Enophone", 250, 4)] });
    apiMock.capabilities.mockResolvedValue([
      descriptor("enophone", "present", "first"), descriptor("enophone", "present", "second"),
    ]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Enophone/ }));
    const label = "Paired Bluetooth MAC address";
    await user.type(await screen.findByLabelText(label), "02:ab:cd:ef:23:45");
    expect(screen.getByRole("button", { name: "Connect Enophone" })).toBeEnabled();
    await user.selectOptions(screen.getByLabelText("Discovered device"), "second");
    expect(screen.getByLabelText(label)).toHaveValue("");
    await user.type(screen.getByLabelText(label), "   ");
    await user.click(screen.getByRole("button", { name: "Connect Enophone" }));
    expect(apiMock.connectDevice).toHaveBeenCalledTimes(1);
    expect(apiMock.connectDevice.mock.calls[0][0]).toStrictEqual({
      device_type: "enophone", discovery_device_id: "second", allow_unqualified_device: false,
    });
  });

  it.each([
    ["muse_s_bled", "Muse S via BLED112"],
    ["muse_2_bled", "Muse 2 via BLED112"],
  ])("requires the serial port and selects only the %s dongle", async (type, name) => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [localBoard(type, name, 256, 4)] });
    apiMock.capabilities.mockResolvedValue([
      descriptor("muse_2016_bled", "present", "other"),
      descriptor(type, "present", "selected"),
    ]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: label => label.startsWith(name) }));
    const connect = await screen.findByRole("button", { name: "Connect " + name });
    expect(screen.getByText(/Keep only the intended headset/)).toHaveTextContent("256 Hz and motion at 52 Hz");
    expect(screen.queryByLabelText(/MAC address/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Add montage row")).not.toBeInTheDocument();
    const port = screen.getByLabelText("BLED112 serial port");
    await user.type(port, "  ");
    expect(connect).toBeDisabled();
    await user.type(port, "/dev/ttyACM0 ");
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: type, discovery_device_id: "selected",
      serial_port: "/dev/ttyACM0", allow_unqualified_device: false,
    });
  });

  it.each([
    ["neuropawn_knight", "NeuroPawn Knight", 21],
    ["neuropawn_knight_imu", "NeuroPawn Knight IMU", 57],
  ] as const)("requires a USB serial port for %s and describes input activation", async (type, name, width) => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [localBoard(type, name, 125, 8)] });
    apiMock.capabilities.mockResolvedValue([descriptor(type, "present", "recorder")]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: label => label.startsWith(name) }));
    const connect = await screen.findByRole("button", { name: "Connect " + name });
    expect(screen.getByText(/enables all eight EEG inputs/)).toHaveTextContent(`${width}-byte packets at 125 Hz`);
    expect(screen.queryByLabelText(/MAC address/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Add montage row")).not.toBeInTheDocument();
    const port = screen.getByLabelText("Knight USB serial port");
    await user.type(port, "  ");
    expect(connect).toBeDisabled();
    await user.type(port, "COM9 ");
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: type, discovery_device_id: "recorder",
      serial_port: "COM9", allow_unqualified_device: false,
    });
  });

  it("keeps the Muse 2016 fixed EEG layout and confines the serial port to its BLED112 route", async () => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [
      localBoard("muse_2016", "Muse 2016", 256, 4),
      localBoard("muse_2016_bled", "Muse 2016 via BLED112", 256, 4),
    ] });
    apiMock.capabilities.mockResolvedValue([
      descriptor("muse_2016_bled", "present", "dongle"),
      descriptor("muse_2016", "present", "wireless"),
    ]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Muse 2016 via BLED112/ }));
    const connect = await screen.findByRole("button", { name: "Connect Muse 2016 via BLED112" });
    expect(screen.getByText(/TP9, AF7, AF8, TP10/)).toHaveTextContent("256 Hz and motion at 52 Hz");
    expect(screen.queryByText("Add montage row")).not.toBeInTheDocument();
    const port = screen.getByLabelText("BLED112 serial port");
    await user.type(port, "   ");
    expect(connect).toBeDisabled();
    await user.click(connect);
    expect(apiMock.connectDevice).not.toHaveBeenCalled();
    await user.type(port, "COM7 ");
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: "muse_2016_bled", discovery_device_id: "dongle",
      serial_port: "COM7", allow_unqualified_device: false,
    });
    await user.click(screen.getByRole("button", { name: /^Muse 2016(?! via)/ }));
    const native = await screen.findByRole("button", { name: "Connect Muse 2016" });
    expect(screen.getByText(/TP9, AF7, AF8, TP10/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/serial port/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Add montage row")).not.toBeInTheDocument();
    await user.click(native);
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: "muse_2016", discovery_device_id: "wireless", allow_unqualified_device: false,
    });
  });

  it.each([
    ["callibri_eeg", "EEG", 250],
    ["callibri_emg", "EMG", 1000],
    ["callibri_ecg", "ECG", 125],
  ] as const)("shows one fixed channel and selects only the matching %s descriptor", async (type, mode, rate) => {
    const name = `Callibri Yellow (${mode})`;
    apiMock.deviceCatalog.mockResolvedValue({
      devices: [localBoard(type, name, rate, mode === "EEG" ? 1 : 0)],
    });
    apiMock.capabilities.mockResolvedValue([
      descriptor(type === "callibri_eeg" ? "callibri_ecg" : "callibri_eeg", "present", "wrong"),
      descriptor(type, "present", "matching"),
    ]);
    apiMock.deviceStatus.mockResolvedValue({
      connections: { abc: { ...CONN, device_type: type, display_name: name } },
    });
    apiMock.deviceData.mockResolvedValue({ device_id: "abc", eeg_channels: [] });
    const user = userEvent.setup();
    render(<DevicesPage />);
    const card = await screen.findByRole("button", { name: /^Callibri Yellow/ });
    expect(card).toHaveTextContent(`${rate} Hz · 1 ${mode} channel`);
    expect(await screen.findByText(/^abc · 42 samples/)).not.toHaveTextContent("0 ch");
    await user.click(card);
    const connect = await screen.findByRole("button", { name: `Connect ${name}` });
    expect(screen.getByText(/Use one mode at a time/)).toHaveTextContent(`One ${mode} channel at ${rate} Hz`);
    expect(screen.queryByText("Add montage row")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/serial port/i)).not.toBeInTheDocument();
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: type, discovery_device_id: "matching", allow_unqualified_device: false,
    });
  });

  it("refuses a paired Explore when the catalogue omits its electrode rows", async () => {
    const type = "mentalab_explore_4";
    const name = "Mentalab Explore 4";
    const incomplete = { ...localBoard(type, name, 250, 4), eeg_channels: undefined };
    apiMock.deviceCatalog.mockResolvedValue({ devices: [incomplete] });
    apiMock.capabilities.mockResolvedValue([descriptor(type, "present", "one")]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: label => label.startsWith(name) }));
    const connect = await screen.findByRole("button", { name: `Connect ${name}` });
    await user.type(screen.getByLabelText("Paired Bluetooth MAC address"), "02:1B:2C:3D:4E:5F");
    expect(screen.getByText(/did not provide shared input rows/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Add montage row" })).toBeDisabled();
    expect(connect).toBeDisabled();
  });

  it.each([
    ["mentalab_explore_4", "Mentalab Explore 4", 4],
    ["mentalab_explore_8", "Mentalab Explore 8", 8],
    ["mentalab_explore_plus_8", "Mentalab Explore+ 8", 8],
    ["mentalab_explore_plus_32", "Mentalab Explore+ 32", 32],
  ] as const)("pairs %s with its own address and physical inputs", async (type, name, count) => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [localBoard(type, name, 250, count)] });
    apiMock.capabilities.mockResolvedValue([
      descriptor(type, "present", "one"), descriptor(type, "present", "two"),
    ]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: label => label.startsWith(name) }));
    const connect = await screen.findByRole("button", { name: `Connect ${name}` });
    const address = screen.getByLabelText("Paired Bluetooth MAC address");
    expect(screen.queryByLabelText(/serial port/i)).not.toBeInTheDocument();
    expect(connect).toBeDisabled();
    const mac = "02:1B:2C:3D:4E:5F";
    await user.type(address, "02:1B:2C:3D:4E:5G");
    expect(connect).toBeDisabled();
    expect(address).toHaveAttribute("aria-invalid", "true");
    await user.clear(address);
    await user.type(address, ` ${mac} `);
    await user.click(screen.getByRole("button", { name: "Add montage row" }));
    expect(screen.queryByLabelText("Preset 1")).not.toBeInTheDocument();
    const row = screen.getByLabelText("Physical row 1");
    await user.selectOptions(screen.getByLabelText("Modality 1"), "ecg");
    fireEvent.change(row, { target: { value: String(count + 1) } });
    expect(connect).toBeDisabled();
    fireEvent.change(row, { target: { value: String(count) } });
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: type, discovery_device_id: "one", allow_unqualified_device: false,
      mac_address: mac, brainflow_exg_montage: [{ preset: 0, row: count, modality: "ecg" }],
    });
    await user.selectOptions(screen.getByLabelText("Discovered device"), "two");
    expect(screen.getByLabelText("Paired Bluetooth MAC address")).toHaveValue("");
    expect(screen.queryByLabelText("Physical row 1")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Connect ${name}` })).toBeDisabled();
  });

  it("selects a native Ganglion by its exact BLE address without opening a dongle", async () => {
    const type = "openbci_ganglion_native";
    const name = "OpenBCI Ganglion (native BLE)";
    apiMock.deviceCatalog.mockResolvedValue({ devices: [localBoard(type, name, 200, 4)] });
    apiMock.capabilities.mockResolvedValue([
      descriptor(type, "present", "one"), descriptor(type, "present", "two"),
    ]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: label => label.startsWith(name) }));
    const connect = await screen.findByRole("button", { name: `Connect ${name}` });
    const address = screen.getByLabelText("Ganglion BLE MAC address");
    expect(address).toHaveAccessibleDescription(/firmware 3.*letter case/i);
    expect(screen.queryByLabelText(/serial port/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/classic Bluetooth/)).not.toBeInTheDocument();
    expect(connect).toBeDisabled();
    await user.type(address, "02:1B:2C:3D:4E:5G");
    expect(connect).toBeDisabled();
    const mac = "02:1b:2C:3d:4E:5f";
    await user.clear(address);
    await user.type(address, ` ${mac} `);
    await user.click(screen.getByRole("button", { name: "Add montage row" }));
    await user.type(screen.getByLabelText("Physical row 1"), "4");
    await user.selectOptions(screen.getByLabelText("Modality 1"), "eog");
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: type, discovery_device_id: "one", allow_unqualified_device: false,
      mac_address: mac, brainflow_exg_montage: [{ preset: 0, row: 4, modality: "eog" }],
    });
    await user.selectOptions(screen.getByLabelText("Discovered device"), "two");
    expect(screen.getByLabelText("Ganglion BLE MAC address")).toHaveValue("");
    expect(screen.queryByLabelText("Physical row 1")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Connect ${name}` })).toBeDisabled();
  });

  it.each([
    ["openbci_cyton", "OpenBCI Cyton", 8, 250],
    ["openbci_cyton_daisy", "OpenBCI Cyton+Daisy", 16, 125],
    ["openbci_ganglion", "OpenBCI Ganglion", 4, 200],
    ["freeeeg32", "FreeEEG32", 32, 512],
    ["freeeeg128", "FreeEEG128", 128, 256],
    ["ironbci_32", "IronBCI32", 32, 512],
  ] as const)("validates serial input and shared default-preset rows for %s", async (type, name, count, rate) => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [localBoard(type, name, rate, count)] });
    apiMock.capabilities.mockResolvedValue([
      descriptor(type, "present", "one"), descriptor(type, "present", "two"),
    ]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: (label) => label.startsWith(name) }));
    const connect = await screen.findByRole("button", { name: `Connect ${name}` });
    const port = screen.getByLabelText("Local serial port");
    await user.type(port, " ");
    expect(connect).toBeDisabled();
    const address = "AA:BB:CC:DD:EE:FF";
    const mac = screen.queryByLabelText(/Ganglion Bluetooth MAC/);
    if (type === "openbci_ganglion") {
      await user.type(mac!, ` ${address} `);
      expect(connect).toBeDisabled();
    } else expect(mac).toBeNull();
    await user.type(port, "/dev/ttyACM0 ");
    if (mac) {
      await user.type(mac, "G");
      expect(connect).toBeDisabled();
      await user.clear(mac);
      await user.type(mac, ` ${address} `);
    }
    expect(screen.getByText(/default to EEG/)).toHaveTextContent(`Assign up to ${Math.min(64, count)} inputs`);
    const add = screen.getByRole("button", { name: "Add montage row" });
    await user.click(add);
    expect(screen.queryByLabelText("Preset 1")).not.toBeInTheDocument();
    const first = screen.getByLabelText("Physical row 1");
    await user.type(first, "1");
    expect(connect).toBeDisabled();
    const modality = screen.getByLabelText("Modality 1");
    const signal = type.startsWith("openbci_") ? "eog" : "emg";
    if (signal === "emg") expect(within(modality).queryByRole("option", { name: "EOG" })).not.toBeInTheDocument();
    await user.selectOptions(modality, signal);
    await user.click(add);
    await user.selectOptions(screen.getByLabelText("Modality 2"), "ecg");
    const second = screen.getByLabelText("Physical row 2");
    for (const invalid of ["0", "1", "01", "1.5", String(count + 1)]) {
      fireEvent.change(second, { target: { value: invalid } });
      expect(connect).toBeDisabled();
    }
    await user.click(connect);
    expect(apiMock.connectDevice).not.toHaveBeenCalled();
    fireEvent.change(second, { target: { value: String(count) } });
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: type, discovery_device_id: "one", allow_unqualified_device: false,
      ...(mac && { mac_address: address }),
      serial_port: "/dev/ttyACM0",
      brainflow_exg_montage: [
        { preset: 0, row: 1, modality: signal },
        { preset: 0, row: count, modality: "ecg" },
      ],
    });
    await user.selectOptions(screen.getByLabelText("Discovered device"), "two");
    expect(screen.queryByLabelText("Physical row 1")).not.toBeInTheDocument();
    const nextPort = screen.getByLabelText("Local serial port");
    expect(nextPort).toHaveValue("");
    await user.type(nextPort, "COM6");
    await user.click(screen.getByRole("button", { name: `Connect ${name}` }));
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: type, discovery_device_id: "two", allow_unqualified_device: false, serial_port: "COM6",
    });
  });

  it("keeps a serial board unconnected while its catalogue entry names no input rows", async () => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [localBoard("freeeeg32", "FreeEEG32", 512, 0)] });
    apiMock.capabilities.mockResolvedValue([descriptor("freeeeg32", "present", "one")]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^FreeEEG32/ }));
    const connect = await screen.findByRole("button", { name: "Connect FreeEEG32" });
    await user.type(screen.getByLabelText("Local serial port"), "COM3");
    expect(screen.getByText(/did not provide shared input rows/)).toHaveTextContent("Refresh the catalogue");
    expect(screen.getByRole("button", { name: "Add montage row" })).toBeDisabled();
    expect(connect).toBeDisabled();
  });

  it("blocks the connection again when a shared row loses its signal choice", async () => {
    apiMock.deviceCatalog.mockResolvedValue({ devices: [localBoard("freeeeg32", "FreeEEG32", 512, 32)] });
    apiMock.capabilities.mockResolvedValue([descriptor("freeeeg32", "present", "one")]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^FreeEEG32/ }));
    const connect = await screen.findByRole("button", { name: "Connect FreeEEG32" });
    await user.type(screen.getByLabelText("Local serial port"), "COM3");
    await user.click(screen.getByRole("button", { name: "Add montage row" }));
    await user.type(screen.getByLabelText("Physical row 1"), "4");
    const modality = screen.getByLabelText("Modality 1");
    await user.selectOptions(modality, "emg");
    expect(connect).toBeEnabled();
    fireEvent.change(modality, { target: { value: "" } });
    expect(modality).toHaveDisplayValue("Choose a signal");
    expect(screen.getByText(/Choose EMG or ECG/)).toBeInTheDocument();
    expect(connect).toBeDisabled();
  });

  it("submits a valid BrainFlow montage only for the selected connection", async () => {
    apiMock.deviceCatalog.mockResolvedValue({
      devices: [{
        device_type: "custom_exg", category: "eeg", display_name: "Lab ExG",
        sample_rate: 250, eeg_channels: [1, 2], server_connectable: true,
        paths: [{
          transport: "brainflow_local", status: "adapter_implemented_unqualified",
          requirement: "Local BrainFlow installation.",
        }],
      }],
    });
    apiMock.capabilities.mockResolvedValue([
      descriptor("custom_exg", "present", "lab_a"),
      descriptor("custom_exg", "present", "lab_b"),
    ]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Lab ExG/ }));
    const connect = await screen.findByRole("button", { name: "Connect Lab ExG" });
    await user.click(screen.getByRole("button", { name: "Add montage row" }));
    expect(connect).toBeDisabled();
    await user.type(screen.getByLabelText("Physical row 1"), "1");
    await user.selectOptions(screen.getByLabelText("Modality 1"), "ecg");
    await user.click(screen.getByRole("button", { name: "Add montage row" }));
    await user.type(screen.getByLabelText("Physical row 2"), "1");
    expect(connect).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Preset 2"), "1");
    expect(connect).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Remove montage row 2" }));
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: "custom_exg",
      discovery_device_id: "lab_a",
      allow_unqualified_device: false,
      brainflow_exg_montage: [{ preset: 0, row: 1, modality: "ecg" }],
    });

    await user.selectOptions(screen.getByLabelText("Discovered device"), "lab_b");
    expect(screen.queryByLabelText("Physical row 1")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Connect Lab ExG" }));
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: "custom_exg",
      discovery_device_id: "lab_b",
      allow_unqualified_device: false,
    });
  });

  it("keeps montage assignments out of a discovered LSL connection", async () => {
    apiMock.deviceCatalog.mockResolvedValue({
      devices: [{
        device_type: "lsl_stream", category: "eeg", display_name: "Lab Streaming Layer",
        sample_rate: 250, eeg_channels: [], server_connectable: true,
        paths: [{
          transport: "lsl_local", status: "adapter_implemented_unqualified",
          requirement: "Local stream inlet.",
        }],
      }],
    });
    apiMock.capabilities.mockResolvedValue([descriptor("lsl_stream", "present", "local_lsl")]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Lab Streaming Layer/ }));
    const connect = await screen.findByRole("button", { name: "Connect Lab Streaming Layer" });
    expect(screen.queryByRole("group", { name: "ExG montage" })).not.toBeInTheDocument();
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: "lsl_stream",
      discovery_device_id: "local_lsl",
      allow_unqualified_device: false,
    });
    const outlet = screen.getByLabelText("EEG stream name (optional)");
    await user.type(outlet, "  Lab EEG A  ");
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenLastCalledWith({
      device_type: "lsl_stream", discovery_device_id: "local_lsl",
      allow_unqualified_device: false, lsl_stream_name: "Lab EEG A",
    });
  });

  it("scopes the required Shimmer Bluetooth serial port to one discovered device", async () => {
    const type = "shimmer3_gsr_plus";
    apiMock.deviceCatalog.mockResolvedValue({
      devices: [{
        device_type: type, category: "biofeedback", display_name: "Shimmer3 GSR+",
        sample_rate: 512, eeg_channels: [], server_connectable: true,
        paths: [{
          transport: "brainflow_local", status: "adapter_implemented_unqualified",
          requirement: "Paired serial port.",
        }],
      }],
    });
    apiMock.capabilities.mockResolvedValue([
      descriptor(type, "present", "wrist_a"), descriptor(type, "present", "wrist_b"),
    ]);
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Shimmer3/ }));
    const port = await screen.findByLabelText("Shimmer3 Bluetooth serial port");
    const connect = screen.getByRole("button", { name: "Connect Shimmer3 GSR+" });
    expect(screen.queryByRole("group", { name: "ExG montage" })).not.toBeInTheDocument();
    await user.type(port, "  ");
    expect(connect).toBeDisabled();
    await user.type(port, "/dev/rfcomm0 ");
    await user.click(connect);
    expect(apiMock.connectDevice).toHaveBeenCalledWith({
      device_type: type, discovery_device_id: "wrist_a",
      allow_unqualified_device: false, serial_port: "/dev/rfcomm0",
    });
    await user.selectOptions(screen.getByLabelText("Discovered device"), "wrist_b");
    expect(screen.getByLabelText("Shimmer3 Bluetooth serial port")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Connect Shimmer3 GSR+" })).toBeDisabled();
  });

  it.each([new Error("Capability store offline"), "offline"])(
    "surfaces a discovered-device load failure: %s",
    async (failure) => {
      apiMock.capabilities.mockRejectedValue(failure);
      const user = userEvent.setup();
      render(<DevicesPage />);
      await user.click(await screen.findByRole("button", { name: /^Muse 2/ }));
      expect(
        await screen.findByText(failure instanceof Error ? failure.message : "Could not load discovered devices"),
      ).toBeInTheDocument();
    },
  );

  it("ignores a discovered-device failure that arrives after the selection changed", async () => {
    let reject!: (reason: unknown) => void;
    apiMock.capabilities.mockImplementation(() => new Promise((_done, fail) => { reject = fail; }));
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Muse 2/ }));
    await user.click(screen.getByRole("button", { name: /Synthetic EEG/ }));
    reject(new Error("late failure"));
    await waitFor(() => expect(screen.getByRole("button", { name: /Connect Synthetic EEG/ })).toBeInTheDocument());
    expect(screen.queryByText("late failure")).not.toBeInTheDocument();
  });

  it("ignores a discovered-device response that arrives after the selection changed", async () => {
    let resolve!: (value: unknown) => void;
    apiMock.capabilities.mockImplementation(() => new Promise((done) => { resolve = done; }));
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Muse 2/ }));
    await user.click(screen.getByRole("button", { name: /Synthetic EEG/ }));
    resolve([descriptor("muse_2", "present", "device_a")]);
    await waitFor(() => expect(screen.getByRole("button", { name: /Connect Synthetic EEG/ })).toBeInTheDocument());
    expect(screen.queryByLabelText("Discovered device")).not.toBeInTheDocument();
  });

  it("disconnects a connected device and returns to the empty state", async () => {
    apiMock.deviceStatus
      .mockResolvedValueOnce({ connections: { abc: CONN } })
      .mockResolvedValue({ connections: {} });
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(apiMock.disconnectDevice).toHaveBeenCalledWith("abc");
    expect(await screen.findByText("No devices connected.")).toBeInTheDocument();
  });

  it("keeps the shown frame until its own device is disconnected", async () => {
    const other = { ...CONN, display_name: "Second headset" };
    apiMock.deviceStatus
      .mockResolvedValueOnce({ connections: { abc: CONN, other } })
      .mockResolvedValueOnce({ connections: { abc: CONN } })
      .mockResolvedValue({ connections: {} });
    apiMock.deviceData.mockResolvedValue({ timestamp: 1, eeg_channels: [[1], [2]], device_id: "abc" });
    const user = userEvent.setup();
    render(<DevicesPage />);
    expect(await screen.findByText(/2 ch simulated/)).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Disconnect" })[1]);
    expect(apiMock.disconnectDevice).toHaveBeenLastCalledWith("other");
    await waitFor(() => expect(apiMock.deviceStatus).toHaveBeenCalledTimes(2));
    expect(screen.getByText(/2 ch simulated/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(apiMock.disconnectDevice).toHaveBeenLastCalledWith("abc");
    expect(await screen.findByText("No devices connected.")).toBeInTheDocument();
    expect(screen.queryByText(/2 ch simulated/)).toBeNull();
  });

  it("omits the live channel count when the frame has no channels", async () => {
    apiMock.deviceStatus.mockResolvedValue({ connections: { abc: CONN } });
    apiMock.deviceData.mockResolvedValue({
      timestamp: 1,
      eeg_channels: null,
      device_id: "abc",
    });
    render(<DevicesPage />);
    expect(await screen.findByText(/^abc · 42 samples/)).toBeInTheDocument();
    expect(screen.queryByText(/ch live/)).not.toBeInTheDocument();
  });

  it("surfaces a catalogue load failure", async () => {
    apiMock.deviceCatalog.mockRejectedValueOnce(new Error("catalogue down"));
    await act(async () => {
      render(<DevicesPage />);
    });
    expect(apiMock.deviceCatalog).toHaveBeenCalledOnce();
    expect(screen.getByText("catalogue down")).toBeInTheDocument();
  });

  it("surfaces a connect failure", async () => {
    apiMock.connectDevice.mockRejectedValueOnce(new Error("no hardware"));
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /Synthetic EEG/ }));
    await user.click(screen.getByRole("button", { name: /Connect Synthetic EEG/ }));
    expect(await screen.findByText("no hardware")).toBeInTheDocument();
  });

  it("surfaces a disconnect failure", async () => {
    apiMock.deviceStatus.mockResolvedValue({ connections: { abc: CONN } });
    apiMock.disconnectDevice.mockRejectedValueOnce(new Error("still busy"));
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("still busy")).toBeInTheDocument();
  });

  it("falls back to generic messages when failures are not Errors", async () => {
    apiMock.deviceCatalog.mockRejectedValueOnce("x");
    const { unmount } = render(<DevicesPage />);
    expect(await screen.findByText("Could not load devices")).toBeInTheDocument();
    unmount();

    apiMock.connectDevice.mockRejectedValueOnce("x");
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /Synthetic EEG/ }));
    await user.click(screen.getByRole("button", { name: /Connect Synthetic EEG/ }));
    expect(await screen.findByText("Could not connect")).toBeInTheDocument();
  });

  it("falls back to a generic message when a disconnect throws a non-Error", async () => {
    apiMock.deviceStatus.mockResolvedValue({ connections: { abc: CONN } });
    apiMock.disconnectDevice.mockRejectedValueOnce("x");
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Could not disconnect")).toBeInTheDocument();
  });

  it.each([
    ["muse_2", false, false, "live"],
    ["synthetic_eeg", false, false, "simulated"],
    ["muse_2", true, false, "simulated"],
    ["muse_2", false, true, "simulated"],
  ] as const)("labels %s with connection simulation %s and frame simulation %s", async (
    device_type, simulated, replay, expected,
  ) => {
    const connection = { ...CONN, device_type, simulated, display_name: "Selected EEG" };
    apiMock.deviceStatus.mockResolvedValue({ connections: { abc: connection } });
    apiMock.deviceData.mockResolvedValue({
      timestamp: 1,
      eeg_channels: [[0.1], [0.2], [0.3], [0.4]],
      sample_rate: 256,
      device_id: "abc",
      frame: { source: { simulated: replay } },
    });
    render(<DevicesPage />);
    expect(await screen.findByText(`abc · 42 samples · 4 ch ${expected}`)).toBeInTheDocument();
    const marker = screen.getByRole("button", { name: /^Scalp EEG —/ });
    expect(marker).toHaveAttribute("data-live-state", expected);
  });

  it("ignores empty EEG rows and keeps a replay separate from a second connection", async () => {
    const muse = { ...CONN, device_type: "muse_2", display_name: "Muse 2", samples_received: 1 };
    apiMock.deviceStatus.mockResolvedValue({
      connections: { a: muse, b: { ...muse, simulated: true }, c: muse },
    });
    apiMock.deviceData.mockResolvedValue({
      timestamp: 1, device_id: "a", eeg_channels: [[], [NaN], [0]], frame: { source: { simulated: true } },
    });
    render(<DevicesPage />);
    expect(await screen.findByText("a · 1 sample · 1 ch simulated")).toBeInTheDocument();
    expect(screen.getByText("b · 1 sample · simulated")).toBeInTheDocument();
    expect(screen.getByText("c · 1 sample")).toBeInTheDocument();
    expect(screen.queryByText(/ch live/)).not.toBeInTheDocument();
  });

  it("polls for fresh status while a device is connected", async () => {
    vi.useFakeTimers();
    try {
      apiMock.deviceStatus.mockResolvedValue({ connections: { abc: CONN } });
      render(<DevicesPage />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(apiMock.deviceStatus).toHaveBeenCalled();
      const before = apiMock.deviceStatus.mock.calls.length;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600);
      });
      expect(apiMock.deviceStatus.mock.calls.length).toBeGreaterThan(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores a transient poll failure", async () => {
    apiMock.deviceStatus
      .mockResolvedValueOnce({ connections: { abc: CONN } })
      .mockRejectedValue(new Error("blip"));
    render(<DevicesPage />);
    expect(await screen.findByText(/^abc · 42 samples/)).toBeInTheDocument();
    // The rejected refresh must not surface an error banner.
    await waitFor(() => expect(screen.queryByText("blip")).not.toBeInTheDocument());
  });

  it("discards a slow in-flight poll that resolves after disconnect", async () => {
    vi.useFakeTimers();
    try {
      let resolveSlowPoll!: (value: { connections: Record<string, DeviceConnection> }) => void;
      const slowPoll = new Promise<{ connections: Record<string, DeviceConnection> }>((resolve) => {
        resolveSlowPoll = resolve;
      });
      apiMock.deviceStatus
        .mockResolvedValueOnce({ connections: { abc: CONN } })
        .mockReturnValueOnce(slowPoll)
        .mockResolvedValue({ connections: {} });

      render(<DevicesPage />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByText(/^abc · 42 samples/)).toBeInTheDocument();

      // Trigger the periodic poll, leaving its deviceStatus request in flight.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600);
      });
      expect(apiMock.deviceStatus).toHaveBeenCalledTimes(2);

      // Disconnect completes and refreshes to empty connections before the old poll resolves.
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByText("No devices connected.")).toBeInTheDocument();

      // Stale poll resolves with the old connection and must be ignored.
      await act(async () => {
        resolveSlowPoll({ connections: { abc: CONN } });
        await slowPoll;
      });
      expect(screen.getByText("No devices connected.")).toBeInTheDocument();
      expect(screen.queryByText(/^abc · 42 samples/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("discards stale catalogue loads, rejections, and in-flight connect/disconnect mutations on account switch", async () => {
    let resolveFirstCatalog!: (value: typeof CATALOG) => void;
    const firstCatalog = new Promise<typeof CATALOG>((resolve) => {
      resolveFirstCatalog = resolve;
    });
    const secondCatalog = {
      devices: [CATALOG.devices[0]],
    };
    apiMock.deviceCatalog
      .mockReturnValueOnce(firstCatalog)
      .mockResolvedValueOnce(secondCatalog);

    const { rerender } = render(<DevicesPage />);
    authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
    rerender(<DevicesPage />);
    expect(await screen.findByRole("button", { name: /Synthetic EEG/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Polar H10/ })).not.toBeInTheDocument();

    resolveFirstCatalog(CATALOG);
    await Promise.resolve();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /^Polar H10/ })).not.toBeInTheDocument(),
    );

    // Stale catalogue rejection on account switch
    let rejectOldCatalog!: (reason?: unknown) => void;
    const oldCatalogFail = new Promise<typeof CATALOG>((_resolve, reject) => {
      rejectOldCatalog = reject;
    });
    apiMock.deviceCatalog
      .mockReturnValueOnce(oldCatalogFail)
      .mockResolvedValueOnce(CATALOG);
    authState.user = { id: "3", email: "third@b.c", display_name: "Third" };
    rerender(<DevicesPage />);
    authState.user = { id: "4", email: "fourth@b.c", display_name: "Fourth" };
    rerender(<DevicesPage />);
    expect(await screen.findByRole("button", { name: /^Polar H10/ })).toBeInTheDocument();
    rejectOldCatalog(new Error("stale catalog failure"));
    await Promise.resolve();
    await waitFor(() =>
      expect(screen.queryByText("stale catalog failure")).not.toBeInTheDocument(),
    );

    // In-flight connect resolution and rejection discarded on account switch
    let resolveConnect!: (value: unknown) => void;
    apiMock.connectDevice.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveConnect = resolve;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Synthetic EEG/ }));
    fireEvent.click(screen.getByRole("button", { name: /Connect Synthetic EEG/ }));
    authState.user = { id: "5", email: "fifth@b.c", display_name: "Fifth" };
    rerender(<DevicesPage />);
    expect(screen.queryByLabelText("Dominant frequency")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /^Synthetic EEG/ }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Connect Synthetic EEG/ })).toBeEnabled(),
    );
    const statusCallsBefore = apiMock.deviceStatus.mock.calls.length;
    resolveConnect({ device_id: "stale", device_type: "synthetic_eeg", status: "connected" });
    await Promise.resolve();
    expect(apiMock.deviceStatus.mock.calls.length).toBe(statusCallsBefore);

    let rejectConnect!: (reason?: unknown) => void;
    apiMock.connectDevice.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectConnect = reject;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Connect Synthetic EEG/ }));
    authState.user = { id: "6", email: "sixth@b.c", display_name: "Sixth" };
    rerender(<DevicesPage />);
    expect(screen.queryByLabelText("Dominant frequency")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /^Synthetic EEG/ }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Connect Synthetic EEG/ })).toBeEnabled(),
    );
    rejectConnect(new Error("stale connect error"));
    await Promise.resolve();
    await waitFor(() =>
      expect(screen.queryByText("stale connect error")).not.toBeInTheDocument(),
    );

    // In-flight disconnect resolution and rejection discarded on account switch
    apiMock.deviceStatus.mockResolvedValue({ connections: { abc: CONN } });
    authState.user = { id: "7", email: "seventh@b.c", display_name: "Seventh" };
    rerender(<DevicesPage />);
    expect(await screen.findByRole("button", { name: "Disconnect" })).toBeInTheDocument();

    let resolveDisconnect!: (value: unknown) => void;
    apiMock.disconnectDevice.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDisconnect = resolve;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    authState.user = { id: "8", email: "eighth@b.c", display_name: "Eighth" };
    rerender(<DevicesPage />);
    await waitFor(() => expect(apiMock.deviceCatalog).toHaveBeenCalledTimes(8));
    await screen.findByRole("button", { name: "Disconnect" });
    const statusBeforeDisc = apiMock.deviceStatus.mock.calls.length;
    resolveDisconnect({ status: "disconnected" });
    await Promise.resolve();
    expect(apiMock.deviceStatus.mock.calls.length).toBe(statusBeforeDisc);

    let rejectDisconnect!: (reason?: unknown) => void;
    apiMock.disconnectDevice.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectDisconnect = reject;
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    authState.user = { id: "9", email: "ninth@b.c", display_name: "Ninth" };
    rerender(<DevicesPage />);
    await waitFor(() => expect(apiMock.deviceCatalog).toHaveBeenCalledTimes(9));
    rejectDisconnect(new Error("stale disconnect error"));
    await Promise.resolve();
    await waitFor(() =>
      expect(screen.queryByText("stale disconnect error")).not.toBeInTheDocument(),
    );
  });

  it("refreshes discovered physical capabilities when switching accounts", async () => {
    apiMock.capabilities
      .mockResolvedValueOnce([descriptor("muse_2", "present", "dev_a", "Account A Muse")])
      .mockResolvedValueOnce([descriptor("muse_2", "present", "dev_b", "Account B Muse")]);
    const user = userEvent.setup();
    const { rerender } = render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /^Muse 2/ }));
    expect(await screen.findByRole("option", { name: "Account A Muse (present)" })).toBeInTheDocument();

    authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
    rerender(<DevicesPage />);
    expect(screen.queryByText("Account A Muse (present)")).toBeNull();
    await user.click(await screen.findByRole("button", { name: /^Muse 2/ }));
    expect(await screen.findByRole("option", { name: "Account B Muse (present)" })).toBeInTheDocument();
  });

  it("renders the live sensory body map and lets the inspector focus a catalogued device", async () => {
    apiMock.deviceStatus.mockResolvedValue({ connections: { abc: CONN } });
    apiMock.deviceData.mockResolvedValue({
      device_id: "abc",
      timestamp: 10,
      eeg_channels: [[1], [2], [3], [4]],
    });
    const user = userEvent.setup();
    render(<DevicesPage />);

    expect(await screen.findByRole("region", { name: "Sensory body map" })).toBeInTheDocument();
    const scalpMarker = await screen.findByRole("button", {
      name: /Scalp EEG — Measures — Adapter ready · hardware unverified — Simulated stream/,
    });
    expect(scalpMarker).toHaveAttribute("data-live-state", "simulated");
    expect(scalpMarker).toHaveAttribute("data-status", "adapter_implemented_unqualified");

    const search = screen.getByRole("searchbox", { name: "Search devices" });
    await user.type(search, "polar");
    expect(screen.queryByRole("button", { name: /^Muse 2/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Focus muse_2 in catalogue" }));
    expect(search).toHaveValue("");
    const model = screen.getByRole("button", { name: /^Muse 2/ });
    expect(model).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(model).toHaveFocus());
    await user.type(search, "polar");
    expect(screen.queryByRole("region", { name: "Details for Muse 2" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("button", { name: /^Muse 2/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps sensory body map statuses unconfirmed while catalogue loads and when loading fails", async () => {
    let rejectCatalog!: (reason?: unknown) => void;
    apiMock.deviceCatalog.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectCatalog = reject;
      }),
    );

    render(<DevicesPage />);

    expect(
      await screen.findByText(/Device catalogue loading — integration statuses remain unconfirmed/),
    ).toBeInTheDocument();
    const loadingScalp = screen.getByRole("button", {
      name: /Scalp EEG — Measures — Catalogue not loaded — status unknown — Idle/,
    });
    expect(loadingScalp).toHaveAttribute("data-status", "catalog_unconfirmed");
    expect(screen.queryByText(/Adapter ready · hardware unverified/)).not.toBeInTheDocument();

    rejectCatalog(new Error("Could not load devices"));

    expect(await screen.findByText("Could not load devices")).toBeInTheDocument();
    expect(
      screen.getByText(/Device catalogue unavailable — integration statuses remain unconfirmed/),
    ).toBeInTheDocument();
    const failedScalp = screen.getByRole("button", {
      name: /Scalp EEG — Measures — Catalogue unavailable — status unknown — Idle/,
    });
    expect(failedScalp).toHaveAttribute("data-status", "catalog_unconfirmed");
    expect(screen.queryByText(/Adapter ready · hardware unverified/)).not.toBeInTheDocument();
  });
});

it("visits multiple Muse sites and returns focus without choosing a new connection", async () => {
  const user = userEvent.setup();
  render(<DevicesPage />);
  const card = await screen.findByRole("group", { name: "Map sites for Muse 2" });
  const origin = within(card).getByRole("button", { name: "Head Motion IMU" });
  await user.click(origin);
  const explorer = await screen.findByRole("group", { name: "Explore Muse 2" });
  await waitFor(() => expect(explorer).toHaveFocus());
  expect(within(explorer).getByRole("button", { name: "Head Motion IMU" })).toHaveAttribute("aria-pressed", "true");
  await user.click(within(explorer).getByRole("button", { name: "Scalp EEG" }));
  expect(screen.getAllByRole("button", { name: /This site/ })).toHaveLength(2);
  await user.click(within(explorer).getByRole("button", { name: "Back to device" }));
  expect(origin).toHaveFocus();
  expect(screen.getByRole("button", { name: /^Muse 2/ })).toHaveAttribute("aria-pressed", "false");

  await user.click(origin);
  expect(screen.getByRole("button", { name: "Back to device" })).toBeInTheDocument();
  await user.type(screen.getByRole("searchbox", { name: "Search devices" }), "polar");
  expect(origin).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Back to device" })).not.toBeInTheDocument();
});

it("keeps independent sensor markers until each signal expires during a poll failure", async () => {
  vi.useFakeTimers();
  try {
    const eeg = { channels: 4, simulated: true, remaining_ms: 2400 };
    const eda = { channels: 1, simulated: false, remaining_ms: 900 };
    apiMock.deviceStatus.mockResolvedValueOnce({ connections: {
      slow: { ...CONN, device_type: "muse_2", display_name: "Headset", recent_signals: { eeg } },
      fast: { ...CONN, device_type: "shimmer3_gsr_plus", display_name: "Wrist", recent_signals: { eda } },
    } }).mockRejectedValue(new Error("offline"));
    render(<DevicesPage />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByText("slow · 42 samples · 4 ch simulated")).toBeInTheDocument();
    const marker = (name: RegExp) => screen.getByRole("button", { name });
    expect(marker(/^Scalp EEG —/)).toHaveAttribute("data-live-state", "simulated");
    expect(marker(/^Skin Temp, EDA & Wrist PPG.*Measures.*Live$/)).toHaveAttribute("data-live-state", "live");
    expect(apiMock.deviceData).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.queryByRole("button", { name: /^Skin Temp, EDA & Wrist PPG.*Measures.*Live$/ })).toBeNull();
    expect(marker(/^Scalp EEG —/)).toHaveAttribute("data-live-state", "simulated");
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
    expect(apiMock.deviceStatus).toHaveBeenCalledTimes(2);
    expect(marker(/^Scalp EEG —/)).toHaveAttribute("data-live-state", "idle");
    expect(screen.getByText("slow · 42 samples")).toBeInTheDocument();
    expect(screen.getByText("fast · 42 samples")).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

it("never requests a legacy frame for a status response from a previous account", async () => {
  let deliver!: (status: { connections: Record<string, DeviceConnection> }) => void;
  const pending = new Promise<{ connections: Record<string, DeviceConnection> }>(resolve => {
    deliver = resolve;
  });
  apiMock.deviceStatus.mockReturnValueOnce(pending);
  const { rerender } = render(<DevicesPage />);
  await waitFor(() => expect(apiMock.deviceStatus).toHaveBeenCalledTimes(1));
  authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
  rerender(<DevicesPage />);
  await waitFor(() => expect(apiMock.deviceStatus).toHaveBeenCalledTimes(2));
  await act(async () => {
    deliver({ connections: { old: CONN } });
    await pending;
  });
  expect(apiMock.deviceData).not.toHaveBeenCalled();
  expect(screen.getByText("No devices connected.")).toBeInTheDocument();
});

it("keeps a confirmed disconnect through a failed refresh and a sibling expiry", async () => {
  vi.useFakeTimers();
  try {
    const eeg = { channels: 4, simulated: true, remaining_ms: 4000 };
    const first = { ...CONN, recent_signals: { eeg } };
    const second = { ...CONN, recent_signals: { eeg: { ...eeg, remaining_ms: 900 } } };
    apiMock.deviceStatus.mockResolvedValueOnce({ connections: { first, second } })
      .mockRejectedValue(new Error("offline"));
    render(<DevicesPage />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Disconnect" })[0]);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(apiMock.disconnectDevice).toHaveBeenCalledWith("first");
    expect(screen.queryByText(/^first ·/)).toBeNull();
    expect(screen.getByText("second · 42 samples · 4 ch simulated")).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.queryByText(/^first ·/)).toBeNull();
    expect(screen.getByText("second · 42 samples · simulated")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Scalp EEG —/ })).toHaveAttribute("data-live-state", "idle");
  } finally {
    vi.useRealTimers();
  }
});

it("shows and expires summaries while the raw pulse frame is pending", async () => {
  vi.useFakeTimers();
  try {
    const rr = { channels: 1, simulated: true, remaining_ms: 900 };
    const heart = { ...CONN, device_type: "synthetic_hr", recent_signals: { rr } };
    apiMock.deviceStatus.mockResolvedValue({ connections: { heart } });
    let resolve!: () => void;
    apiMock.deviceData.mockReturnValue(new Promise(done => {
      resolve = () => done({ device_id: "heart", timestamp: Date.now() / 1000, hr_rr_ms: 820 });
    }));
    render(<DevicesPage />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(apiMock.deviceData).toHaveBeenCalledTimes(1);
    const marker = () => screen.getByRole("button", { name: /^Bluetooth Heart Rate —/ });
    expect(marker()).toHaveAttribute("data-live-state", "simulated");
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(marker()).toHaveAttribute("data-live-state", "idle");
    await act(async () => { resolve(); });
    expect(marker()).toHaveAttribute("data-live-state", "idle");
  } finally {
    vi.useRealTimers();
  }
});

it("keeps the 3D pulse frame available without losing summary markers on frame failure", async () => {
  const rr = { channels: 1, simulated: true, remaining_ms: 4000 };
  const heart = { ...CONN, device_type: "synthetic_hr", recent_signals: { rr } };
  apiMock.deviceStatus.mockResolvedValue({ connections: { heart } });
  apiMock.deviceData.mockRejectedValue(new Error("frame unavailable"));
  render(<DevicesPage />);
  await waitFor(() => expect(apiMock.deviceData).toHaveBeenCalled());
  expect(await screen.findByText("heart · 42 samples · simulated")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Bluetooth Heart Rate —/ }))
    .toHaveAttribute("data-live-state", "simulated");
});
