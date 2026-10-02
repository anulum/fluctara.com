// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native server rendering of interface language
// @vitest-environment node
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { DEFAULT_LANGUAGE, setInterfaceLanguage, useInterfaceLanguage } from "./i18n";

it("renders the stable server language and accepts a selection without browser storage", () => {
  function Language() { return createElement("span", null, useInterfaceLanguage()); }
  expect(typeof window).toBe("undefined");
  expect(setInterfaceLanguage("sk")).toBe("sk");
  expect(renderToString(createElement(Language))).toBe("<span>" + DEFAULT_LANGUAGE + "</span>");
});
