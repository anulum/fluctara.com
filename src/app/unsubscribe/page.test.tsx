// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for public unsubscribe route wrapper
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./UnsubscribeSearchParams", () => ({
  default: () => <p>query bridge loaded</p>,
}));
vi.mock("./UnsubscribeClient", () => ({
  default: ({ initialToken }: { initialToken: string }) => (
    <p>fallback:{initialToken || "missing"}</p>
  ),
}));

import UnsubscribePage from "./page";

afterEach(() => cleanup());

describe("UnsubscribePage", () => {
  it("renders the public unsubscribe query bridge", async () => {
    render(<UnsubscribePage />);
    expect(await screen.findByText("query bridge loaded")).toBeInTheDocument();
  });
});
