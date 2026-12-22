// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual progress HTTP admission and lifetime failures

// Pages that only pass the address on to their client component, on the real application.
import { locks } from "node:worker_threads";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import type { ReactElement } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
import { selectAccount, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../tests/neuron-model-runtime";
import EmailChangePage from "./account/email-change/page";
import ProfilesPage from "./profiles/page";
import ResetPasswordPage from "./reset-password/page";
import SoundPresetsPage from "./sound-presets/page";
import ExperiencePage from "./studio/experience/page";
import VerifyEmailPage from "./verify-email/page";

const ADDRESS = "listener@fluctara.test";

/** Render one page at an address, with the contexts Next provides around every page. */
function open(page: ReactElement, address: string): void {
  const url = new URL(address, "http://localhost");
  render(
    <PathnameContext value={url.pathname}>
      <SearchParamsContext value={url.searchParams}>{page}</SearchParamsContext>
    </PathnameContext>,
  );
}

beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  await startRuntime();
}, 120_000);
afterAll(stopRuntime, 120_000);
// A page may still read its account data when its test ends; that answer belongs to the page.
afterEach(async () => { await act(waitForRuntimeRequests); cleanup(); });

describe("address verification link", () => {
  it("sends the address and token of the link to the server and offers a new link when it is refused", async () => {
    open(<VerifyEmailPage />, `/verify-email?email=${ADDRESS}&token=not-the-token`);
    expect(screen.getByRole("status")).toHaveTextContent("Checking the verification link…");
    expect(await screen.findByText("This verification link could not be used.", {}, { timeout: 10_000 })).toBeVisible();
    expect(screen.getByLabelText("Email")).toHaveValue(ADDRESS);
  });

  it("calls a link without its parameters incomplete", () => {
    open(<VerifyEmailPage />, "/verify-email");
    expect(screen.getByText("This verification link is incomplete.")).toBeVisible();
    expect(screen.getByLabelText("Email")).toHaveValue("");
  });
});

describe("recovery link", () => {
  it.each([
    [`/reset-password?email=${ADDRESS}&token=t&mode=passkey`, "Recover passkey"],
    [`/reset-password?email=${ADDRESS}&token=t`, "Reset password"],
  ])("opens %s as %s with the address of the link", (address, heading) => {
    open(<ResetPasswordPage />, address);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(heading);
    expect(screen.getByLabelText("Email")).toHaveValue(ADDRESS);
  });

  it("offers both methods and asks for the address when the link carries none", () => {
    open(<ResetPasswordPage />, "/reset-password");
    expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    expect(screen.getByLabelText("Email")).toHaveValue("");
  });
});

describe("address change link", () => {
  it("shows the new address of the link and the server's refusal of a wrong token", async () => {
    open(<EmailChangePage />, `/account/email-change?email=${ADDRESS}&token=not-the-token`);
    const confirm = await screen.findByRole("button", { name: "Confirm email change" }, { timeout: 10_000 });
    expect(screen.getByText(`New address: ${ADDRESS}`)).toBeVisible();
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.getByRole("status")).not.toBeEmptyDOMElement(), { timeout: 10_000 });
    expect(screen.queryByRole("link", { name: "Sign in with your new email" })).toBeNull();
    expect(screen.getByRole("button", { name: "Confirm email change" })).toBeEnabled();
  });

  it("offers the request form without link parameters", async () => {
    open(<EmailChangePage />, "/account/email-change");
    expect(await screen.findByLabelText("New email", {}, { timeout: 10_000 })).toHaveValue("");
  });
});

describe("other routes", () => {
  it("keeps the experience file workspace open to an account and after its session ends", async () => {
    open(<ExperiencePage />, "/studio/experience");
    expect(await screen.findByRole("link", { name: "Your membership" }, { timeout: 10_000 })).toBeVisible();
    expect(screen.getByLabelText("Experience ZIP file")).toBeEnabled();
    act(() => {
      selectAccount(null);
      const epoch = JSON.stringify({ id: crypto.randomUUID(), session: crypto.randomUUID(), kind: "session" });
      localStorage.setItem(SESSION_EPOCH_KEY, epoch);
      window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY, newValue: epoch }));
    });
    await waitFor(() => expect(screen.queryByRole("link", { name: "Your membership" })).toBeNull(), { timeout: 10_000 });
    expect(screen.getByLabelText("Experience ZIP file")).toBeEnabled();
  });

  it("serves the sound presets from the implementation of the saved links", () => {
    expect(SoundPresetsPage).toBe(ProfilesPage);
  });
});
