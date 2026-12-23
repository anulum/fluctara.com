// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Language fallbacks when delivery of a profile response fails
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { api } from "@/lib/api";
import { profileSettings } from "@/lib/accessibility";
import { DEFAULT_LANGUAGE, setInterfaceLanguage } from "@/lib/i18n";
import { runtimeFetch, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../tests/recording-router";
import LanguagePage from "./page";

beforeAll(async () => {
  await startRuntime();
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(async () => {
  cleanup();
  globalThis.fetch = runtimeFetch;
  await act(waitForRuntimeRequests);
  setInterfaceLanguage(DEFAULT_LANGUAGE);
});

// Only drop delivery after a successful response from the disposable server.
function openWithInterruptedReplies(routes: string[]) {
  const interrupted = new Set<string>();
  globalThis.fetch = async (input, init) => {
    const response = await runtimeFetch(input, init);
    const route = (init?.method ?? "GET") + " " + new URL(response.url).pathname;
    if (response.ok && routes.includes(route)) {
      interrupted.add(route);
      return Promise.reject("delivery interrupted");
    }
    return response;
  };
  const { router } = recordingRouter();
  render(<AppRouterContext value={router}><LanguagePage /></AppRouterContext>);
  return interrupted;
}

it("keeps Slovak controls but uses the default text when the catalogue and profile are unavailable", async () => {
  setInterfaceLanguage("sk");
  const routes = ["GET /api/v1/i18n/languages", "GET /api/v1/i18n/profiles"];
  const interrupted = openWithInterruptedReplies(routes);
  expect(await screen.findByText("Could not load languages")).toBeVisible();
  await act(waitForRuntimeRequests);
  expect(interrupted).toEqual(new Set(routes));
  expect(screen.getByLabelText("Jazyk rozhrania")).toBeVisible();
  expect(document.documentElement.lang).toBe("sk");
}, 60_000);

it("uses Slovak for a lost save reply and allows retry without claiming success", async () => {
  await api.setPreferenceProfile({ language: "sk" });
  const route = "POST /api/v1/i18n/profiles";
  const interrupted = openWithInterruptedReplies([route]);
  const save = await screen.findByRole("button", { name: "Uložiť nastavenia" });
  await act(waitForRuntimeRequests);
  fireEvent.click(save);
  expect(await screen.findByText("Nastavenia sa nepodarilo uložiť")).toBeVisible();
  expect(interrupted.has(route)).toBe(true);
  expect(save).toBeEnabled();
  expect(screen.queryByText("Uložené")).not.toBeInTheDocument();
  globalThis.fetch = runtimeFetch;
  fireEvent.click(save);
  expect(await screen.findByText("Uložené")).toBeVisible();
  expect(profileSettings(await api.getPreferenceProfile()).language).toBe("sk");
}, 60_000);
