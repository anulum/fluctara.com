// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Display profile list validation and passport link tests
import { afterEach, describe, expect, it, vi } from "vitest";

const authenticatedJson = vi.fn();
vi.mock("./api", () => ({ authenticatedJson: (...args: unknown[]) => authenticatedJson(...args) }));

import { displayProfileJson } from "@/components/calibration/calibration-fixtures";
import { calibrationDisplaysApi, displayLink, parseDisplayProfiles, profileExpired } from "./calibration-displays";

afterEach(() => authenticatedJson.mockReset());

describe("parseDisplayProfiles", () => {
  it("keeps what the link needs from each profile", () => {
    expect(parseDisplayProfiles([displayProfileJson()])).toEqual([{
      profileId: "visual.profile.display-1",
      profileSha256: "c".repeat(64),
      displayId: "studio-monitor",
      instrumentId: "colorimeter-7",
      measuredAt: "2026-11-01T10:00:00Z",
      expiresAt: "2099-01-01T00:00:00Z",
    }]);
    expect(parseDisplayProfiles([])).toEqual([]);
  });

  it.each([
    ["a non-list", { profiles: [] }, "Invalid display profile list"],
    ["a non-object entry", ["profile"], "Invalid display profile"],
    ["a missing input", [displayProfileJson({ input: null })], "Invalid display profile input"],
    ["an unsafe id", [displayProfileJson({}, { profile_id: "Display 1" })], "Invalid display profile id"],
    ["a short digest", [displayProfileJson({ profile_sha256: "abc" })], "Invalid display profile digest"],
    ["a blank display", [displayProfileJson({}, { display_id: "  " })], "Invalid display"],
    ["an overlong instrument", [displayProfileJson({}, { instrument_id: "x".repeat(201) })], "Invalid instrument"],
    ["a naive measurement time", [displayProfileJson({}, { measured_at: "2026-11-01T10:00:00" })], "Invalid measurement time"],
    ["an unreadable expiry", [displayProfileJson({}, { expires_at: "soon+00:00" })], "Invalid expiry time"],
  ])("refuses %s", (_name, value, message) => {
    expect(() => parseDisplayProfiles(value)).toThrow(message);
  });
});

describe("display link", () => {
  it("expires at the stated instant and names the exact profile revision as its source", () => {
    const [option] = parseDisplayProfiles([displayProfileJson()]);
    const expiry = Date.parse(option.expiresAt);
    expect(profileExpired(option, expiry - 1)).toBe(false);
    expect(profileExpired(option, expiry)).toBe(true);
    expect(displayLink(option)).toEqual({
      measured_at: "2026-11-01T10:00:00Z",
      source_record_id: `visual.sha256:${"c".repeat(64)}`,
      visual_calibration_profile_id: "visual.profile.display-1",
      provenance: "instrument_measured",
    });
  });

  it("reads the caller's profiles through the authenticated client", async () => {
    const signal = new AbortController().signal;
    authenticatedJson.mockResolvedValueOnce([displayProfileJson()]);
    expect(await calibrationDisplaysApi.list(signal)).toHaveLength(1);
    expect(authenticatedJson).toHaveBeenCalledWith("/api/v1/capabilities/visual-calibrations", { signal });
  });
});
