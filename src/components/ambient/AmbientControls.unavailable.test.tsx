// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — AmbientControls when no background is approved for listening

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AmbientControls } from "./AmbientControls";
import { ambientPreferenceKey, AMBIENT_PREFERENCE_SCHEMA } from "@/lib/ambient/preferences";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AmbientControls without an approved background", () => {
  it("offers no texture, plays the session without one and says so", () => {
    const onChange = vi.fn();
    render(
      <AmbientControls
        accountId="user-none"
        running={false}
        status={null}
        admission={null}
        onChange={onChange}
      />,
    );
    expect(screen.getByTestId("ambient-unavailable")).toHaveTextContent(
      "No background texture is available for listening yet. Sessions play without one.",
    );
    expect(screen.queryByLabelText("Optional background")).toBeNull();
    expect(screen.queryByRole("button", { name: "Preview background (8 s)" })).toBeNull();
    expect(screen.queryByLabelText("Background level (dB)")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Background off.");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("clears a saved procedural background instead of restoring it", () => {
    const key = ambientPreferenceKey("user-saved");
    localStorage.setItem(
      key,
      JSON.stringify({
        schemaVersion: AMBIENT_PREFERENCE_SCHEMA,
        sourceId: "procedural-gentle-rain",
        sourceVersion: "1.0.0",
        requestedGainDb: -24,
      }),
    );
    const onChange = vi.fn();
    render(
      <AmbientControls
        accountId="user-saved"
        running={false}
        status={null}
        admission={null}
        onChange={onChange}
      />,
    );
    expect(
      screen.getByText("Saved background was cleared because that version is no longer available."),
    ).toBeInTheDocument();
    expect(localStorage.getItem(key)).toBeNull();
    expect(onChange).toHaveBeenCalledWith(null);
    expect(onChange).not.toHaveBeenCalledWith(expect.objectContaining({ source: expect.anything() }));
  });
});
