// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: the optional weekly audio schedule

/**
 * Types and client methods for `/api/v1/schedule`: the account's local wall-time schedule
 * preferences and the proposed weekly listening plan, with optional solar timing and
 * 90-minute ultradian blocks. Proposing a week sends no notifications.
 *
 * @module
 */
import { request } from "./transport";

/** Local wall-time preferences for the account's optional weekly audio plan. */
export interface AudioSchedulePreferences {
  /** IANA zone used for the account's weekly plan. */
  time_zone: string;
  /** Preferred local wake time. */
  wake_time: string;
  /** Preferred local sleep time. */
  sleep_time: string;
  /** Local start of the quiet-hours interval. */
  quiet_start: string;
  /** Local end of the quiet-hours interval. */
  quiet_end: string;
  /** Listening goals the account has enabled. */
  goals: ("focus" | "wind_down")[];
  /** Optional morningness-eveningness questionnaire score. */
  meq_score: number | null;
  /** Lead time used when making calendar reminders. */
  reminder_minutes: number;
  /** Rule switches selected by the account holder. */
  rules: Record<"quiet_hours" | "focus" | "wind_down" | "hrv_caution" | "rhr_caution" | "activity_caution", boolean>;
  /** Optional observer latitude in degrees north [-90, 90] for local solar timing. */
  latitude?: number | null;
  /** Optional observer longitude in degrees east [-180, 180] for local solar timing. */
  longitude?: number | null;
}

/** Apparent local solar timing computed via Meeus/NOAA 90.833-degree zenith equations. */
export interface AudioScheduleSolarDay {
  /** Local ISO calendar date. */
  day: string;
  /** IANA time zone. */
  time_zone: string;
  /** Observer latitude in degrees north. */
  latitude_deg: number;
  /** Observer longitude in degrees east. */
  longitude_deg: number;
  /** Daylight regime ("normal", "polar_day", or "polar_night"). */
  regime: "normal" | "polar_day" | "polar_night";
  /** Apparent solar noon ISO timestamp. */
  solar_noon: string;
  /** Apparent sunrise ISO timestamp, or null during polar day/night. */
  sunrise: string | null;
  /** Apparent sunset ISO timestamp, or null during polar day/night. */
  sunset: string | null;
  /** Daylight duration in minutes. */
  daylight_minutes: number;
  /** Solar declination in degrees at solar noon. */
  declination_deg: number;
  /** Equation of time in minutes at solar noon. */
  equation_of_time_minutes: number;
  /** Ephemeris model identifier. */
  model: string;
}

/** One Kleitman 90-minute BRAC focus, recovery, or wind-down block. */
export interface AudioScheduleUltradianBlock {
  /** One-based ultradian cycle index (0 for pre-sleep wind-down). */
  cycle_index: number;
  /** Block phase ("focus", "recovery", or "wind_down"). */
  phase: "focus" | "recovery" | "wind_down";
  /** Local block start ISO timestamp. */
  start: string;
  /** Local block end ISO timestamp. */
  end: string;
  /** Elapsed duration in minutes. */
  duration_minutes: number;
  /** Daylight window classification relative to solar day. */
  solar_window: string;
}

/** One local calendar day combining optional solar timing with 90-minute BRAC blocks. */
export interface AudioScheduleUltradianDay {
  /** Local ISO calendar date. */
  day: string;
  /** Computed solar day when paired coordinates were saved, else null. */
  solar_day: AudioScheduleSolarDay | null;
  /** Ordered local-timezone 90-minute BRAC focus/recovery/wind-down blocks. */
  brac_blocks: AudioScheduleUltradianBlock[];
}

/** One optional listening slot with the rule basis and calendar reminder instant. */
export interface AudioScheduleSlot {
  /** Stable slot identifier in the weekly response. */
  id: string;
  /** Listening goal assigned to this interval. */
  goal: "focus" | "wind_down";
  /** Planned start instant. */
  start: string;
  /** Planned end instant. */
  end: string;
  /** Calendar reminder instant preceding the slot. */
  remind_at: string;
  /** Server explanation for placing this slot. */
  basis: string;
  /** Whether a rule shortened the nominal interval. */
  shortened: boolean;
}

/** Account-scoped weekly plan, including active rule explanations and signal availability. */
export interface AudioScheduleWeek {
  /** First local date of the planned week. */
  week_start: string;
  /** IANA zone used for slot placement. */
  time_zone: string;
  /** Planned listening windows, possibly empty. */
  slots: AudioScheduleSlot[];
  /** Optional 7-day solar daylight & 90-minute Kleitman BRAC ultradian rhythm blocks. */
  ultradian_days?: AudioScheduleUltradianDay[];
  /** Rule decisions with the basis reported by the service. */
  rules: {
    /** Rule identifier. */
    id: string;
    /** Whether the account enabled the rule. */
    enabled: boolean;
    /** Evidence or preference used to evaluate the rule. */
    basis: string;
    /** Whether the rule affected this week's plan. */
    applied: boolean;
  }[];
  /** Available contextual signals; null means no usable reading. */
  signals: {
    /** Whether recent heart-rate variability is declining. */
    hrv_declining: boolean | null;
    /** Whether resting heart rate is rising. */
    rhr_rising: boolean | null;
    /** Whether recent activity exceeds the service's caution threshold. */
    high_activity: boolean | null;
  };
  /** Limitations displayed alongside the proposed plan. */
  disclaimer: string;
  /** How, if at all, a reminder is delivered. */
  reminder_delivery: string;
  /** Route offered for evaluating the plan. */
  evaluation_route: string;
}

/** Client methods for the schedule routes, merged into the shared `api` object. */
export const scheduleApi = {
  /** Read the caller's optional local-time audio schedule preferences. */
  schedulePreferences: () =>
    request<{
      /** Stored preferences, or null before the account saves them. */
      preferences: AudioSchedulePreferences | null;
    }>(
      "/api/v1/schedule/preferences", {}, true,
    ),

  /** Replace the caller's optional audio schedule preferences. */
  saveSchedulePreferences: (body: AudioSchedulePreferences) =>
    request<AudioSchedulePreferences>(
      "/api/v1/schedule/preferences",
      { method: "PUT", body: JSON.stringify(body) },
      true,
    ),

  /** Remove the caller's stored audio schedule preferences. */
  deleteSchedulePreferences: () =>
    request<{
      /** Whether the service removed the stored preference row. */
      deleted: boolean;
    }>(
      "/api/v1/schedule/preferences", { method: "DELETE" }, true,
    ),

  /** Propose one account-scoped week without sending notifications. */
  scheduleWeek: (
    weekStart?: string,
    options?: {
      /** Whether to include 90-minute BRAC ultradian days (server default: true). */
      includeBrac?: boolean;
      /** Optional observer latitude override in degrees north [-90, 90]. */
      latitude?: number;
      /** Optional observer longitude override in degrees east [-180, 180]. */
      longitude?: number;
    },
  ) => {
    const params = new URLSearchParams();
    if (weekStart) params.set("week_start", weekStart);
    if (options?.includeBrac !== undefined) {
      params.set("include_brac", options.includeBrac ? "true" : "false");
    }
    if (typeof options?.latitude === "number" && typeof options?.longitude === "number") {
      params.set("latitude", String(options.latitude));
      params.set("longitude", String(options.longitude));
    }
    const qs = params.toString();
    return request<AudioScheduleWeek>(`/api/v1/schedule/week${qs ? `?${qs}` : ""}`, {}, true);
  },
};
