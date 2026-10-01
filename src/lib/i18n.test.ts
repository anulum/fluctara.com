// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Interface-language subscription and navigation labels
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DEFAULT_LANGUAGE, LANGUAGE_KEY, messagesFor, normalizedLanguage, setInterfaceLanguage, useInterfaceLanguage, useMessages } from "./i18n";
import { NAVIGATION } from "./features";

afterEach(() => { cleanup(); localStorage.removeItem(LANGUAGE_KEY); setInterfaceLanguage(DEFAULT_LANGUAGE); });

it("switches the mounted shell labels immediately and retains the selected language", () => {
  setInterfaceLanguage("en");
  const language = renderHook(useInterfaceLanguage);
  const messages = renderHook(useMessages);
  expect(messages.result.current.app.nav.cymatics).toBe("Cymatics");
  act(() => { setInterfaceLanguage("sk"); });
  expect(language.result.current).toBe("sk");
  expect(messages.result.current.app.nav.cymatics).toBe("Kymatika");
  expect(localStorage.getItem(LANGUAGE_KEY)).toBe("sk");
  for (const route of NAVIGATION) expect(messages.result.current.app.nav[route.navKey!]).toBeTruthy();
  language.unmount(); messages.unmount();
  expect(setInterfaceLanguage("en")).toBe("en");
});

it("keeps an unsupported profile selection while presenting the documented English fallback", () => {
  setInterfaceLanguage("de");
  const language = renderHook(useInterfaceLanguage);
  const messages = renderHook(useMessages);
  expect(language.result.current).toBe("de");
  expect(messages.result.current).toBe(messagesFor("en"));
  expect(normalizedLanguage(null)).toBe(DEFAULT_LANGUAGE);
  expect(normalizedLanguage(undefined)).toBe(DEFAULT_LANGUAGE);
  expect(normalizedLanguage("")).toBe(DEFAULT_LANGUAGE);
  expect(normalizedLanguage("  ")).toBe(DEFAULT_LANGUAGE);
  expect(normalizedLanguage("sk")).toBe("sk");
});

it("reads the stored language when a shell first subscribes", () => {
  localStorage.setItem(LANGUAGE_KEY, "sk");
  const messages = renderHook(useMessages);
  expect(messages.result.current.app.nav.cymatics).toBe("Kymatika");
});
