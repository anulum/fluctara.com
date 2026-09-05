// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Listening admission client
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ListeningClient } from "./listening-client";

const paid = {
  policy: { tier: "PREMIUM", max_duration_s: 3600, sessions_per_week: null,
    offline_allowed: true, valid_until: "2999-01-01T00:00:00Z" },
  usage: { used: 0, limit: null, remaining: null, resets_at: "2999-01-04T00:00:00Z" },
};
const transport = vi.fn();
beforeEach(() => { transport.mockReset(); vi.stubGlobal("fetch", transport); });
afterEach(() => vi.unstubAllGlobals());

it("keeps started admissions charged when Stop overtakes acknowledgement", async () => {
  transport.mockResolvedValue(Response.json({ admission_id: "one" }));
  const client = new ListeningClient("u");
  const lease = await client.local("intent", "focus", 1200);
  let resolve!: (value: Response) => void;
  transport.mockImplementationOnce(() => new Promise<Response>(r => { resolve = r; }));
  const ack = lease.started();
  await lease.cancel();
  expect(transport).toHaveBeenCalledTimes(2);
  transport.mockResolvedValue(Response.json(paid));
  resolve(Response.json({ started: true }));
  await ack;
  expect(transport.mock.calls.some(([url]) => String(url).endsWith("/cancel"))).toBe(false);
});

it("allows verified paid offline starts but refuses an explicit service error", async () => {
  const client = new ListeningClient("u");
  transport.mockResolvedValueOnce(Response.json(paid));
  await client.refresh();
  transport.mockRejectedValueOnce(new TypeError("offline"));
  await expect(client.local("i", "focus", 1200)).resolves.toBeDefined();
  transport.mockResolvedValueOnce(Response.json({detail:"Unavailable"}, {status:503}));
  await expect(client.local("j", "focus", 1200)).rejects.toThrow("temporarily unavailable");
});

it("refuses offline Free, expired paid and excessive duration", async () => {
  for (const policy of [
    { ...paid.policy, tier:"FREE",offline_allowed:false,sessions_per_week:3 },
    { ...paid.policy, valid_until:"2000-01-01T00:00:00Z" },
    { ...paid.policy, max_duration_s:600 },
  ]) {
    const client = new ListeningClient("u");
    transport.mockResolvedValueOnce(Response.json({...paid,policy}));
    await client.refresh();
    transport.mockRejectedValueOnce(new TypeError("offline"));
    await expect(client.local("i", "focus", 1200)).rejects.toThrow();
  }
});

it("activates exactly the prepared stream and never invents a URL", async () => {
  const client = new ListeningClient("u");
  transport.mockResolvedValueOnce(Response.json({ admission_id:"s",url:"/audio?token=active" }));
  const lease = await client.stream("intent", "/audio?token=prepared");
  expect(lease.src).toContain("token=active");
  expect(JSON.parse(transport.mock.calls[0][1].body)).toEqual({intent_id:"intent",token:"prepared"});
  await expect(client.stream("intent", "/missing")).rejects.toThrow("token is missing");
  transport.mockResolvedValueOnce(Response.json({ admission_id:"s" }));
  await expect(client.stream("intent", "/audio?token=prepared")).rejects.toThrow("Invalid stream");
});
