// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport page authentication and language tests
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { announceWithdrawal } from "@/lib/privacy-choice";
import { DEFAULT_LANGUAGE, setInterfaceLanguage } from "@/lib/i18n";

const authState = vi.hoisted(() => ({ user: null as { id: string } | null, hydrated: false }));
const mounts = vi.hoisted(() => ({ users: [] as string[] }));

vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }) }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/calibration/Workspace", async () => {
  const { useEffect } = await import("react");
  return {
    Workspace: ({ messages }: { messages: { summaryTitle: string } }) => {
      useEffect(() => { mounts.users.push(authState.user?.id ?? ""); }, []);
      return <p>{messages.summaryTitle}</p>;
    },
  };
});

import CalibrationPage from "./page";

afterEach(() => {
  cleanup();
  act(() => { setInterfaceLanguage(DEFAULT_LANGUAGE); });
  authState.user = null;
  authState.hydrated = false;
  mounts.users = [];
});

describe("CalibrationPage", () => {
  it("waits for the account check before choosing between sign-in and the workspace", () => {
    const view = render(<CalibrationPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Calibration passport" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Checking your account…");
    authState.hydrated = true;
    view.rerender(<CalibrationPage />);
    expect(screen.getByRole("link", { name: "Sign in to use the calibration passport" }).getAttribute("href")).toBe("/login");
    authState.user = { id: "account-1" };
    view.rerender(<CalibrationPage />);
    expect(screen.getByText("Your passport")).toBeTruthy();
    authState.user = { id: "account-2" };
    view.rerender(<CalibrationPage />);
    expect(mounts.users).toEqual(["account-1", "account-2"]);
  });

  // C3 exercises the real passport and privacy pages. The existing workspace probe
  // here counts remounts even if a fresh read would return an identical revision.
  it("resets the workspace only for choices governing calibration", async () => {
    authState.hydrated = true;
    authState.user = { id: "account-1" };
    render(<CalibrationPage />);
    announceWithdrawal("PUR-COGNITIVE");
    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(mounts.users).toHaveLength(2));
    announceWithdrawal("PUR-PERSONALISE");
    await waitFor(() => expect(mounts.users).toHaveLength(3));
  });

  it("renders English static text before any browser storage exists", () => {
    act(() => { setInterfaceLanguage("sk"); });
    vi.stubGlobal("window", undefined);
    try {
      const html = renderToString(<CalibrationPage />);
      expect(html).toContain("Calibration passport");
      expect(html).toContain("Checking your account…");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("follows the interface language", () => {
    act(() => { setInterfaceLanguage("sk"); });
    authState.hydrated = true;
    authState.user = { id: "account-1" };
    render(<CalibrationPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Kalibračný pas" })).toBeTruthy();
    expect(screen.getByText("Váš pas")).toBeTruthy();
  });
});
