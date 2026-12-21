// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The saved time zone survives navigation (real account store)
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  me: vi.fn(),
  sessionSnapshot: vi.fn(),
  updateAccountPreferences: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import { act } from "@testing-library/react";

// These modules keep account state, so every test loads them afresh.
let currentCachedUserId: typeof import("@/lib/auth").currentCachedUserId;
let ensureAccountTimeZone: typeof import("@/lib/account-time-zone").ensureAccountTimeZone;
let TimeZoneSetting: typeof import("./TimeZoneSetting").TimeZoneSetting;

const USER = {
  id: "u1",
  email: "a@b.c",
  display_name: "A",
  preferences: { time_zone: "Asia/Tokyo", theme: "dark" },
};
const SAVED = { time_zone: "Europe/Zurich", theme: "dark" };

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  apiMock.me.mockReset().mockResolvedValue(USER);
  apiMock.sessionSnapshot.mockReset().mockResolvedValue({ user: USER, epoch: "initial" });
  apiMock.updateAccountPreferences.mockReset().mockResolvedValue({ preferences: SAVED });
  ({ currentCachedUserId } = await import("@/lib/auth"));
  ({ ensureAccountTimeZone } = await import("@/lib/account-time-zone"));
  ({ TimeZoneSetting } = await import("./TimeZoneSetting"));
});
afterEach(cleanup);

/** Render the setting and wait until the real store has loaded the signed-in account. */
async function renderWithAccount() {
  const view = render(<TimeZoneSetting />);
  await waitFor(() => expect(currentCachedUserId()).toBe(USER.id));
  return view;
}

describe("TimeZoneSetting with the real account store", () => {
  it("shows the saved zone after navigating away and back", async () => {
    const select = () => screen.getByLabelText("Time zone") as HTMLSelectElement;
    const first = render(<TimeZoneSetting />);
    await waitFor(() => expect(select().value).toBe("Asia/Tokyo"));
    await userEvent.selectOptions(select(), "Europe/Zurich");
    await userEvent.click(screen.getByRole("button", { name: "Apply time zone" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Time zone saved");
    first.unmount();
    render(<TimeZoneSetting />);
    expect(select().value).toBe("Europe/Zurich");
    expect(JSON.parse(localStorage.getItem("fluctara_user") ?? "{}").preferences).toEqual(SAVED);
    expect(apiMock.me).toHaveBeenCalledTimes(1);
  });

  it("keeps an explicit save when an earlier automatic default response arrives late", async () => {
    let releaseAuto!: (v: { preferences: Record<string, unknown> }) => void;
    apiMock.updateAccountPreferences
      .mockImplementationOnce(
        () => new Promise((resolve) => { releaseAuto = resolve; }),
      )
      .mockResolvedValueOnce({
        preferences: { time_zone: "America/Los_Angeles", theme: "dark" },
      });

    // Automatic default request starts first while the account has no stored zone yet.
    const unset = { ...USER, preferences: { theme: "dark" } };
    apiMock.me.mockResolvedValue(unset);
    apiMock.sessionSnapshot.mockResolvedValue({ user: unset, epoch: "initial" });
    const select = () => screen.getByLabelText("Time zone") as HTMLSelectElement;
    await renderWithAccount();
    const autoPending = ensureAccountTimeZone(unset);
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledTimes(1);

    await userEvent.selectOptions(select(), "America/Los_Angeles");
    await userEvent.click(screen.getByRole("button", { name: "Apply time zone" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Time zone saved");
    expect(select().value).toBe("America/Los_Angeles");

    // Now the earlier automatic Tokyo response arrives after the explicit save completed.
    await act(async () => {
      releaseAuto({ preferences: { time_zone: "Asia/Tokyo", theme: "dark" } });
      await autoPending;
    });

    expect(select().value).toBe("America/Los_Angeles");
    expect(screen.getByRole("status")).toHaveTextContent("Time zone saved");
    expect(JSON.parse(localStorage.getItem("fluctara_user") ?? "{}").preferences).toEqual({
      time_zone: "America/Los_Angeles",
      theme: "dark",
    });
  });

  it("keeps selector and apply button locked while a manual save is in flight so a second save cannot race ahead", async () => {
    let releaseParis!: (v: { preferences: Record<string, unknown> }) => void;
    apiMock.updateAccountPreferences
      .mockImplementationOnce(
        () => new Promise((resolve) => { releaseParis = resolve; }),
      )
      .mockResolvedValueOnce({
        preferences: { time_zone: "America/New_York", theme: "dark" },
      });

    await renderWithAccount();
    const select = screen.getByLabelText("Time zone") as HTMLSelectElement;
    const button = screen.getByRole("button", { name: "Apply time zone" }) as HTMLButtonElement;
    await userEvent.selectOptions(select, "Europe/Paris");
    await userEvent.click(button);

    // While Paris save is in flight, both controls remain disabled so no competing save can fire.
    expect(select).toBeDisabled();
    expect(button).toBeDisabled();
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledTimes(1);

    await act(async () => {
      releaseParis({ preferences: { time_zone: "Europe/Paris", theme: "dark" } });
      await Promise.resolve();
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Time zone saved");
    expect(select).not.toBeDisabled();

    // Now selecting New York and saving completes strictly after Paris.
    await userEvent.selectOptions(select, "America/New_York");
    await userEvent.click(button);
    expect(await screen.findByRole("status")).toHaveTextContent("Time zone saved");
    expect(select.value).toBe("America/New_York");
    expect(apiMock.updateAccountPreferences).toHaveBeenNthCalledWith(
      1,
      { time_zone: "Europe/Paris" },
      expect.objectContaining({ expectedSessionEpoch: expect.any(String) }),
    );
    expect(apiMock.updateAccountPreferences).toHaveBeenNthCalledWith(
      2,
      { time_zone: "America/New_York" },
      expect.objectContaining({ expectedSessionEpoch: expect.any(String) }),
    );
  });
});
