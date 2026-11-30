// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the account time-zone setting
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({
  user: null as null | { id: string; preferences?: Record<string, unknown> },
}));
const apiMock = vi.hoisted(() => ({ updateAccountPreferences: vi.fn() }));
const cacheMock = vi.hoisted(() => ({ updateCachedPreferences: vi.fn(), refreshCachedAccount: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user }),
  updateCachedPreferences: cacheMock.updateCachedPreferences,
  refreshCachedAccount: cacheMock.refreshCachedAccount,
  currentCachedUserId: () => authState.user?.id ?? null,
}));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import { browserTimeZone } from "@/lib/account-time-zone";
import { TimeZoneSetting } from "./TimeZoneSetting";

afterEach(() => {
  cleanup();
  apiMock.updateAccountPreferences.mockReset();
  cacheMock.updateCachedPreferences.mockReset();
  cacheMock.refreshCachedAccount.mockReset();
  authState.user = null;
});

describe("TimeZoneSetting", () => {
  it("shows the account's stored zone and saves a new one", async () => {
    authState.user = { id: "u1", preferences: { time_zone: "Asia/Tokyo" } };
    apiMock.updateAccountPreferences.mockResolvedValue({ preferences: { time_zone: "Europe/Zurich" } });
    render(<TimeZoneSetting />);
    const select = screen.getByLabelText("Time zone") as HTMLSelectElement;
    expect(select.value).toBe("Asia/Tokyo");
    await userEvent.selectOptions(select, "Europe/Zurich");
    await userEvent.click(screen.getByRole("button", { name: "Apply time zone" }));
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledWith(
      { time_zone: "Europe/Zurich" },
      expect.objectContaining({ expectedSessionEpoch: expect.any(String), expectedUserId: "u1" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Time zone saved");
    expect(cacheMock.updateCachedPreferences).toHaveBeenCalledWith("u1", {
      time_zone: "Europe/Zurich",
    });
  });

  it("follows the account's zone when the account arrives after the setting", () => {
    const view = render(<TimeZoneSetting />);
    expect((screen.getByLabelText("Time zone") as HTMLSelectElement).value).toBe(
      browserTimeZone(),
    );
    authState.user = { id: "u3", preferences: { time_zone: "Pacific/Chatham" } };
    view.rerender(<TimeZoneSetting />);
    expect((screen.getByLabelText("Time zone") as HTMLSelectElement).value).toBe(
      "Pacific/Chatham",
    );
  });

  it("drops an old draft and observes the actual session when a queued save loses its account", async () => {
    authState.user = { id: "u1", preferences: { time_zone: "Asia/Tokyo" } };
    const stale = new Error("Account session changed");
    stale.name = "StaleSessionError";
    apiMock.updateAccountPreferences.mockRejectedValue(stale);

    render(<TimeZoneSetting />);
    const select = screen.getByLabelText("Time zone") as HTMLSelectElement;
    await userEvent.selectOptions(select, "Europe/Zurich");
    await userEvent.click(screen.getByRole("button", { name: "Apply time zone" }));

    expect(select).toHaveValue("Asia/Tokyo");
    expect(cacheMock.refreshCachedAccount).toHaveBeenCalledOnce();
    expect(cacheMock.updateCachedPreferences).not.toHaveBeenCalled();
  });

  it("starts from the browser zone and reports a failed save", async () => {
    authState.user = { id: "u2" };
    apiMock.updateAccountPreferences.mockRejectedValue(new Error("422"));
    render(<TimeZoneSetting />);
    expect((screen.getByLabelText("Time zone") as HTMLSelectElement).value).toBe(
      browserTimeZone(),
    );
    await userEvent.click(screen.getByRole("button", { name: "Apply time zone" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save the time zone.");
    expect(cacheMock.updateCachedPreferences).not.toHaveBeenCalled();
  });

  it("hides a stale rejection when the signed-in account switches before failure returns", async () => {
    authState.user = { id: "u1", preferences: { time_zone: "Asia/Tokyo" } };
    let rejectSave!: (err: Error) => void;
    apiMock.updateAccountPreferences.mockImplementationOnce(
      () => new Promise((_, reject) => { rejectSave = reject; }),
    );
    const view = render(<TimeZoneSetting />);
    await userEvent.click(screen.getByRole("button", { name: "Apply time zone" }));

    // Account switches to u2 before u1's failed response arrives.
    authState.user = { id: "u2", preferences: { time_zone: "Europe/London" } };
    view.rerender(<TimeZoneSetting />);
    rejectSave(new Error("500"));
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
