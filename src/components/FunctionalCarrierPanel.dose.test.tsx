// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — FunctionalCarrierPanel display when the dose estimate is unavailable
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/acoustic-dose", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/acoustic-dose")>();
  /** A tracker that, like one fed only silence, has no level to report. */
  class SilentTracker {
    ingestStereo() {
      return {
        sample_rate_hz: 48_000, frames_processed: 0, elapsed_seconds: 0, reference_spl_dba: 94, laeq_dbfs: null,
        estimated_laeq_dba: null, lex_8h_dba: null, dose_percent_80dba_8h: 0, status: "nominal", authority: actual.ACOUSTIC_DOSE_AUTHORITY,
      };
    }
  }
  return { ...actual, AcousticDoseTracker: SilentTracker };
});

import { FunctionalCarrierPanel } from "./FunctionalCarrierPanel";

afterEach(cleanup);

describe("FunctionalCarrierPanel without a level estimate", () => {
  it("shows a dash for the level, no daily dose and the tracker's own status", () => {
    render(<FunctionalCarrierPanel accountId="acct-silent" />);
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.getByText("0.0%")).toBeTruthy();
    expect(screen.getByText("nominal")).toBeTruthy();
  });
});
