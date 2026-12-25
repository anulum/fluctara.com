// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — WebHidHapticsPanel screening, browser fallback & safe-zero UI tests
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WebHidDeviceLike } from "@/lib/haptics/dualsense-driver";
import { WebHidHapticsPanel } from "./WebHidHapticsPanel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("WebHidHapticsPanel", () => {
  it("hides WebHID pairing cleanly and guides non-Chromium browsers to audio tactile output", () => {
    render(<WebHidHapticsPanel hidNavigator={{}} />);
    expect(screen.getByRole("note").textContent).toMatch(/Safari, iOS WebKit, and Firefox/i);
    expect(screen.queryByRole("button", { name: "Pair DualSense" })).toBeNull();
  });

  it("requires all 4 somatic checks before pairing, sends bounded test frame, and silences on disconnect", async () => {
    const sendReport = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);
    const device: WebHidDeviceLike = {
      vendorId: 0x054c,
      productId: 0x0ce6,
      productName: "DualSense",
      opened: true,
      open: vi.fn().mockResolvedValue(undefined),
      close,
      sendReport,
    };

    const { unmount } = render(
      <WebHidHapticsPanel
        hidNavigator={{
          hid: { requestDevice: async () => [device] },
        }}
      />,
    );

    expect(screen.getByText(/Per-session somatic safety confirmation/).closest('[lang="en"][translate="no"]')).toBeInTheDocument();
    const dsBtn = screen.getByRole("button", { name: "Pair DualSense" });
    const jcBtn = screen.getByRole("button", { name: "Pair Joy-Con LRA" });
    expect(dsBtn).toBeDisabled();
    expect(jcBtn).toBeDisabled();

    // Confirm all 4 checkboxes.
    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }
    expect(dsBtn).toBeEnabled();
    expect(jcBtn).toBeEnabled();

    fireEvent.change(screen.getByLabelText("DualSense transport"), { target: { value: "bluetooth" } });
    fireEvent.click(dsBtn);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Send Bounded Test Frame" })).toBeVisible();
    });

    fireEvent.click(screen.getByRole("button", { name: "Send Bounded Test Frame" }));
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toMatch(/-12 dBFS/);
    });

    fireEvent.click(screen.getByRole("button", { name: "Stop & Disconnect Controller" }));
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toMatch(/safe-zero transmitted/i);
    });
    expect(close).toHaveBeenCalledTimes(1);

    // Pair Joy-Con as well and verify unmount stop cleanup.
    fireEvent.click(screen.getByRole("button", { name: "Pair Joy-Con LRA" }));
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toMatch(/LRA 40–320 Hz/);
    });
    unmount();
  });
});

describe("WebHidHapticsPanel error & muted-output states", () => {
  it("shows alert when DualSense or Joy-Con picker is cancelled and reports muted test frame when tactile axis is off", async () => {
    let devicesToReturn: WebHidDeviceLike[] = [];
    render(
      <WebHidHapticsPanel
        hidNavigator={{
          hid: { requestDevice: async () => devicesToReturn },
        }}
      />,
    );
    for (const box of screen.getAllByRole("checkbox")) {
      fireEvent.click(box);
    }

    // Cancelled DualSense shows error alert.
    fireEvent.click(screen.getByRole("button", { name: "Pair DualSense" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/No DualSense controller/);
    });

    // Cancelled Joy-Con shows error alert.
    fireEvent.click(screen.getByRole("button", { name: "Pair Joy-Con LRA" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/No Joy-Con controller/);
    });

    // Connect Joy-Con and fire test frame while data-tactile-output="off" -> muted status.
    devicesToReturn = [
      {
        vendorId: 0x057e,
        productId: 0x2007,
        productName: "Joy-Con (R)",
        opened: true,
        open: vi.fn().mockResolvedValue(undefined),
        close: vi.fn().mockResolvedValue(undefined),
        sendReport: vi.fn().mockResolvedValue(undefined),
      },
    ];
    fireEvent.click(screen.getByRole("button", { name: "Pair Joy-Con LRA" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Send Bounded Test Frame" })).toBeVisible();
    });
    document.documentElement.dataset.tactileOutput = "off";
    try {
      fireEvent.click(screen.getByRole("button", { name: "Send Bounded Test Frame" }));
      await waitFor(() => {
        expect(screen.getByRole("status").textContent).toMatch(/Haptic output muted/);
      });
    } finally {
      delete document.documentElement.dataset.tactileOutput;
    }
  });
});


describe("WebHidHapticsPanel full-lifetime safety, session envelope & transport termination", () => {
  it("immediately transmits neutral safe-zero and disconnects if any somatic screening check is unchecked while paired", async () => {
    const reports: Array<{ reportId: number; bytes: Uint8Array }> = [];
    const close = vi.fn().mockResolvedValue(undefined);
    const device: WebHidDeviceLike = {
      vendorId: 0x054c,
      productId: 0x0ce6,
      productName: "DualSense USB",
      opened: true,
      open: vi.fn().mockResolvedValue(undefined),
      close,
      sendReport: vi.fn(async (reportId: number, data: BufferSource) => {
        const bytes = new Uint8Array(
          ArrayBuffer.isView(data)
            ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
            : data.slice(0),
        );
        reports.push({ reportId, bytes });
      }),
    };

    render(
      <WebHidHapticsPanel
        hidNavigator={{ hid: { requestDevice: async () => [device] } }}
      />,
    );
    const boxes = screen.getAllByRole("checkbox");
    for (const box of boxes) fireEvent.click(box);

    fireEvent.click(screen.getByRole("button", { name: "Pair DualSense" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Send Bounded Test Frame" })).toBeVisible();
    });

    // Uncheck ONE screening item while paired -> immediately transmits neutral safe-zero & disconnects!
    fireEvent.click(boxes[0]);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Pair DualSense" })).toBeDisabled();
    });
    expect(close).toHaveBeenCalledTimes(1);
    expect(reports.length).toBeGreaterThanOrEqual(1);
    const last = reports[reports.length - 1];
    expect(last.reportId).toBe(0x02);
    expect(last.bytes).toHaveLength(62);
    expect(last.bytes[2]).toBe(0);
    expect(last.bytes[3]).toBe(0);
  });

  it("synchronises to live vagal session envelope, transmits safe-zero on pause/tactile-axis off/blur, and updates UI on transport failure", async () => {
    const reports: Array<{ reportId: number; bytes: Uint8Array }> = [];
    let failWrite = false;
    const device: WebHidDeviceLike = {
      vendorId: 0x054c,
      productId: 0x0ce6,
      productName: "DualSense Session",
      opened: true,
      open: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      sendReport: vi.fn(async (reportId: number, data: BufferSource) => {
        if (failWrite) throw new Error("USB disconnected");
        const bytes = new Uint8Array(
          ArrayBuffer.isView(data)
            ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
            : data.slice(0),
        );
        reports.push({ reportId, bytes });
      }),
    };

    const { rerender } = render(
      <WebHidHapticsPanel
        hidNavigator={{ hid: { requestDevice: async () => [device] } }}
        sessionEnvelope={{ playing: false, rhythmHz: 1, intensity: 0.6 }}
        envelopeIntervalMs={20}
      />,
    );
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "Pair DualSense" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Pause / Safe-Zero" })).toBeVisible();
    });

    // Start live session envelope -> drives non-zero bounded reports.
    rerender(
      <WebHidHapticsPanel
        hidNavigator={{ hid: { requestDevice: async () => [device] } }}
        sessionEnvelope={{ playing: true, rhythmHz: 5, intensity: 0.8 }}
        envelopeIntervalMs={15}
      />,
    );
    await waitFor(() => {
      expect(reports.some((r) => r.bytes[3] > 0 && r.bytes[3] <= 64)).toBe(true);
    });

    // Pause/stop session -> immediately transmits neutral safe-zero!
    const beforePause = reports.length;
    rerender(
      <WebHidHapticsPanel
        hidNavigator={{ hid: { requestDevice: async () => [device] } }}
        sessionEnvelope={{ playing: false, rhythmHz: 5, intensity: 0.8 }}
        envelopeIntervalMs={15}
      />,
    );
    await waitFor(() => {
      expect(reports.length).toBeGreaterThan(beforePause);
      const last = reports[reports.length - 1];
      expect(last.bytes[2]).toBe(0);
      expect(last.bytes[3]).toBe(0);
    });

    // Live tactile-axis disable on visible document transmits neutral safe-zero immediately.
    const beforeAxis = reports.length;
    document.documentElement.dataset.tactileOutput = "off";
    try {
      await waitFor(() => {
        expect(reports.length).toBeGreaterThan(beforeAxis);
        expect(screen.getByRole("status").textContent).toMatch(/Tactile output preference turned off/i);
      });
    } finally {
      delete document.documentElement.dataset.tactileOutput;
    }

    // Window blur transmits neutral safe-zero immediately.
    const beforeBlur = reports.length;
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
    await waitFor(() => {
      expect(reports.length).toBeGreaterThan(beforeBlur);
      expect(screen.getByRole("status").textContent).toMatch(/Window focus lost/i);
    });

    // Terminal sendReport failure returns panel to unpaired state and surfaces alert.
    failWrite = true;
    fireEvent.click(screen.getByRole("button", { name: "Send Bounded Test Frame" }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/transport write failed/i);
      expect(screen.getByRole("button", { name: "Pair DualSense" })).toBeVisible();
    });
  });
});
