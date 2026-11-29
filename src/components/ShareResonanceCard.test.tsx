// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — ShareResonanceCard component interaction & PII guard tests
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultStudy } from "@/lib/cymatics/contracts";
import { RESONANCE_CARD_SCHEMA_V1 } from "@/lib/cymatics/resonance-card";
import { ShareResonanceCard } from "./ShareResonanceCard";

const revokeSpy = vi.fn();

beforeEach(() => {
  revokeSpy.mockReset();
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:card-png-1"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: revokeSpy,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ShareResonanceCard", () => {
  it("opens, enforces live PII/biometric screening, mints a signed card, renders verifier link, and revokes blob URL on unmount", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          schema_version: RESONANCE_CARD_SCHEMA_V1,
          card_id: "0123456789abcdef",
          key_id: "k1",
          verification_token: "FLC1.payload.sig",
          verification_url: "https://app.fluctara.com/verify/card#c=FLC1.payload.sig",
          payload: {
            v: 1,
            id: "0123456789abcdef",
            kid: "k1",
            p: "Solfeggio 528 Hz",
            ev: "exploratory",
            d: 1200,
            k: "chladni",
            pal: "scpn",
            at: "2026-11-27T09:00:00Z",
            note: "Calm geometry",
          },
          implementation: "python",
          image_format: "png",
          width: 768,
          height: 960,
          image_base64: btoa("fake-png-bytes"),
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const view = render(<ShareResonanceCard study={defaultStudy("chladni")} colourScheme="scpn" />);
    fireEvent.click(screen.getByRole("button", { name: "Create Resonance Card" }));

    const titleInput = screen.getByLabelText("Programme title");
    const tierSelect = screen.getByLabelText("Evidence label");
    const durationInput = screen.getByLabelText("Duration (minutes)");
    const noteInput = screen.getByLabelText("Optional non-private note");
    const signButton = screen.getByRole("button", { name: "Sign & render PNG card" });

    // PII in title blocks submission live.
    fireEvent.change(titleInput, { target: { value: "alice@example.com" } });
    expect(screen.getByRole("alert").textContent).toMatch(/private or biometric/i);
    expect(signButton).toBeDisabled();

    // Valid non-PHI esoteric title + exploratory tier + duration + note succeeds.
    fireEvent.change(titleInput, { target: { value: "Solfeggio 528 Hz" } });
    fireEvent.change(tierSelect, { target: { value: "exploratory" } });
    fireEvent.change(durationInput, { target: { value: "20" } });
    fireEvent.change(noteInput, { target: { value: "Calm geometry" } });
    expect(signButton).toBeEnabled();

    fireEvent.click(signButton);

    await waitFor(() => {
      expect(screen.getByTestId("card-verification-token")).toHaveTextContent("FLC1.payload.sig");
    });
    expect(screen.getByRole("link", { name: "Download signed PNG" })).toHaveAttribute(
      "download",
      "fluctara-card-0123456789abcdef.png",
    );
    expect(screen.getByRole("link", { name: "Open verifier" })).toHaveAttribute(
      "href",
      "/verify/card#c=FLC1.payload.sig",
    );

    // Re-minting a second card revokes the previous blob URL cleanly.
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          schema_version: RESONANCE_CARD_SCHEMA_V1,
          card_id: "fedcba9876543210",
          key_id: "k1",
          verification_token: "FLC1.payload2.sig2",
          verification_url: "https://app.fluctara.com/verify/card#c=FLC1.payload2.sig2",
          payload: {
            v: 1,
            id: "fedcba9876543210",
            kid: "k1",
            p: "Solfeggio 528 Hz",
            ev: "exploratory",
            d: 1200,
            k: "chladni",
            pal: "scpn",
            at: "2026-11-27T09:01:00Z",
          },
          implementation: "python",
          image_format: "png",
          width: 768,
          height: 960,
          image_base64: btoa("fake-png-bytes-2"),
        }),
        { status: 200 },
      ),
    );
    fireEvent.click(signButton);
    await waitFor(() => {
      expect(screen.getByTestId("card-verification-token")).toHaveTextContent("FLC1.payload2.sig2");
    });
    expect(revokeSpy).toHaveBeenCalledWith("blob:card-png-1");

    // Close and re-open cleanly; unmount revokes blob URL.
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Create Resonance Card" })).toBeVisible();
    view.unmount();
    expect(revokeSpy).toHaveBeenCalledWith("blob:card-png-1");
  });

  it("displays an error alert if card signing fails on the server", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce("network down"));
    render(
      <ShareResonanceCard
        study={defaultStudy("faraday")}
        colourScheme="water"
        defaultTitle="Faraday Wave"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Create Resonance Card" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign & render PNG card" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Could not sign resonance card");
    });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Service down" }), { status: 503, headers: { "Content-Type": "application/json" } })));
    fireEvent.click(screen.getByRole("button", { name: "Sign & render PNG card" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Service down");
    });
  });

  it("blocks localised titles or notes that exceed the shared UTF-8 byte ceiling", () => {
    render(
      <ShareResonanceCard
        study={{ kind: "chladni", m: 3, n: 5, frequency: 432, resolution: 64 }}
        colourScheme="scpn"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Create Resonance Card" }));
    const noteInput = screen.getByLabelText(/Optional non-private note/i);
    fireEvent.change(noteInput, { target: { value: "あ".repeat(34) } }); // 34 chars = 102 UTF-8 bytes > 100
    expect(screen.getByRole("alert").textContent).toMatch(/100-byte UTF-8 QR limit/);
    expect(screen.getByRole("button", { name: "Sign & render PNG card" })).toBeDisabled();
  });
});
