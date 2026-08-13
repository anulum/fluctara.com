// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the device-manager screen
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeviceConnection } from "@/lib/api";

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

const CATALOG = {
  devices: [
    { device_type: "synthetic_eeg", category: "eeg", display_name: "Synthetic EEG", sample_rate: 256, eeg_channels: [0, 1, 2, 3] },
    { device_type: "synthetic_hr", category: "hr", display_name: "Synthetic HR", sample_rate: 1, eeg_channels: [] },
    { device_type: "muse_2", category: "eeg", display_name: "Muse 2", sample_rate: 256, eeg_channels: [0, 1, 2, 3] },
  ],
};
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
  apiMock.connectDevice.mockReset().mockResolvedValue({
    device_id: "abc",
    device_type: "synthetic_eeg",
    status: "connected",
  });
  apiMock.disconnectDevice.mockReset().mockResolvedValue({ status: "disconnected" });
});
afterEach(() => cleanup());

describe("DevicesPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<DevicesPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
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
    expect(screen.getByRole("button", { name: /Muse 2/ })).toBeInTheDocument();
    expect(screen.getByText("No devices connected.")).toBeInTheDocument();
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
    expect(await screen.findByText(/42 samples/)).toBeInTheDocument();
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

  it("offers no config for real hardware", async () => {
    const user = userEvent.setup();
    render(<DevicesPage />);
    await user.click(await screen.findByRole("button", { name: /Muse 2/ }));
    expect(screen.queryByLabelText("Dominant frequency")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Connect Muse 2/ })).toBeInTheDocument();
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

  it("omits the live channel count when the frame has no channels", async () => {
    apiMock.deviceStatus.mockResolvedValue({ connections: { abc: CONN } });
    apiMock.deviceData.mockResolvedValue({
      timestamp: 1,
      eeg_channels: null,
      device_id: "abc",
    });
    render(<DevicesPage />);
    expect(await screen.findByText(/42 samples/)).toBeInTheDocument();
    expect(screen.queryByText(/ch live/)).not.toBeInTheDocument();
  });

  it("surfaces a catalogue load failure", async () => {
    apiMock.deviceCatalog.mockRejectedValueOnce(new Error("catalogue down"));
    render(<DevicesPage />);
    expect(await screen.findByText("catalogue down")).toBeInTheDocument();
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

  it("shows the live channel count when a data frame matches the device", async () => {
    apiMock.deviceStatus.mockResolvedValue({ connections: { abc: CONN } });
    apiMock.deviceData.mockResolvedValue({
      timestamp: 1,
      eeg_channels: [0.1, 0.2, 0.3, 0.4],
      sample_rate: 256,
      device_id: "abc",
    });
    render(<DevicesPage />);
    expect(await screen.findByText(/4 ch live/)).toBeInTheDocument();
  });

  it("polls for fresh status while a device is connected", async () => {
    vi.useFakeTimers();
    try {
      apiMock.deviceStatus.mockResolvedValue({ connections: { abc: CONN } });
      render(<DevicesPage />);
      await vi.waitFor(() => expect(apiMock.deviceStatus).toHaveBeenCalled());
      const before = apiMock.deviceStatus.mock.calls.length;
      await vi.advanceTimersByTimeAsync(1600);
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
    expect(await screen.findByText(/42 samples/)).toBeInTheDocument();
    // The rejected refresh must not surface an error banner.
    await waitFor(() => expect(screen.queryByText("blip")).not.toBeInTheDocument());
  });
});
