// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session replay across a biometric consent withdrawal
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { afterAll, beforeAll, expect, it } from "vitest";
import { api } from "@/lib/api";
import { actualJson, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { recordingRouter } from "../../../tests/recording-router";
import SessionsHistoryPage from "./page";

beforeAll(async () => {
  await startRuntime();
}, 120_000);

afterAll(async () => {
  cleanup();
  await waitForRuntimeRequests();
  await stopRuntime();
}, 120_000);

it("drops heart rate on withdrawal and keeps the session without inventing a score", async () => {
  const purpose = "PUR-BIOMETRIC";
  const { purposes } = await api.privacyRegistry();
  const { notice_version } = purposes.find((entry) => entry.id === purpose)!;
  await api.recordPrivacyConsent({ purpose, granted: true, notice_version, policy_region: "ch" });
  const protocol = "pulse-only";
  const { id } = await actualJson("/api/v1/sessions", JSON.stringify({ protocol_id: protocol })) as { id: string };
  await actualJson(`/api/v1/sessions/${id}/recording`, JSON.stringify({
    samples: [{ t_s: 0, heart_rate: 68 }, { t_s: 10, heart_rate: 72 }],
  }));

  const { router } = recordingRouter();
  render(<AppRouterContext value={router}><SessionsHistoryPage /></AppRouterContext>);
  async function replay() {
    const row = (await screen.findByText(protocol)).closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: "Replay" }));
  }
  await replay();
  const reading = await screen.findByText("Mean heart rate 70 bpm");
  expect(screen.getByText("Not enough score samples to draw a trace.")).toBeVisible();
  for (const label of ["Peak EVS", "Avg EVS"]) {
    expect(screen.getByText(label).parentElement).toHaveTextContent("—");
  }

  await act(async () => {
    expect((await api.withdrawPrivacyConsent(purpose)).withdrawn).toBe(true);
  });
  await waitFor(() => expect(reading).not.toBeInTheDocument());
  await replay();
  expect(await screen.findByText("No telemetry was recorded for this session.")).toBeVisible();
  expect(screen.queryByText(/Mean heart rate/)).not.toBeInTheDocument();
  expect((await api.sessionRecording(id)).samples).toEqual([]);
}, 60_000);
