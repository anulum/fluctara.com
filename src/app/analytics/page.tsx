// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Analytics dashboard: real practice metrics, trends, goals and
// insights computed from the caller's persisted session history. No fabricated
// data — a user with no sessions sees honest empty states, not invented numbers.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import {
  api,
  type AnalyticsChart,
  type AnalyticsGoal,
  type AnalyticsInsight,
  type AnalyticsMetrics,
  type AnalyticsTrend,
  type ChartMetric,
  type ChartRange,
} from "@/lib/api";
import { AppHeader } from "@/components/AppHeader";

const RANGES = ["today", "week", "month", "quarter", "year", "all_time"] as const;
type Range = (typeof RANGES)[number];

const CHART_METRICS: { key: ChartMetric; label: string }[] = [
  { key: "session_count", label: "Sessions" },
  { key: "total_duration", label: "Total minutes" },
  { key: "avg_duration", label: "Avg minutes" },
  { key: "completion_rate", label: "Completion %" },
];

function rangeLabel(r: Range): string {
  return r === "all_time" ? "All time" : r.charAt(0).toUpperCase() + r.slice(1);
}

/** The metrics range has six steps; the chart endpoint only accepts four. */
function toChartRange(r: Range): ChartRange {
  return r === "today" || r === "week" || r === "month" ? r : "all";
}

function prettyGoalType(t: string): string {
  return t.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

const PRIORITY_BORDER: Record<string, string> = {
  high: "border-red-500/40",
  medium: "border-amber-500/40",
  low: "border-border",
};

/** The set of readings that load and render as one unit. */
interface DashData {
  metrics: AnalyticsMetrics;
  durationTrend: AnalyticsTrend;
  completionTrend: AnalyticsTrend;
  chart: AnalyticsChart;
}

const TREND_GLYPH: Record<AnalyticsTrend["direction"], string> = {
  improving: "↑",
  declining: "↓",
  stable: "→",
};
const TREND_TONE: Record<AnalyticsTrend["direction"], string> = {
  improving: "text-emerald-400",
  declining: "text-red-400",
  stable: "text-muted",
};

/** Direction badge for a half-over-half trend. */
function TrendBadge({ label, trend }: { label: string; trend: AnalyticsTrend }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className={`font-mono text-2xl ${TREND_TONE[trend.direction]}`}>
        {TREND_GLYPH[trend.direction]} {trend.direction}
      </p>
      <p className="text-[10px] uppercase tracking-wide text-muted">
        {label} · {trend.data_points} pts
      </p>
    </div>
  );
}

/** A dependency-free bar chart rendered from the backend chart payload. */
function BarChart({ chart }: { chart: AnalyticsChart }) {
  const data = chart.datasets[0]?.data ?? [];
  if (data.length === 0) {
    return <p className="text-sm text-muted">No data points in this range yet.</p>;
  }
  // Floor the denominator at 1 so an all-zero range still divides cleanly.
  const max = Math.max(...data, 1);
  return (
    <div>
      <p className="text-sm font-medium">{chart.title}</p>
      <div className="mt-3 flex h-40 items-end gap-1" role="img" aria-label={chart.title}>
        {data.map((v, i) => (
          <div
            key={i}
            className="flex-1 rounded-t bg-gradient-to-t from-accent/40 to-accent"
            style={{ height: `${Math.max((v / max) * 100, 1)}%` }}
            title={`${chart.labels[i] ?? i}: ${v}`}
          />
        ))}
      </div>
    </div>
  );
}

function metricCard(value: string, label: string) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="font-mono text-3xl">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

/** Account-scoped analytics dashboard displaying persisted metrics, trends, goals and insights. */
export default function AnalyticsPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const [range, setRange] = useState<Range>("month");
  const [chartMetric, setChartMetric] = useState<ChartMetric>("session_count");
  // The metrics, both trends and the chart always arrive together, so they live
  // in one object that is either wholly absent (still loading) or wholly present
  // — no per-field null guards, no unreachable defensive branches.
  const [dash, setDash] = useState<DashData | null>(null);
  const [goals, setGoals] = useState<AnalyticsGoal[]>([]);
  const [insights, setInsights] = useState<AnalyticsInsight[]>([]);
  const [error, setError] = useState<string | null>(null);
  const chartMetricRef = useRef(chartMetric);
  const loadEpochRef = useRef(0);
  const chartEpochRef = useRef(0);

  useEffect(() => {
    chartMetricRef.current = chartMetric;
  }, [chartMetric]);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  // All setState happens inside the promise callbacks (never synchronously in
  // the effect body) so a range change cannot trigger a cascading render.
  // Monotonic request epochs discard stale responses and errors from superseded
  // range switches, chart metric changes, account changes, or unmount.
  const load = useCallback((r: Range) => {
    const epoch = ++loadEpochRef.current;
    const chartEpoch = ++chartEpochRef.current;
    return Promise.all([
      api.analyticsMetrics(r),
      api.analyticsTrend("duration"),
      api.analyticsTrend("completion"),
      api.analyticsGoals(),
      api.analyticsInsights(8),
      api.analyticsChart(chartMetricRef.current, toChartRange(r)),
    ])
      .then(([metrics, durationTrend, completionTrend, g, ins, chart]) => {
        if (epoch !== loadEpochRef.current) return;
        setDash((prev) => ({
          metrics,
          durationTrend,
          completionTrend,
          chart: prev && chartEpoch !== chartEpochRef.current ? prev.chart : chart,
        }));
        setGoals(g.goals);
        setInsights(ins.insights);
        setError(null);
      })
      .catch((e) => {
        if (epoch !== loadEpochRef.current) return;
        setError(e instanceof Error ? e.message : "Could not load analytics");
      });
  }, []);

  const loadChart = useCallback(async (r: Range, metric: ChartMetric) => {
    const chartEpoch = ++chartEpochRef.current;
    try {
      const chart = await api.analyticsChart(metric, toChartRange(r));
      if (chartEpoch !== chartEpochRef.current) return;
      setDash((prev) => (prev ? { ...prev, chart } : prev));
    } catch (e) {
      if (chartEpoch !== chartEpochRef.current) return;
      setError(e instanceof Error ? e.message : "Could not load chart");
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void load(range);
    return () => {
      loadEpochRef.current += 1;
      chartEpochRef.current += 1;
    };
  }, [user, range, load]);

  const selectRange = (r: Range) => setRange(r);

  const selectChartMetric = (metric: ChartMetric) => {
    setChartMetric(metric);
    void loadChart(range, metric);
  };

  const dismiss = async (id: string) => {
    try {
      await api.dismissInsight(id);
      setInsights((prev) => prev.filter((i) => i.insight_id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not dismiss insight");
    }
  };

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Analytics</h2>
        <p className="mt-1 text-sm text-muted">
          Your real practice metrics, trends, goals and insights — computed from your
          recorded sessions. Nothing here is invented: with no sessions yet, the numbers
          stay at zero until you practise.
        </p>

        {/* Time range */}
        <div className="mt-5 flex flex-wrap gap-2">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => selectRange(r)}
              className={`rounded-full border px-3 py-1 text-xs ${
                range === r ? "border-accent bg-accent/10" : "border-border bg-surface"
              }`}
            >
              {rangeLabel(r)}
            </button>
          ))}
        </div>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {!dash ? (
          !error && <p className="mt-6 text-sm text-muted">Loading…</p>
        ) : (
          <>
            {/* Metric cards */}
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {metricCard(String(dash.metrics.total_sessions), "Total sessions")}
              {metricCard(
                `${Math.round(dash.metrics.completion_rate * 100)}%`,
                "Completion rate",
              )}
              {metricCard(dash.metrics.total_duration_min.toFixed(0), "Total minutes")}
              {metricCard(
                dash.metrics.avg_duration_min.toFixed(1),
                "Avg minutes / session",
              )}
            </div>

            {/* Trends */}
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <TrendBadge label="Duration trend" trend={dash.durationTrend} />
              <TrendBadge label="Completion trend" trend={dash.completionTrend} />
            </div>

            {/* Chart */}
            <section className="mt-6 rounded-xl border border-border bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Activity
                </h3>
                <div className="flex flex-wrap gap-1">
                  {CHART_METRICS.map((cm) => (
                    <button
                      key={cm.key}
                      onClick={() => selectChartMetric(cm.key)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] ${
                        chartMetric === cm.key
                          ? "border-accent bg-accent/10"
                          : "border-border bg-bg"
                      }`}
                    >
                      {cm.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-4">
                <BarChart chart={dash.chart} />
              </div>
            </section>

            {/* Goals */}
            <section className="mt-6">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Goals
              </h3>
              {goals.length === 0 ? (
                <p className="mt-2 text-sm text-muted">
                  No goals set yet — set one to track your progress.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {goals.map((g) => {
                    const pct =
                      g.target_value > 0
                        ? Math.min((g.current_value / g.target_value) * 100, 100)
                        : 0;
                    return (
                      <div
                        key={g.goal_id}
                        className="rounded-xl border border-border bg-surface p-4"
                      >
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium">{prettyGoalType(g.goal_type)}</span>
                          <span className="font-mono text-xs text-muted">
                            {g.current_value} / {g.target_value} {g.unit}
                          </span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-bg">
                          <div
                            className={`h-full rounded-full ${
                              g.achieved ? "bg-emerald-400" : "bg-accent"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {g.achieved && (
                          <p className="mt-1 text-[11px] text-emerald-400">Achieved</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Insights */}
            <section className="mt-6">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Insights
              </h3>
              {insights.length === 0 ? (
                <p className="mt-2 text-sm text-muted">
                  {dash.metrics.total_sessions > 0
                    ? "No new insights right now."
                    : "Insights appear once you have recorded sessions to learn from."}
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {insights.map((ins) => (
                    <div
                      key={ins.insight_id}
                      className={`rounded-xl border bg-surface p-4 ${
                        PRIORITY_BORDER[ins.priority] ?? "border-border"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">{ins.title}</p>
                          <p className="mt-0.5 text-xs text-muted">{ins.description}</p>
                        </div>
                        <button
                          onClick={() => void dismiss(ins.insight_id)}
                          aria-label={`Dismiss ${ins.title}`}
                          className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted hover:text-fg"
                        >
                          Dismiss
                        </button>
                      </div>
                      {ins.action_items.length > 0 && (
                        <ul className="mt-2 list-disc pl-5 text-xs text-muted">
                          {ins.action_items.map((a, i) => (
                            <li key={i}>{a}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
