// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the analytics dashboard
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1" } as { id: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  analyticsMetrics: vi.fn(),
  analyticsTrend: vi.fn(),
  analyticsGoals: vi.fn(),
  analyticsInsights: vi.fn(),
  analyticsChart: vi.fn(),
  dismissInsight: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import AnalyticsPage from "./page";

const METRICS = {
  user_id: "1",
  time_range: "month",
  total_sessions: 12,
  completed_sessions: 10,
  total_duration_min: 240,
  avg_duration_min: 20,
  completion_rate: 0.83,
};
const GOAL = {
  goal_id: "g1",
  user_id: "1",
  goal_type: "stress_reduction",
  target_value: 10,
  current_value: 4,
  unit: "sessions",
  start_date: "",
  target_date: "",
  achieved: false,
};
const INSIGHT = {
  insight_id: "i1",
  user_id: "1",
  insight_type: "milestone",
  title: "Five-day streak",
  description: "You practised five days running.",
  priority: "high",
  action_items: ["Keep your streak going"],
  created_at: "",
  dismissed: false,
};
const CHART = {
  chart_type: "bar",
  title: "Sessions over month",
  labels: ["2026-06-01", "2026-06-02"],
  datasets: [{ label: "Sessions", data: [2, 3] }],
  options: {},
};

function primeHappyPath() {
  apiMock.analyticsMetrics.mockResolvedValue(METRICS);
  apiMock.analyticsTrend.mockImplementation((metric: string) =>
    Promise.resolve({
      metric,
      direction: metric === "duration" ? "improving" : "stable",
      data_points: 6,
    }),
  );
  apiMock.analyticsGoals.mockResolvedValue({ goals: [GOAL] });
  apiMock.analyticsInsights.mockResolvedValue({ insights: [INSIGHT] });
  apiMock.analyticsChart.mockResolvedValue(CHART);
  apiMock.dismissInsight.mockResolvedValue({ dismissed: true });
}

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1" };
  authState.hydrated = true;
  Object.values(apiMock).forEach((f) => f.mockReset());
  primeHappyPath();
});
afterEach(() => cleanup());

describe("AnalyticsPage", () => {
  it("redirects to /login without a user", () => {
    authState.user = null;
    render(<AnalyticsPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("shows a loader until hydrated", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<AnalyticsPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("loads metrics, trends, chart, goals and insights on mount", async () => {
    render(<AnalyticsPage />);
    await waitFor(() => expect(apiMock.analyticsMetrics).toHaveBeenCalledWith("month"));
    // Metric cards
    expect(await screen.findByText("12")).toBeInTheDocument();
    expect(screen.getByText("83%")).toBeInTheDocument();
    // Trend direction
    expect(screen.getByText(/improving/)).toBeInTheDocument();
    // Chart title
    expect(screen.getByText("Sessions over month")).toBeInTheDocument();
    // Goal progress label + insight
    expect(screen.getByText("4 / 10 sessions")).toBeInTheDocument();
    expect(screen.getByText("Five-day streak")).toBeInTheDocument();
    expect(screen.getByText("Keep your streak going")).toBeInTheDocument();
  });

  it("re-fetches metrics for the selected time range", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);
    await screen.findByText("12");
    apiMock.analyticsMetrics.mockClear();
    await user.click(screen.getByRole("button", { name: "Week" }));
    await waitFor(() => expect(apiMock.analyticsMetrics).toHaveBeenCalledWith("week"));
  });

  it("re-fetches only the chart when the chart metric changes", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);
    await screen.findByText("Sessions over month");
    apiMock.analyticsChart.mockClear();
    apiMock.analyticsMetrics.mockClear();
    await user.click(screen.getByRole("button", { name: "Total minutes" }));
    await waitFor(() =>
      expect(apiMock.analyticsChart).toHaveBeenCalledWith("total_duration", "month"),
    );
    // Switching the chart metric must not re-pull the whole dashboard.
    expect(apiMock.analyticsMetrics).not.toHaveBeenCalled();
  });

  it("requests the same window for charts and totals on every long range", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);
    await screen.findByText("12");
    for (const [label, range] of [
      ["Quarter", "quarter"],
      ["Year", "year"],
      ["All time", "all_time"],
    ] as const) {
      await user.click(screen.getByRole("button", { name: label }));
      await waitFor(() => {
        expect(apiMock.analyticsMetrics).toHaveBeenLastCalledWith(range);
        expect(apiMock.analyticsChart).toHaveBeenLastCalledWith("session_count", range);
      });
    }
  });

  it("dismisses an insight and removes it from the list", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);
    await screen.findByText("Five-day streak");
    await user.click(screen.getByRole("button", { name: "Dismiss Five-day streak" }));
    expect(apiMock.dismissInsight).toHaveBeenCalledWith("i1");
    await waitFor(() =>
      expect(screen.queryByText("Five-day streak")).not.toBeInTheDocument(),
    );
  });

  it("shows an honest empty insights state with no sessions", async () => {
    apiMock.analyticsMetrics.mockResolvedValue({ ...METRICS, total_sessions: 0 });
    apiMock.analyticsInsights.mockResolvedValue({ insights: [] });
    render(<AnalyticsPage />);
    expect(
      await screen.findByText(
        "Insights appear once you have recorded sessions to learn from.",
      ),
    ).toBeInTheDocument();
  });

  it("surfaces a load error", async () => {
    apiMock.analyticsMetrics.mockRejectedValueOnce(new Error("offline"));
    render(<AnalyticsPage />);
    expect(await screen.findByText("offline")).toBeInTheDocument();
  });

  it("shows an empty-chart message when a range has no data points", async () => {
    apiMock.analyticsChart.mockResolvedValue({
      ...CHART,
      datasets: [{ label: "Sessions", data: [] }],
    });
    render(<AnalyticsPage />);
    expect(
      await screen.findByText("No data points in this range yet."),
    ).toBeInTheDocument();
  });

  it("renders a declining trend distinctly", async () => {
    apiMock.analyticsTrend.mockImplementation((metric: string) =>
      Promise.resolve({ metric, direction: "declining", data_points: 4 }),
    );
    render(<AnalyticsPage />);
    expect(await screen.findAllByText(/declining/)).toHaveLength(2);
  });

  it("marks an achieved goal", async () => {
    apiMock.analyticsGoals.mockResolvedValue({
      goals: [{ ...GOAL, current_value: 10, achieved: true }],
    });
    render(<AnalyticsPage />);
    expect(await screen.findByText("Achieved")).toBeInTheDocument();
  });

  it("surfaces an error when the chart metric fails to load", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);
    await screen.findByText("Sessions over month");
    apiMock.analyticsChart.mockRejectedValueOnce(new Error("chart down"));
    await user.click(screen.getByRole("button", { name: "Avg minutes" }));
    expect(await screen.findByText("chart down")).toBeInTheDocument();
    apiMock.analyticsChart.mockRejectedValueOnce("non-error chart failure");
    await user.click(screen.getByRole("button", { name: "Total minutes" }));
    expect(await screen.findByText("Could not load chart")).toBeInTheDocument();
  });

  it("keeps the insight and reports an error if dismiss fails", async () => {
    apiMock.dismissInsight.mockRejectedValueOnce(new Error("dismiss failed"));
    const user = userEvent.setup();
    render(<AnalyticsPage />);
    await screen.findByText("Five-day streak");
    await user.click(screen.getByRole("button", { name: "Dismiss Five-day streak" }));
    expect(await screen.findByText("dismiss failed")).toBeInTheDocument();
    expect(screen.getByText("Five-day streak")).toBeInTheDocument();
    apiMock.dismissInsight.mockRejectedValueOnce("non-error dismiss failure");
    await user.click(screen.getByRole("button", { name: "Dismiss Five-day streak" }));
    expect(await screen.findByText("Could not dismiss insight")).toBeInTheDocument();
  });

  it("shows the no-new-insights state when sessions exist but none surfaced", async () => {
    apiMock.analyticsInsights.mockResolvedValue({ insights: [] });
    render(<AnalyticsPage />);
    expect(await screen.findByText("No new insights right now.")).toBeInTheDocument();
  });

  it("falls back to a neutral border for an unknown insight priority", async () => {
    apiMock.analyticsInsights.mockResolvedValue({
      insights: [{ ...INSIGHT, priority: "trivial", action_items: [] }],
    });
    render(<AnalyticsPage />);
    expect(await screen.findByText("Five-day streak")).toBeInTheDocument();
  });

  it("shows an empty-goals prompt when none are set", async () => {
    apiMock.analyticsGoals.mockResolvedValue({ goals: [] });
    render(<AnalyticsPage />);
    expect(
      await screen.findByText("No goals set yet — set one to track your progress."),
    ).toBeInTheDocument();
  });

  it("renders a goal with a zero target without dividing by zero", async () => {
    apiMock.analyticsGoals.mockResolvedValue({
      goals: [{ ...GOAL, target_value: 0, current_value: 0 }],
    });
    render(<AnalyticsPage />);
    expect(await screen.findByText("0 / 0 sessions")).toBeInTheDocument();
  });

  it("shows the empty-chart message when the payload has no datasets", async () => {
    apiMock.analyticsChart.mockResolvedValue({ ...CHART, datasets: [] });
    render(<AnalyticsPage />);
    expect(
      await screen.findByText("No data points in this range yet."),
    ).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error rejection", async () => {
    apiMock.analyticsMetrics.mockRejectedValueOnce("socket hung up");
    render(<AnalyticsPage />);
    expect(await screen.findByText("Could not load analytics")).toBeInTheDocument();
  });

  it("ignores stale dashboard responses and errors after a newer range switch", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);
    await screen.findByText("12");

    let resolveWeek!: (v: typeof METRICS) => void;
    let rejectQuarter!: (err: Error) => void;
    apiMock.analyticsMetrics.mockImplementation((r: string) => {
      if (r === "week") {
        return new Promise((res) => {
          resolveWeek = res;
        });
      }
      if (r === "quarter") {
        return new Promise((_res, rej) => {
          rejectQuarter = rej;
        });
      }
      return Promise.resolve({ ...METRICS, time_range: r, total_sessions: 99 });
    });

    await user.click(screen.getByRole("button", { name: "Week" }));
    await user.click(screen.getByRole("button", { name: "Quarter" }));
    await user.click(screen.getByRole("button", { name: "Year" }));
    expect(await screen.findByText("99")).toBeInTheDocument();

    // Late resolution and late rejection from superseded ranges must not overwrite Year.
    resolveWeek({ ...METRICS, time_range: "week", total_sessions: 3 });
    rejectQuarter(new Error("stale quarter error"));
    await waitFor(() => expect(screen.getByText("99")).toBeInTheDocument());
    expect(screen.queryByText("3")).not.toBeInTheDocument();
    expect(screen.queryByText("stale quarter error")).not.toBeInTheDocument();
  });

  it("ignores stale chart responses and errors after a newer chart metric switch", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);
    await screen.findByText("Sessions over month");

    let resolveTotal!: (v: typeof CHART) => void;
    let rejectAvg!: (err: Error) => void;
    apiMock.analyticsChart.mockImplementation((metric: string) => {
      if (metric === "total_duration") {
        return new Promise((res) => {
          resolveTotal = res;
        });
      }
      if (metric === "avg_duration") {
        return new Promise((_res, rej) => {
          rejectAvg = rej;
        });
      }
      return Promise.resolve({ ...CHART, title: "Completion over month" });
    });

    await user.click(screen.getByRole("button", { name: "Total minutes" }));
    await user.click(screen.getByRole("button", { name: "Avg minutes" }));
    await user.click(screen.getByRole("button", { name: "Completion %" }));
    expect(await screen.findByText("Completion over month")).toBeInTheDocument();

    // Late resolution and late rejection from superseded chart requests must be discarded.
    resolveTotal({ ...CHART, title: "Total minutes over month" });
    rejectAvg(new Error("stale avg chart error"));
    await waitFor(() => expect(screen.getByText("Completion over month")).toBeInTheDocument());
    expect(screen.queryByText("Total minutes over month")).not.toBeInTheDocument();
    expect(screen.queryByText("stale avg chart error")).not.toBeInTheDocument();
  });

  it("preserves a newer chart metric when an earlier range reload finishes afterwards", async () => {
    const user = userEvent.setup();
    render(<AnalyticsPage />);
    await screen.findByText("Sessions over month");

    let resolveWeekMetrics!: (v: typeof METRICS) => void;
    apiMock.analyticsMetrics.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveWeekMetrics = res;
        }),
    );
    apiMock.analyticsChart.mockImplementation((metric: string) =>
      Promise.resolve({
        ...CHART,
        title: metric === "total_duration" ? "Total minutes over week" : "Sessions over week",
      }),
    );

    await user.click(screen.getByRole("button", { name: "Week" }));
    await user.click(screen.getByRole("button", { name: "Total minutes" }));
    expect(await screen.findByText("Total minutes over week")).toBeInTheDocument();

    // Now let the Week dashboard reload resolve: metrics update to 77, chart stays Total minutes.
    resolveWeekMetrics({ ...METRICS, time_range: "week", total_sessions: 77 });
    expect(await screen.findByText("77")).toBeInTheDocument();
    expect(screen.getByText("Total minutes over week")).toBeInTheDocument();
    expect(screen.queryByText("Sessions over week")).not.toBeInTheDocument();
  });
});
