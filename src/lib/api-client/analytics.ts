// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: practice analytics, goals, insights and charts

/**
 * Types and client methods for `/api/v1/analytics`: aggregate practice metrics, trend
 * directions, practice goals, generated insights and date-bucketed chart data. Every route
 * reads only the signed-in caller's own sessions.
 *
 * @module
 */
import { request } from "./transport";

/** Aggregate practice metrics, from the persisted session store. */
export interface AnalyticsMetrics {
  /** The caller's account identifier. */
  user_id: string;
  /**
   * The rolling UTC window used for totals. The progress summary separately uses
   * recent_records for its newest 100 records.
   */
  time_range: string;
  /** Number of sessions counted. */
  total_sessions: number;
  /** Number of those sessions marked completed. */
  completed_sessions: number;
  /** Summed session duration in minutes, to 1 decimal. */
  total_duration_min: number;
  /** Mean session duration in minutes, to 1 decimal; 0 without sessions. */
  avg_duration_min: number;
  /** Completed sessions divided by all sessions, 0–1 to 2 decimals; 0 without sessions. */
  completion_rate: number;
}

/** The half-over-half direction a metric is moving, with the sample size behind it. */
export interface AnalyticsTrend {
  /** The metric compared, as requested. */
  metric: string;
  /**
   * Whether the mean of the newer half of the caller's sessions, in time order, is above
   * (`improving`), below (`declining`) or equal to (`stable`) the older half's. Fewer than
   * two data points read as `stable`.
   */
  direction: "improving" | "declining" | "stable";
  /** Number of sessions that contributed a value. */
  data_points: number;
}

/** A practice goal with its progress toward a target. */
export interface AnalyticsGoal {
  /** Goal identifier. */
  goal_id: string;
  /** The owning account. */
  user_id: string;
  /** What the goal measures, as named when it was created. */
  goal_type: string;
  /** The value that achieves the goal. */
  target_value: number;
  /** Progress recorded so far. */
  current_value: number;
  /** Unit of both values; `sessions` unless another was given. */
  unit: string;
  /** ISO date the goal starts, or an empty string when unset. */
  start_date: string;
  /** ISO date the goal should be reached by, or an empty string when unset. */
  target_date: string;
  /** Whether the recorded progress has reached the target. */
  achieved: boolean;
}

/** The caller's practice goals. */
export interface AnalyticsGoalList {
  /** Up to 100 stored goals. */
  goals: AnalyticsGoal[];
}

/** A personalised insight generated from the caller's own session history. */
export interface AnalyticsInsight {
  /** Insight identifier, used to dismiss it. */
  insight_id: string;
  /** The owning account. */
  user_id: string;
  /**
   * Kind of insight: `milestone` (5, 10, 25, 50 or 100 recorded sessions) or `warning`
   * (the three most recent sessions were all incomplete).
   */
  insight_type: string;
  /** Short heading. */
  title: string;
  /** One-sentence explanation. */
  description: string;
  /** Urgency; generated insights are `high`. */
  priority: string;
  /** Suggested next steps. */
  action_items: string[];
  /** When the insight was generated, as an ISO 8601 UTC timestamp. */
  created_at: string;
  /** Always `false` in listings: dismissing an insight deletes it. */
  dismissed: boolean;
}

/** The caller's insights. */
export interface AnalyticsInsightList {
  /** Up to the requested number of stored insights. */
  insights: AnalyticsInsight[];
}

/** Acknowledgement that an insight was dismissed. */
export interface InsightDismissal {
  /** `true`; an unknown or foreign insight answers 404 instead. */
  dismissed: boolean;
}

/** One named series within a chart payload. */
export interface ChartDataset {
  /** Series name: the metric plotted. */
  label: string;
  /** One value per label, in the metric's unit (minutes for the duration metrics). */
  data: number[];
}

/** Day-bucketed data from all dated sessions within the requested window. */
export interface AnalyticsChart {
  /** Chart style echoed from the request: `line`, `bar` or `area`. */
  chart_type: string;
  /** Generated title, `<metric> over <range>`. */
  title: string;
  /**
   * Calendar dates (YYYY-MM-DD) of the session start times, ascending; days without
   * sessions are absent.
   */
  labels: string[];
  /** The plotted series; currently exactly one. */
  datasets: ChartDataset[];
  /** Rendering hints for the chart library. */
  options: Record<string, unknown>;
}

/** What a chart plots — matches the backend's supported metric set. */
export type ChartMetric =
  | "session_count"
  | "total_duration"
  | "avg_duration"
  | "completion_rate";
/** Rolling 1, 7, 30, 90 or 365 days, or full history under either all-time spelling. */
export type ChartRange = "today" | "week" | "month" | "quarter" | "year" | "all" | "all_time";

/** Client methods for the analytics routes, merged into the shared `api` object. */
export const analyticsApi = {
  /** Aggregate practice metrics over a time range (real, ORM-backed). */
  analyticsMetrics: (timeRange: ChartRange) =>
    request<AnalyticsMetrics>(
      `/api/v1/analytics/metrics?time_range=${encodeURIComponent(timeRange)}`,
      {},
      true,
    ),

  /** The half-over-half trend direction for a metric (duration | completion). */
  analyticsTrend: (metric: "duration" | "completion") =>
    request<AnalyticsTrend>(`/api/v1/analytics/trends?metric=${metric}`, {}, true),

  /** The caller's practice goals with progress toward each target. */
  analyticsGoals: () =>
    request<AnalyticsGoalList>("/api/v1/analytics/goals", {}, true),

  /** The caller's personalised insights (generated from their own sessions). */
  analyticsInsights: (limit = 10) =>
    request<AnalyticsInsightList>(
      `/api/v1/analytics/insights?limit=${limit}`,
      {},
      true,
    ),

  /** Dismiss an insight so it no longer surfaces. */
  dismissInsight: (insightId: string) =>
    request<InsightDismissal>(
      `/api/v1/analytics/insights/${encodeURIComponent(insightId)}/dismiss`,
      { method: "POST" },
      true,
    ),

  /** Time-bucketed chart data for the dashboard (line | bar | area). */
  analyticsChart: (
    metric: ChartMetric,
    timeRange: ChartRange,
    chartType: "line" | "bar" | "area" = "bar",
  ) =>
    request<AnalyticsChart>(
      "/api/v1/analytics/charts",
      {
        method: "POST",
        body: JSON.stringify({ chart_type: chartType, metric, time_range: timeRange }),
      },
      true,
    ),
};
