// @vitest-environment node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Server rendering of session history without browser storage
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({ sessionHistory: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import { SessionHistoryPanel } from "./SessionHistoryPanel";

it("renders on the server without reading browser storage or requesting history", () => {
  expect(typeof window).toBe("undefined");
  const html = renderToString(<SessionHistoryPanel ownerId="history-owner" />);
  expect(html).toContain("Loading session");
  expect(html).not.toContain("offline change");
  expect(apiMock.sessionHistory).not.toHaveBeenCalled();
});
