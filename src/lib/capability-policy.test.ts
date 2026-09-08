// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Capability projection client contract tests
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseCapabilityProjection } from "./capability-policy";

const now = new Date("2026-09-08T12:00:00Z");
function projection() {
  return {
    schema_version: "capability-projection.v1", user_id: "paid-listener",
    rollout: { mode: "baseline", policy_version: "legacy-rights.v1", rights_version: "legacy-rights.v1", effective_at: null as string | null },
    listening: { tier: "PRO", max_duration_s: 7200, sessions_per_week: null, offline_allowed: true, valid_until: null },
    verified_at: now.toISOString(), refresh_after: "2026-09-08T12:01:00Z",
    catalogue_aliases: { expert_mode: "catalogue.expert-mode" },
    decisions: { "catalogue.expert-mode": { capability: "catalogue.expert-mode", effect: "allow", reason: "catalogue_eligible", scope: "catalogue", minimum_tier: "PREMIUM", requirements: [] } },
  };
}

afterEach(() => vi.useRealTimers());

describe("versioned caller policy", () => {
  it("adapts verified catalogue eligibility without granting runtime authority", () => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    const value = parseCapabilityProjection(projection());
    expect(value.user_id).toBe("paid-listener");
    expect(value.features.expert_mode.eligible).toBe(true);
    expect(value.refresh_after).toBe("2026-09-08T12:01:00.000Z");
    expect(value).not.toHaveProperty("decisions");
  });
  it("preserves a verified downgrade as denied catalogue eligibility", () => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    const value = projection();
    value.listening.tier = "FREE";
    value.decisions["catalogue.expert-mode"].effect = "deny";
    value.decisions["catalogue.expert-mode"].reason = "membership_required";
    expect(parseCapabilityProjection(value).features.expert_mode.eligible).toBe(false);
  });
  it("accepts explicit activation and scheduled baseline with bounded refresh", () => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    const active = projection();
    active.rollout = { ...active.rollout, mode: "current", policy_version: "current-rights.v1", effective_at: now.toISOString() };
    expect(parseCapabilityProjection(active).tier).toBe("PRO");
    const scheduled = projection();
    scheduled.rollout.mode = "current";
    scheduled.rollout.effective_at = "2026-09-08T12:00:30Z";
    scheduled.refresh_after = scheduled.rollout.effective_at;
    expect(parseCapabilityProjection(scheduled).tier).toBe("PRO");
  });
  it.each([
    { schema_version: "future" }, { user_id: "" }, { rollout: null },
    { rollout: { mode: "current" } }, { catalogue_aliases: {} },
    { decisions: {} }, { listening: {} }, { refresh_after: now.toISOString() },
    { refresh_after: "2026-09-08T12:01:01Z" }, { verified_at: "2026-09-08T12:00:06Z" },
    { verified_at: "2026-09-08T12:00:00" }, { verified_at: "invalidZ" },
    { catalogue_aliases: { expert_mode: "catalogue.other" } },
  ])("rejects incompatible, stale or substituted fields: %j", (update) => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    expect(() => parseCapabilityProjection({ ...projection(), ...update })).toThrow();
  });
  it("refuses an unconfigured activation and a cache crossing activation", () => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    const missing = projection(); missing.rollout.mode = "current";
    expect(() => parseCapabilityProjection(missing)).toThrow("activation");
    missing.rollout.effective_at = "2026-09-08T12:00:30Z";
    expect(() => parseCapabilityProjection(missing)).toThrow("activation");
  });
  it("refuses unavailable catalogue decisions rather than presenting free membership", () => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    const value = projection();
    value.decisions["catalogue.expert-mode"].effect = "unavailable";
    expect(() => parseCapabilityProjection(value)).toThrow("eligibility");
  });
});
