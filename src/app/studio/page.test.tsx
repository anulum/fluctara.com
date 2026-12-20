// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Studio account lifecycle tests
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { announceWithdrawal } from "@/lib/privacy-choice";
import { studioAudio, studioTransport } from "@/components/studio/test-fixtures";
import { fullPassport } from "@/components/calibration/calibration-fixtures";
import { parsePassport, type CalibrationPassport } from "@/lib/calibration-passport-contracts";
const router = vi.hoisted(() => ({ replace: vi.fn() }));
const auth = vi.hoisted(() => ({ user: { id: "one" } as { id: string } | null, hydrated: true }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
const passportMock = vi.hoisted(() => ({ value: null as CalibrationPassport | null }));
vi.mock("@/components/calibration/CalibrationStatus", async () => {
  const { useEffect } = await import("react");
  return {
    CalibrationStatus: ({ onPassport }: { onPassport?: (passport: CalibrationPassport | null) => void }) => {
      useEffect(() => { onPassport?.(passportMock.value); }, [onPassport]);
      return <p>Calibration passport status</p>;
    },
  };
});
import StudioPage from "./page";
beforeEach(() => { auth.user = { id: "one" }; auth.hydrated = true; router.replace.mockReset(); studioTransport(); passportMock.value = null; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** An unresolved auth state must not redirect; a verified guest must. */
it("waits for hydration then redirects a guest", () => {
  auth.user = null; auth.hydrated = false;
  const page = render(<StudioPage />);
  expect(screen.getByText("Loading…")).toBeVisible(); expect(router.replace).not.toHaveBeenCalled();
  auth.hydrated = true; page.rerender(<StudioPage />);
  expect(router.replace).toHaveBeenCalledWith("/login");
});

/** Changing accounts remounts the private draft and discards the previous account's pending response. */
it("clears draft and late results on account change", async () => {
  const transport = studioTransport();
  let complete!: (value: Response) => void;
  const page = render(<StudioPage />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Duration (s)"), { target: { value: "0.1" } });
  fireEvent.change(screen.getByLabelText("Carrier (Hz)"), { target: { value: "220" } });
  transport.mockImplementationOnce(() => new Promise((resolve) => { complete = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "Generate" }));
  await waitFor(() => expect(complete).toBeDefined());
  auth.user = { id: "two" }; page.rerender(<StudioPage />);
  await act(async () => { complete(new Response(await studioAudio().arrayBuffer())); });
  expect(screen.getByLabelText("Carrier (Hz)")).toHaveValue(400);
  expect(screen.queryByRole("heading", { name: /Result:/ })).not.toBeInTheDocument();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

/** The signed-in account's calibration passport status sits above the workspace. */
it("shows the calibration passport status", async () => {
  passportMock.value = null;
  render(<StudioPage />);
  expect(screen.getByText("Calibration passport status")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
  expect(screen.queryByRole("button", { name: /alpha frequency/ })).not.toBeInTheDocument();
});

/** A measured alpha frequency in the passport reaches the quick-render workspace as an offer. */
it("hands the passport's alpha frequency to the workspace", async () => {
  passportMock.value = parsePassport(fullPassport());
  render(<StudioPage />);
  expect(await screen.findByRole("button", {
    name: "Use my alpha frequency (10.20 Hz, measured from EEG by the server)",
  })).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
});

/** Saved projects replace the quick-render workspace with the signed-in account's library. */
it("switches to the saved project library for the signed-in account", async () => {
  render(<StudioPage />);
  fireEvent.click(screen.getByRole("button", { name: "Saved projects" }));
  expect(await screen.findByLabelText("Import project")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Saved projects" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByRole("button", { name: "Generate" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Functional carriers" }));
  expect(screen.getByRole("button", { name: "Functional carriers" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByTestId("acoustic-dose-readout")).toBeInTheDocument();
});

// C3 "Studio calibration privacy" exercises both applied and manual drafts with real
// calibration and withdrawal in two tabs. The local passport fixture lets us exercise
// repeated Quick render selection in both branches with the same measured input.
// It caught the lost applied flag on reselection without relying on browser timing.
it.each([true, false])("retires only a quick render that applied calibration (applied=%s)", async (apply) => {
  passportMock.value = parsePassport(fullPassport());
  render(<StudioPage />);
  const offer = await screen.findByRole("button", { name: /Use my alpha frequency/ });
  if (apply) fireEvent.click(offer);
  else fireEvent.change(screen.getByLabelText("Beat (Hz)"), { target: { value: "8.7" } });
  fireEvent.click(screen.getByRole("button", { name: "Quick render" }));
  expect(screen.getByLabelText("Beat (Hz)")).toHaveValue(apply ? 10.2 : 8.7);
  passportMock.value = null;
  announceWithdrawal("PUR-BIOMETRIC");
  await waitFor(() => expect(offer).not.toBeInTheDocument());
  expect(screen.getByLabelText("Beat (Hz)")).toHaveValue(apply ? 10 : 8.7);
});
