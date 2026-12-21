// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for public unsubscribe query bridge
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const params = vi.hoisted(() => ({ token: "public-token-value" as string | null }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: (key: string) => (key === "token" ? params.token : null) }),
}));
vi.mock("./UnsubscribeClient", () => ({
  default: ({ initialToken }: { initialToken: string }) => (
    <p>token:{initialToken || "missing"}</p>
  ),
}));

import UnsubscribeSearchParams from "./UnsubscribeSearchParams";

beforeEach(() => {
  params.token = "public-token-value";
});
afterEach(() => cleanup());

describe("UnsubscribeSearchParams", () => {
  it("passes token query state to the public unsubscribe client", () => {
    render(<UnsubscribeSearchParams />);
    expect(screen.getByText("token:public-token-value")).toBeInTheDocument();
  });

  it("passes an empty token when the query is absent", () => {
    params.token = null;
    render(<UnsubscribeSearchParams />);
    expect(screen.getByText("token:missing")).toBeInTheDocument();
  });
});
