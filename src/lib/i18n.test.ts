// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Interface-language subscription and navigation labels
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_KEY,
  PSEUDO_RTL_LOCALE,
  interfaceLanguageRevision,
  isRenderedInterfaceLanguage,
  isSupportedInterfaceLanguage,
  messagesFor,
  normalizedLanguage,
  setInterfaceLanguage,
  textDirectionForLanguage,
  useInterfaceLanguage,
  useMessages,
  useTextDirection,
} from "./i18n";
import { NAVIGATION } from "./features";

afterEach(() => {
  cleanup();
  localStorage.removeItem(LANGUAGE_KEY);
  setInterfaceLanguage(DEFAULT_LANGUAGE);
});

it("switches the mounted shell labels immediately and retains the selected language", () => {
  const revBefore = interfaceLanguageRevision();
  setInterfaceLanguage("en");
  expect(interfaceLanguageRevision()).toBe(revBefore + 1);
  const language = renderHook(useInterfaceLanguage);
  const messages = renderHook(useMessages);
  expect(messages.result.current.app.nav.cymatics).toBe("Cymatics");
  act(() => {
    setInterfaceLanguage("sk");
  });
  expect(language.result.current).toBe("sk");
  expect(document.documentElement.lang).toBe("sk");
  expect(document.documentElement.dir).toBe("ltr");
  expect(messages.result.current.app.nav.cymatics).toBe("Kymatika");
  expect(localStorage.getItem(LANGUAGE_KEY)).toBe("sk");
  for (const route of NAVIGATION) expect(messages.result.current.app.nav[route.navKey!]).toBeTruthy();
  language.unmount();
  messages.unmount();
  expect(setInterfaceLanguage("en")).toBe("en");
});

it("normalises unsupported tags to English so rendered text and document lang/dir stay aligned", () => {
  expect(setInterfaceLanguage("de")).toBe("en");
  const language = renderHook(useInterfaceLanguage);
  const messages = renderHook(useMessages);
  expect(language.result.current).toBe("en");
  expect(document.documentElement.lang).toBe("en");
  expect(document.documentElement.dir).toBe("ltr");
  expect(messages.result.current).toBe(messagesFor("en"));
  expect(isSupportedInterfaceLanguage("en")).toBe(true);
  expect(isSupportedInterfaceLanguage("sk")).toBe(true);
  expect(isSupportedInterfaceLanguage("ar")).toBe(false);
  expect(isRenderedInterfaceLanguage(PSEUDO_RTL_LOCALE)).toBe(true);
  expect(isRenderedInterfaceLanguage("de")).toBe(false);
  expect(normalizedLanguage(null)).toBe(DEFAULT_LANGUAGE);
  expect(normalizedLanguage(undefined)).toBe(DEFAULT_LANGUAGE);
  expect(normalizedLanguage("")).toBe(DEFAULT_LANGUAGE);
  expect(normalizedLanguage("  ")).toBe(DEFAULT_LANGUAGE);
  expect(normalizedLanguage("sk")).toBe("sk");
  expect(normalizedLanguage(PSEUDO_RTL_LOCALE)).toBe(PSEUDO_RTL_LOCALE);
});

it("reads the stored language when a shell first subscribes", () => {
  localStorage.setItem(LANGUAGE_KEY, "sk");
  const messages = renderHook(useMessages);
  expect(messages.result.current.app.nav.cymatics).toBe("Kymatika");
});

it("keeps unsupported RTL tags on English LTR while serving the deterministic pseudo-RTL catalogue in RTL", () => {
  setInterfaceLanguage("ar-SA");
  const dir = renderHook(useTextDirection);
  expect(dir.result.current).toBe("ltr");
  expect(document.documentElement.lang).toBe("en");
  expect(document.documentElement.dir).toBe("ltr");
  expect(textDirectionForLanguage("he")).toBe("rtl");
  expect(textDirectionForLanguage("ar-SA")).toBe("rtl");
  expect(textDirectionForLanguage("en")).toBe("ltr");
  act(() => {
    setInterfaceLanguage(PSEUDO_RTL_LOCALE);
  });
  expect(dir.result.current).toBe("rtl");
  expect(document.documentElement.lang).toBe(PSEUDO_RTL_LOCALE);
  expect(document.documentElement.dir).toBe("rtl");
  expect(messagesFor(PSEUDO_RTL_LOCALE).app.brand).toContain("Fluctara");
    expect(messagesFor(PSEUDO_RTL_LOCALE)).toBe(messagesFor(PSEUDO_RTL_LOCALE));
  dir.unmount();
});

it("normalises and returns language cleanly when window is unavailable", () => {
  const originalWindow = globalThis.window;
  Object.defineProperty(globalThis, "window", { configurable: true, value: undefined });
  try {
    expect(setInterfaceLanguage("sk")).toBe("sk");
    expect(setInterfaceLanguage("en")).toBe("en");
  } finally {
    Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
  }
});

it("defaults null and undefined language tags to ltr direction", () => {
  expect(textDirectionForLanguage(null)).toBe("ltr");
  expect(textDirectionForLanguage(undefined)).toBe("ltr");
});
