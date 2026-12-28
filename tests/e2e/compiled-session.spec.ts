// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-browser compiled-session cockpit and local-stop evidence

import { expect, test, type Page, type Route } from "@playwright/test";

const user = { id: "cockpit-e2e", email: "cockpit@fluctara.test", display_name: "Owner" };
const candidate = {
  candidate_id: "candidate.audio",
  display_name: "Calibrated audio",
  programme_id: "programme.focus",
  programme_version: "1.0.0",
  qualification_id: "qualification.audio.1",
  package_id: "package.audio",
  package_version: "1.0.0",
  package_sha256: "a".repeat(64),
  device_id: "device.audio.1",
  modality_ids: ["audio_air"],
  playback_template_id: "focus",
  playback_template_sha256: "b".repeat(64),
  created_at: "2026-08-11T12:00:00Z",
};
const capability = {
  descriptor_id: "device.audio.1",
  revision: 7,
  observed_at_ns: 1,
  identity: {
    runtime_device_id: "device.audio.1",
    manufacturer: "Local",
    model_name: "Audio output",
    firmware_version: "1.0.0",
    unknown_device: false,
  },
  state: "present",
  authority: "measured",
  permissions: [],
  channels: [],
  degraded_modes: [],
};
const qualification = {
  qualification_id: "qualification.audio.1",
  version: 3,
  status: "qualified",
  limitations: [],
  expires_at: "2030-01-01T00:00:00Z",
  target: {
    device_id: "device.audio.1",
    site_ids: ["ears"],
    protocol_id: "package.audio",
    protocol_version: "1.0.0",
    measure_ids: [],
    actuator_ids: ["audio.out"],
  },
};
const field = {
  field_id: "CTX-SENSOR-QUALITY",
  path: "context.sensor_quality",
  purpose_id: "PUR-DEVICE",
  state: "value",
  value: "good",
  source: "device_import",
  quality: "measured_with_quality",
  observed_at: "2026-08-11T12:00:00Z",
  expires_at: "2030-01-01T00:00:00Z",
  uncertainty: 0.1,
  method: "local",
  frame_id: "frame.1",
  explanation: "Current sensor quality",
  required_for_readiness: true,
};
const sovereignty = {
  schema_version: "fluctara.user-sovereignty.v1",
  body_and_sensory_profile: {
    profile_id: "profile.1",
    current_revision: 1,
    revisions: [],
  },
  context_profile: {
    context_id: "context.1",
    current_revision: 1,
    events: [],
    snapshot: {
      context_id: "context.1",
      revision: 1,
      as_of: "2026-08-11T12:00:00Z",
      fields: [field],
      missing_field_ids: [],
      expired_field_ids: [],
    },
  },
  field_deletion_tombstones: [],
  consent_decisions: [],
  derived_data_lineage: [],
  deletion_boundaries: [],
};
const readiness = {
  context_id: "context.1",
  revision: 1,
  state: "available",
  reasons: ["live_context_inputs_available"],
  fields: [field],
  missing_field_ids: [],
  expired_field_ids: [],
  user_stop_active: false,
  contraindication_refs: [],
  score: null,
};
const protocol = {
  id: "focus",
  template_sha256: "b".repeat(64),
  name: "Focus",
  category: "focus",
  difficulty: "beginner",
  total_duration_minutes: 5,
  popularity_score: 100,
  phases: [
    {
      name: "Settle",
      phase_type: "main",
      duration_minutes: 5,
      description: "Settle into the session",
      frequencies: {
        carrier_hz: 200,
        beat_hz: 10,
        modulation_depth: 0.5,
        pan_frequency: 0.1,
        volume: 0.7,
      },
      transition_time_seconds: 10,
    },
  ],
};
const compiled = {
  schema: "fluctara.personal-constraint-result.v1",
  selected_candidate_id: "candidate.audio",
  programme_id: "programme.focus",
  programme_version: "1.0.0",
  profile_revision: 1,
  context_revision: 1,
  capability_id: "device.audio.1",
  capability_revision: 7,
  qualification_id: "qualification.audio.1",
  qualification_version: 3,
  compile_at: "2026-08-11T12:01:00Z",
  constraint_sha256: "c".repeat(64),
  modalities: ["audio_air"],
  routes: [
    {
      channel_id: "audio.main",
      modality_id: "audio_air",
      site_id: "ears",
      actuator_id: "audio.out",
      physical_channel_ids: ["left", "right"],
    },
  ],
  duration_ns: 300_000_000_000,
  substitutions: [],
  calibration_requirements: [],
  warnings: [],
  explanation: [],
  compilation: {
    package_sha256: "a".repeat(64),
    inputs_sha256: "d".repeat(64),
    ir_sha256: "e".repeat(64),
    ir: {
      ir_id: "ir.audio.1",
      timing: { duration_ns: 300_000_000_000 },
      channels: [
        { channel_id: "audio.main", modality_id: "audio_air", site: { site_id: "ears" } },
      ],
    },
  },
};
const linkedEvidence = {
  graph: {
    schema: "fluctara.evidence-graph.v1",
    graph_id: "graph.delivery.1",
    revision: 2,
    subject_ref: "subject:0123456789abcdef0123456789abcdef",
    purpose_id: "self-regulation-session",
    recorded_at: "2026-08-11T12:03:00Z",
    previous_revision_digest: `sha256:${"1".repeat(64)}`,
    correction_reason: "outcome_withdrawn",
    causal_conclusion: "not_inferred",
    objects: [],
    relations: [],
  },
  revision_digest: `sha256:${"2".repeat(64)}`,
  summary: {
    graph_id: "graph.delivery.1",
    revision: 2,
    causal_conclusion: "not_inferred",
    missing_object_ids: ["measure.1"],
    withdrawn_object_ids: ["outcome.1"],
    contradictory_claim_ids: ["claim.1"],
  },
};

async function json(route: Route, value: unknown, status = 200) {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
}

async function installUser(page: Page) {
  await page.addInitScript((cachedUser) => {
    window.localStorage.setItem("fluctara_user", JSON.stringify(cachedUser));
  }, user);
}

type Mode =
  | "healthy"
  | "degraded"
  | "disconnected"
  | "unsafe"
  | "unqualified"
  | "stale"
  | "no_device";

async function installCockpitApi(page: Page, currentMode: () => Mode) {
  let eventCount = 0;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const mode = currentMode();
    if (path === "/api/v1/auth/me") return json(route, user);
    if (path === "/api/v1/personalization/constraint-candidates") {
      return json(route, mode === "no_device" ? [] : [candidate]);
    }
    if (path === "/api/v1/capabilities/devices") {
      const state = mode === "degraded" ? "degraded" : mode === "disconnected" ? "disconnected" : "present";
      return json(route, [{ ...capability, state }]);
    }
    if (path === "/api/v1/capabilities/visual-calibrations") return json(route, []);
    if (path === "/api/v1/privacy/sovereignty") return json(route, sovereignty);
    if (path === "/api/v1/context-profile/readiness-inputs") {
      if (mode === "unsafe") return json(route, { ...readiness, state: "blocked" });
      if (mode === "stale") {
        return json(route, {
          ...readiness,
          fields: [{ ...field, expires_at: "2020-01-01T00:00:00Z" }],
        });
      }
      return json(route, readiness);
    }
    if (path === "/api/v1/qualification/claims/qualification.audio.1") {
      return json(route, mode === "unqualified" ? { ...qualification, status: "revoked" } : qualification);
    }
    if (path === "/api/v1/protocols/templates") {
      return json(route, { protocols: [protocol], total: 1 });
    }
    if (path === "/api/v1/personalization/constraint-compile/registered") {
      const body = request.postDataJSON();
      expect(body.candidate_ids).toEqual(["candidate.audio"]);
      expect(body.candidates).toBeUndefined();
      return json(route, compiled);
    }
    if (path === "/api/v1/delivery/receipts" && request.method() === "POST") {
      return json(route, {
        receipt_id: "delivery.1",
        ir_id: "ir.audio.1",
        ir_digest: `sha256:${"e".repeat(64)}`,
        expected_channel_ids: ["audio.main"],
        event_count: 0,
        events: [],
        reconciliation: { status: "partial", channels: [] },
      }, 201);
    }
    if (path === "/api/v1/delivery/receipts/delivery.1/events") {
      const body = request.postDataJSON();
      if (body.checkpoint === "stopped") {
        return json(route, { detail: "receipt service offline" }, 503);
      }
      eventCount += 1;
      return json(route, {
        receipt_id: "delivery.1",
        ir_id: "ir.audio.1",
        ir_digest: `sha256:${"e".repeat(64)}`,
        expected_channel_ids: ["audio.main"],
        event_count: eventCount,
        events: [],
        reconciliation: {
          status: body.checkpoint === "delivered" ? "complete" : "partial",
          channels: [],
        },
      });
    }
    if (path === "/api/v1/session-history" && request.method() === "POST") {
      const body = request.postDataJSON();
      expect(body.receipt_id).toBe("delivery.1");
      expect(body.expected_constraint_sha256).toBe(compiled.constraint_sha256);
      expect(body.expected_ir_sha256).toBe(compiled.compilation.ir_sha256);
      expect(body.command.candidate_ids).toEqual(["candidate.audio"]);
      return json(route, { history_id: "history.1" }, 201);
    }
    if (path === "/api/v1/evidence-graphs") {
      const url = new URL(request.url());
      expect(url.searchParams.get("object_kind")).toBe("delivery_receipt");
      expect(url.searchParams.get("object_id")).toBe("delivery.1");
      return json(route, [linkedEvidence]);
    }
    if (path === "/api/v1/stream/tokens") {
      return json(route, {
        token: "cockpit",
        url: "/api/v1/stream/audio?token=cockpit",
        expires_in: 600,
        content_type: "audio/wav",
      });
    }
    if (path === "/api/v1/stream/audio") {
      return route.fulfill({ status: 200, contentType: "audio/wav", body: Buffer.alloc(44) });
    }
    return json(route, { detail: "Not found" }, 404);
  });
}

test.describe("compiled-session cockpit", () => {
  test("shows every governed preflight state without presenting stale data as live", async ({
    page,
  }) => {
    let mode: Mode = "healthy";
    await installUser(page);
    await installCockpitApi(page, () => mode);
    await page.goto("/session");
    const state = page.locator("[data-state]");
    await expect(state).toHaveAttribute("data-state", "healthy");
    await expect(page.getByRole("button", { name: "Compile current setup" })).toBeEnabled();

    for (const next of [
      "degraded",
      "disconnected",
      "unsafe",
      "unqualified",
      "stale",
      "no_device",
    ] as const) {
      mode = next;
      await page.getByRole("button", { name: "Refresh preflight" }).click();
      await expect(state).toHaveAttribute(
        "data-state",
        next === "stale" ? "unavailable" : next,
      );
    }
    await expect(page.getByRole("heading", { name: "No-device mode" })).toBeVisible();
    await expect(page.getByText(/not labelled as compiled or confirmed delivery/i)).toBeVisible();
  });

  test("compiles identities, reconciles observed play, and stops locally during outage", async ({
    page,
  }) => {
    await installUser(page);
    await installCockpitApi(page, () => "healthy");
    await page.goto("/session");
    await page.getByRole("button", { name: "Compile current setup" }).click();
    await expect(page.getByRole("heading", { name: "Compiled route" })).toBeVisible();
    await expect(page.getByText(/Saved as an original record/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Open history" })).toHaveAttribute(
      "href",
      "/history#history.1",
    );
    await expect(page.getByText(/Playback has not started/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "What happened" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Session evidence timeline" })).toBeVisible();
    await expect(page.getByText(/corrected: outcome withdrawn/i)).toBeVisible();
    await expect(page.getByText(/Missing 1 · withdrawn 1 · contradictory claims 1/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Export this record" })).toBeVisible();

    await page.locator("audio").dispatchEvent("play");
    await expect(page.getByText(/delivery receipt reconciled/i)).toBeVisible();
    const nowPlaying = page.getByRole("region", { name: "Now playing" });
    await expect(nowPlaying).toContainText("Compiled session");
    await page.getByRole("main").getByRole("button", { name: "Stop" }).click();
    await expect(page.getByText("Stopped locally.")).toBeVisible();
    await expect(nowPlaying).toHaveCount(0);
    await expect(page.getByText(/session is stopped locally; the receipt update failed/i)).toBeVisible();
  });

  test("keeps compiled playback across navigation and closes receipts on bar stop and off-page natural end", async ({
    page,
  }) => {
    function pcmWav(durationS: number): Buffer {
      const sampleRate = 8_000;
      const frames = Math.max(1, Math.round(sampleRate * durationS));
      const dataSize = frames * 2;
      const wav = Buffer.alloc(44 + dataSize);
      wav.write("RIFF", 0);
      wav.writeUInt32LE(36 + dataSize, 4);
      wav.write("WAVEfmt ", 8);
      wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20);
      wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(sampleRate, 24);
      wav.writeUInt32LE(sampleRate * 2, 28);
      wav.writeUInt16LE(2, 32);
      wav.writeUInt16LE(16, 34);
      wav.write("data", 36);
      wav.writeUInt32LE(dataSize, 40);
      for (let i = 0; i < frames; i += 1) {
        const sample = Math.round(6_000 * Math.sin((2 * Math.PI * 220 * i) / sampleRate));
        wav.writeInt16LE(sample, 44 + i * 2);
      }
      return wav;
    }

    // Far longer than either journey needs, so the audio never ends before a page has opened.
    const wavDurationS = 60;
    let take = 1;
    let eventCount = 0;
    let awardCalls = 0;
    const recordedEvents: Array<{ checkpoint: string; reason_code: string | null }> = [];

    await installUser(page);
    await page.route("**/api/v1/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === "/api/v1/auth/me") return json(route, user);
      if (path === "/api/v1/membership/listening") {
        return json(route, {
          policy: {
            tier: "PRO",
            max_duration_s: 28_800,
            sessions_per_week: null,
            offline_allowed: false,
            valid_until: null,
          },
          usage: { used: 0, limit: null, remaining: null, resets_at: "2030-01-01T00:00:00Z" },
        });
      }
      if (path.startsWith("/api/v1/membership/listening/admissions/")) {
        return json(route, { ok: true });
      }
      if (path === "/api/v1/personalization/constraint-candidates") return json(route, [candidate]);
      if (path === "/api/v1/capabilities/devices") return json(route, [capability]);
      if (path === "/api/v1/capabilities/visual-calibrations") return json(route, []);
      if (path === "/api/v1/privacy/sovereignty") return json(route, sovereignty);
      if (path === "/api/v1/context-profile/readiness-inputs") return json(route, readiness);
      if (path === "/api/v1/qualification/claims/qualification.audio.1") return json(route, qualification);
      if (path === "/api/v1/protocols/templates") return json(route, { protocols: [protocol], total: 1 });
      if (path === "/api/v1/personalization/constraint-compile/registered") return json(route, compiled);
      if (path === "/api/v1/delivery/receipts" && request.method() === "POST") {
        eventCount = 0;
        return json(
          route,
          {
            receipt_id: "delivery.1",
            ir_id: "ir.audio.1",
            ir_digest: `sha256:${"e".repeat(64)}`,
            expected_channel_ids: ["audio.main"],
            event_count: 0,
            events: [],
            reconciliation: { status: "partial", channels: [] },
          },
          201,
        );
      }
      if (path === "/api/v1/delivery/receipts/delivery.1/events") {
        const body = request.postDataJSON() as { checkpoint: string; reason_code?: string | null };
        recordedEvents.push({ checkpoint: body.checkpoint, reason_code: body.reason_code ?? null });
        eventCount += 1;
        return json(route, {
          receipt_id: "delivery.1",
          ir_id: "ir.audio.1",
          ir_digest: `sha256:${"e".repeat(64)}`,
          expected_channel_ids: ["audio.main"],
          event_count: eventCount,
          events: [],
          reconciliation: {
            status: body.checkpoint === "compiled" ? "partial" : "complete",
            channels: [],
          },
        });
      }
      if (path === "/api/v1/session-history" && request.method() === "POST") {
        return json(route, { history_id: "history.1" }, 201);
      }
      if (path === "/api/v1/session-history" && request.method() === "GET") {
        return json(route, { items: [], next_cursor: null });
      }
      if (path === "/api/v1/gamification/sessions/history.1/award") {
        awardCalls += 1;
        return json(route, {
          new_seconds: 300,
          xp: 50,
          coins: 1,
          session_counted: true,
          achievements_earned: ["first_session"],
          progress: {},
        });
      }
      if (path === "/api/v1/evidence-graphs") return json(route, [linkedEvidence]);
      if (path === "/api/v1/stream/tokens") {
        return json(route, {
          token: "cockpit",
          url: "/api/v1/stream/audio?token=cockpit",
          expires_in: 600,
          content_type: "audio/wav",
        });
      }
      if (path === "/api/v1/stream/activate") {
        return json(route, {
          admission_id: "adm-cockpit",
          url: `/api/v1/stream/audio?token=cockpit&d=${wavDurationS}&take=${take}`,
        });
      }
      if (path === "/api/v1/stream/audio") {
        return route.fulfill({
          status: 200,
          contentType: "audio/wav",
          body: pcmWav(wavDurationS),
        });
      }
      return json(route, { detail: "Not found" }, 404);
    });

    // Journey 1: Start real compiled audio on /session, navigate away to /history, stop from the bar, verify closed receipt.
    await page.goto("/session");
    await page.getByRole("button", { name: "Compile current setup" }).click();
    await expect(page.getByText(/Playback has not started/)).toBeVisible();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByText(/delivery receipt reconciled/i)).toBeVisible();

    const nowPlaying = page.getByRole("region", { name: "Now playing" });
    await expect(nowPlaying).toContainText("Compiled session");
    await expect(nowPlaying.getByRole("link", { name: "Open session" })).toHaveCount(0);

    await page.getByRole("link", { name: "Review session history, comparisons, notes and recovery" }).click();
    await expect(page).toHaveURL(/\/history$/);
    await expect(nowPlaying).toContainText("Compiled session");
    const returnLink = nowPlaying.getByRole("link", { name: "Open session" });
    await expect(returnLink).toHaveAttribute("href", "/session");

    await nowPlaying.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(nowPlaying).toHaveCount(0);
    await expect
      .poll(() => recordedEvents.at(-1))
      .toEqual({ checkpoint: "stopped", reason_code: "user_local_stop" });
    await expect.poll(() => awardCalls).toBe(1);

    await page.getByRole("banner").getByRole("link", { name: "Fluctara" }).click();
    await expect(page).toHaveURL(/\/session$/);
    await expect(page.getByText("Stopped locally; receipt updated.")).toBeVisible();
    await expect(page.getByText(/Session time recorded: 5 min, \+50 XP/)).toBeVisible();

    // Journey 2: Recompile the same setup, start playback, navigate away to /history, and let it end naturally off-page.
    take = 2;
    recordedEvents.length = 0;
    await page.getByRole("button", { name: "Compile current setup" }).click();
    await expect(page.getByText(/Playback has not started/)).toBeVisible();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(nowPlaying).toContainText("Compiled session");

    await page.getByRole("link", { name: "Review session history, comparisons, notes and recovery" }).click();
    await expect(page).toHaveURL(/\/history$/);
    await expect(nowPlaying.getByRole("link", { name: "Open session" })).toHaveAttribute(
      "href",
      "/session",
    );

    // The page is open and the audio still plays: let the rest pass quickly and end by itself.
    await page.locator("audio").evaluate((audio: HTMLAudioElement) => { audio.playbackRate = 16; });
    await expect(nowPlaying).toHaveCount(0);
    await expect
      .poll(() => recordedEvents.at(-1))
      .toEqual({ checkpoint: "stopped", reason_code: "audio.local_ended" });
    await expect.poll(() => awardCalls).toBe(2);

    await page.getByRole("banner").getByRole("link", { name: "Fluctara" }).click();
    await expect(page).toHaveURL(/\/session$/);
    await expect(page.getByText("Playback complete locally; receipt updated.")).toBeVisible();
  });
});
