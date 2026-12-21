// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Listening allowance display
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ListeningClient } from "@/lib/listening-client";
import type { OfflineLeaseTerms } from "@/lib/offline-listening-lease";
import { ListeningAllowance } from "./ListeningAllowance";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it("displays the server allowance and exact reset without polling", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({
    policy:{tier:"FREE",max_duration_s:1200,sessions_per_week:3,offline_allowed:false,valid_until:null},
    usage:{used:2,limit:3,remaining:1,resets_at:"2026-09-07T00:00:00+00:00"},
  }));
  vi.stubGlobal("fetch",fetch);
  render(<ListeningAllowance client={new ListeningClient("u")} />);
  expect(await screen.findByText(/1 of 3 Free starts remaining/)).toHaveTextContent("2026-09-07 00:00:00 UTC");
  expect(fetch).toHaveBeenCalledOnce();
});
it("displays an unavailable service without inventing remaining starts", async () => {
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({}, {status:503})));
  render(<ListeningAllowance client={new ListeningClient("u")} />);
  expect(await screen.findByText("Membership is temporarily unavailable")).toBeInTheDocument();
});
it("displays the paid duration without a weekly cap", async () => {
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({
    policy:{tier:"PRO",max_duration_s:7200,sessions_per_week:null,offline_allowed:true,valid_until:null},
    usage:{used:0,limit:null,remaining:null,resets_at:"2026-09-07T00:00:00Z"},
  })));
  render(<ListeningAllowance client={new ListeningClient("u")} />);
  expect(await screen.findByText(/Up to 120 minutes per session/)).toBeInTheDocument();
});

const PAID = {
  policy: { tier: "PRO", max_duration_s: 7200, sessions_per_week: null, offline_allowed: true, valid_until: null },
  usage: { used: 0, limit: null, remaining: null, resets_at: "2026-09-07T00:00:00Z" },
};
const TERMS: OfflineLeaseTerms = {
  leaseId: "a".repeat(32), tier: "PRO", maxDurationS: 3600,
  issuedAt: Date.parse("2026-11-20T14:05:00Z"), expiresAt: Date.parse("2026-11-21T14:05:00Z"),
};

function paidClient(terms: OfflineLeaseTerms | null | Error) {
  // The signing routes answer with the policy too, so no lease is renewed during the check.
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(PAID)));
  const client = new ListeningClient("u");
  const offlineLease = vi.spyOn(client, "offlineLease");
  if (terms instanceof Error) offlineLease.mockRejectedValue(terms);
  else offlineLease.mockResolvedValue(terms);
  return { client, offlineLease };
}

it("says until when a local session can start offline where local sessions start", async () => {
  const { client } = paidClient(TERMS);
  render(<ListeningAllowance client={client} localStarts />);
  expect(await screen.findByText(/Offline start is ready until 2026-11-21 14:05 UTC/)).toHaveTextContent(
    "Up to 120 minutes per session. Pause and seek do not count as new starts. Offline start is ready until 2026-11-21 14:05 UTC for local sessions up to 60 minutes and renews when you are online.",
  );
});

it("says when this browser has no offline lease, also when checking it fails", async () => {
  render(<ListeningAllowance client={paidClient(null).client} localStarts />);
  expect(await screen.findByText(/Offline start after a reload is unavailable in this browser/)).toBeInTheDocument();
  cleanup();
  render(<ListeningAllowance client={paidClient(new Error("no Ed25519")).client} localStarts />);
  expect(await screen.findByText(/Offline start after a reload is unavailable in this browser/)).toBeInTheDocument();
});

it("leaves the offline lease out where audio is streamed", async () => {
  const { client, offlineLease } = paidClient(TERMS);
  render(<ListeningAllowance client={client} />);
  expect(await screen.findByText(/Up to 120 minutes per session/)).not.toHaveTextContent("Offline");
  expect(offlineLease).not.toHaveBeenCalled();
});

it("tells a listener without a connection that the offline lease still admits a local session", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
  const client = new ListeningClient("u");
  vi.spyOn(client, "offlineLease").mockResolvedValue(TERMS);
  render(<ListeningAllowance client={client} localStarts />);
  expect(await screen.findByText(
    "No connection: local sessions up to 60 minutes can still start until 2026-11-21 14:05 UTC with this browser's offline lease.",
  )).toBeInTheDocument();
  cleanup();
  const without = new ListeningClient("u");
  vi.spyOn(without, "offlineLease").mockResolvedValue(null);
  render(<ListeningAllowance client={without} localStarts />);
  expect(await screen.findByText("Connect to the internet to start a new Free session")).toBeInTheDocument();
});

it("keeps a refusal from the server as it is and names an unexplained failure", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({}, { status: 503 })));
  const refused = new ListeningClient("u");
  vi.spyOn(refused, "offlineLease").mockResolvedValue(TERMS);
  render(<ListeningAllowance client={refused} localStarts />);
  expect(await screen.findByText("Membership is temporarily unavailable")).toBeInTheDocument();
  cleanup();
  const odd = new ListeningClient("u");
  vi.spyOn(odd, "refresh").mockRejectedValue("odd");
  render(<ListeningAllowance client={odd} />);
  expect(await screen.findByText("Allowance unavailable")).toBeInTheDocument();
});

it("stops updating once it is unmounted", async () => {
  let fail: (error: unknown) => void = () => undefined;
  const failing = new ListeningClient("u");
  vi.spyOn(failing, "refresh").mockImplementation(() => new Promise((_, reject) => { fail = reject; }));
  const lease = vi.spyOn(failing, "offlineLease");
  const first = render(<ListeningAllowance client={failing} localStarts />);
  first.unmount();
  await act(async () => fail(new TypeError("Failed to fetch")));
  expect(lease).not.toHaveBeenCalled();

  let answer: (terms: OfflineLeaseTerms | null) => void = () => undefined;
  const { client, offlineLease } = paidClient(null);
  offlineLease.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  const second = render(<ListeningAllowance client={client} localStarts />);
  await waitFor(() => expect(offlineLease).toHaveBeenCalledOnce());
  second.unmount();
  await act(async () => answer(TERMS));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("waits for an account before it asks for the allowance", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  render(<ListeningAllowance client={null} localStarts />);
  expect(screen.getByRole("status")).toHaveTextContent("Checking listening allowance…");
  expect(fetch).not.toHaveBeenCalled();
});
