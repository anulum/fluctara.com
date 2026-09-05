// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Listening allowance display
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ListeningClient } from "@/lib/listening-client";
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
