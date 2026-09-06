// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the session length and quality controls
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConsumerOutputProfile } from "@/lib/api";
import { QUALITY_PRESETS } from "@/lib/generators";
import { SessionControls } from "@/components/session/SessionControls";

const PROFILE = {
  adaptation_state: "measured",
  revision: 3,
  playback_allowed: true,
  render_sample_rate_hz: 48000,
  render_bit_depth: 24,
} as unknown as ConsumerOutputProfile;

afterEach(cleanup);

describe("SessionControls", () => {
  it("marks the chosen length and reports a new one", async () => {
    const onLengthChange = vi.fn();
    const user = userEvent.setup();
    render(
      <SessionControls
        lengthMin={5}
        onLengthChange={onLengthChange}
        quality={QUALITY_PRESETS[0]}
        onQualityChange={vi.fn()}
        outputProfile={null}
      />,
    );
    expect(screen.getByRole("button", { name: "5 min" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(screen.getByRole("button", { name: "10 min" }));
    expect(onLengthChange).toHaveBeenCalledWith(10);
  });

  it("offers the protocol's natural length as an explicit choice", async () => {
    const onLengthChange = vi.fn();
    const user = userEvent.setup();
    render(
      <SessionControls
        lengthMin="full"
        onLengthChange={onLengthChange}
        quality={QUALITY_PRESETS[0]}
        onQualityChange={vi.fn()}
        outputProfile={null}
      />,
    );
    expect(screen.getByRole("button", { name: "Full" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(screen.getByRole("button", { name: "2 min" }));
    expect(onLengthChange).toHaveBeenCalledWith(2);
  });

  it("reports the selected quality preset", async () => {
    const onQualityChange = vi.fn();
    const user = userEvent.setup();
    render(
      <SessionControls
        lengthMin={5}
        onLengthChange={vi.fn()}
        quality={QUALITY_PRESETS[0]}
        onQualityChange={onQualityChange}
        outputProfile={null}
      />,
    );
    const target = QUALITY_PRESETS[1];
    await user.selectOptions(screen.getByLabelText("Quality"), target.label);
    expect(onQualityChange).toHaveBeenCalledWith(target);
  });

  it("falls back to the conservative preset for an unrecognised quality label", async () => {
    const onQualityChange = vi.fn();
    render(
      <SessionControls
        lengthMin={5}
        onLengthChange={vi.fn()}
        quality={QUALITY_PRESETS[0]}
        onQualityChange={onQualityChange}
        outputProfile={null}
      />,
    );
    const select = screen.getByLabelText("Quality") as HTMLSelectElement;
    select.value = "not a preset";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onQualityChange).toHaveBeenCalledWith(QUALITY_PRESETS[0]);
  });

  it("locks quality to a measured output profile and says so", () => {
    render(
      <SessionControls
        lengthMin={5}
        onLengthChange={vi.fn()}
        quality={QUALITY_PRESETS[0]}
        onQualityChange={vi.fn()}
        outputProfile={PROFILE}
      />,
    );
    expect(screen.getByLabelText("Quality")).toBeDisabled();
    expect(screen.getByText(/Output profile measured · revision 3/)).toBeInTheDocument();
    expect(screen.getByText(/remain unverified/)).toBeInTheDocument();
  });

  it("states the conservative default when no profile has been measured", () => {
    render(
      <SessionControls
        lengthMin={5}
        onLengthChange={vi.fn()}
        quality={QUALITY_PRESETS[0]}
        onQualityChange={vi.fn()}
        outputProfile={null}
      />,
    );
    expect(screen.getByLabelText("Quality")).toBeEnabled();
    expect(screen.getByText(/No current output profile/)).toBeInTheDocument();
  });
});
