// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exercise the account workspaces in a real browser with a live backend
import {
  SACRED_MODES,
  SACRED_PATTERNS,
  configureSacredGeometry,
  loadSacredGeometry,
  toggleSacredSession,
} from "@/lib/sacred-geometry/client";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { api } from "@/lib/api";
import { authenticatedJson } from "@/lib/api-client/transport";
import { noticeVersionFor } from "@/lib/privacy-choice";
import CoherencePage from "@/app/coherence/page";
import AtlasPage from "@/app/body-atlas/page";
import GeometryPage from "@/app/sacred-geometry/page";
import { SESSION_EPOCH_KEY } from "@/lib/session-transition";
import { BodyAtlasWorkspace } from "@/components/body-atlas/BodyAtlasWorkspace";
import { CoherenceWorkspace } from "@/components/coherence/CoherenceWorkspace";
import { SacredGeometryWorkspace } from "./SacredGeometryWorkspace";
import { startCoherenceSession, stopCoherenceSession } from "@/lib/coherence/client";
import { createQuadratureRenderer } from "@/lib/cymatics/quadrature-renderer";
import { presentGeometry, composeField, geometryFor } from "@/lib/sacred-geometry/frame";

beforeEach(async () => {
  await commands.selectCymaticsAccount(1);
  const next = JSON.stringify({
    id: crypto.randomUUID(),
    session: crypto.randomUUID(),
    kind: "session",
  });
  localStorage.setItem(SESSION_EPOCH_KEY, next);
  window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY, newValue: next }));
  // The server keeps a run of this account when an earlier test ended without its cookies.
  await stopCoherenceSession();
});
afterEach(async () => {
  cleanup();
  await commands.releaseCymaticsResponse();
});
const button = (name: string) => page.getByRole("button", { name, exact: true });

/** Publish a real consent decision for this disposable account. */
async function choose(granted: boolean) {
  const purpose = "PUR-BIOMETRIC";
  const notice_version = noticeVersionFor(await api.privacyRegistry(), purpose);
  await api.recordPrivacyConsent({ purpose, granted, notice_version, policy_region: "ch" });
}

/** Withdraw the choice as on another device: no open tab of this browser hears of it. */
async function withdrawElsewhere() {
  await authenticatedJson("/api/v1/privacy/consent/withdraw/PUR-BIOMETRIC", { method: "POST" });
}

/** Count the live coherence connections that this page has opened, as the browser reports them. */
async function liveConnections(): Promise<number> {
  return (await commands.openedSockets()).filter((address) => address.includes("/ws/lazarus/")).length;
}

/** Remove cookies and announce a new session lineage to every mounted page. */
async function signOut() {
  await commands.clearArsisAccount();
  const next = JSON.stringify({
    id: crypto.randomUUID(),
    session: crypto.randomUUID(),
    kind: "session",
  });
  localStorage.setItem(SESSION_EPOCH_KEY, next);
  window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY, newValue: next }));
  await screen.findByText(/Sign in to open/);
}

it("switches between all layer links and clears the atlas on logout", async () => {
  render(<AtlasPage />);
  await button("L16").click();
  expect(screen.getByText(/L16 · Crown/)).toBeTruthy();
  fireEvent.click(screen.getByText(/Root ·/));
  expect(screen.getByText(/L1 · Root/)).toBeTruthy();
  await signOut();
});

it("steps on both transports, reports manual input and clears it on withdrawal", async () => {
  render(<CoherencePage />);
  await screen.findByText("Start simulation");
  const target = screen.getByLabelText(/Contemplative target/) as HTMLSelectElement;
  fireEvent.change(target, { target: { value: target.options[1].value } });
  await button("Start simulation").click();
  await button("Step phase evolution").click();
  await page.getByRole("checkbox", { name: /manual coherence/ }).click();
  await button("Step phase evolution").click();
  const refusal = await screen.findByRole("alert");
  expect(refusal).toHaveTextContent("Optional manual input needs your consent");
  expect(within(refusal).getByRole("link", { name: "Privacy & data" })).toHaveAttribute("href", "/privacy");
  await button("Step over WebSocket").click();
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Optional manual input needs your consent"));
  expect(screen.queryByText("Disconnect WebSocket")).toBeNull();
  await choose(true);
  await button("Step phase evolution").click();
  await waitFor(() => expect(document.querySelector('[data-provenance="manual"]')).toBeTruthy());
  await page.getByRole("checkbox", { name: /manual coherence/ }).click();
  await button("Step phase evolution").click();
  await page.getByRole("checkbox", { name: /manual coherence/ }).click();
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "0.5" } });
  await button("Step over WebSocket").click();
  await waitFor(() => expect(document.querySelector('[data-provenance="manual"]')).toBeTruthy());
  await button("Stop session").click();
  await button("Start simulation").click();
  await act(() => choose(false));
  await screen.findByText("Start simulation");
  await signOut();
});

it("draws geometry and active petals before and during motion, then releases audio and socket", async () => {
  render(<GeometryPage />);
  const canvas = (await screen.findByTestId("sacred-geometry-canvas")) as HTMLCanvasElement;
  const visible = () => canvas.getContext("2d")!.getImageData(0, 0, 1, 1).data[3] === 255;
  await waitFor(() => expect(visible()).toBe(true));
  expect(screen.getByRole("group", { name: "Isoluminant swatches" })).toBeTruthy();
  const first = canvas.toDataURL();
  await button("P1").click();
  await waitFor(() => {
    expect(visible()).toBe(true);
    expect(canvas.toDataURL()).not.toBe(first);
  });
  await button("P1").click();
  const [mode, pattern] = screen.getAllByRole("combobox").filter((e) => e.closest("main"));
  for (const [i, name] of SACRED_PATTERNS.entries()) {
    await waitFor(() => expect(mode.hasAttribute("disabled")).toBe(false));
    fireEvent.change(mode, { target: { value: SACRED_MODES[i] } });
    await waitFor(() => expect(mode.hasAttribute("disabled")).toBe(false));
    fireEvent.change(pattern, { target: { value: name } });
    await waitFor(() => {
      expect(pattern.hasAttribute("disabled")).toBe(false);
      expect(visible()).toBe(true);
    });
  }
  const [frequency, strength] = screen.getAllByRole("spinbutton");
  fireEvent.change(frequency, { target: { value: "40" } });
  fireEvent.change(strength, { target: { value: "0.4" } });
  await button("Sync visual bounds").click();
  await button("Connect live socket").click();
  await button("Disconnect live socket").click();
  await button("Start session").click();
  await screen.findByText("Stop session");
  await waitFor(() => expect(visible()).toBe(true));
  await button("Stop session").click();
  await button("Render audible carrier WAV").click();
  await button("Clear rendered WAV").click();
  await button("Render audible carrier WAV").click();
  await screen.findByText("Clear rendered WAV");
  await button("Connect live socket").click();
  await screen.findByText("Disconnect live socket");
  await signOut();
});

it("withholds all three workspaces with expired cookies", async () => {
  await commands.clearArsisAccount();
  render(
    <>
      <BodyAtlasWorkspace zone="UTC" />
      <CoherenceWorkspace />
      <SacredGeometryWorkspace />
    </>,
  );
  await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(3));
});

it("reports an invalid account clock and refreshes the local time when returning", async () => {
  render(<BodyAtlasWorkspace zone="invalid/time-zone" />);
  await screen.findByText("Check your account time zone.");
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
});

it("restores a run and reports loss of the simulation on both transports", async () => {
  await startCoherenceSession("longevity");
  render(<CoherenceWorkspace />);
  await screen.findByText("Step phase evolution");
  await stopCoherenceSession();
  await button("Step over WebSocket").click();
  await screen.findByText("No active session.");
  await button("Step phase evolution").click();
  await screen.findByText("Could not step Coherence simulation.");
  await commands.clearArsisAccount();
  await button("Stop session").click();
  await screen.findByText("Could not stop Coherence session.");
});

it("says when a live connection that nobody closed here ends, as after a refusal", async () => {
  await startCoherenceSession("longevity");
  render(
    <>
      <CoherenceWorkspace />
      <SacredGeometryWorkspace />
    </>,
  );
  await screen.findByText("Step phase evolution");
  await screen.findByText("Connect live socket");
  await commands.clearArsisAccount();
  await button("Step over WebSocket").click();
  await button("Connect live socket").click();
  await waitFor(() => {
    expect(screen.getAllByText("The live connection ended. Connect again to continue.")).toHaveLength(2);
  });
});

it("asks for the choice before a typed value opens the live connection", async () => {
  await startCoherenceSession("longevity");
  render(<CoherenceWorkspace />);
  await screen.findByText("Step phase evolution");
  await page.getByRole("checkbox", { name: /manual coherence/ }).click();
  await commands.clearArsisAccount();
  const before = await liveConnections();
  await button("Step over WebSocket").click();
  await screen.findByText("Could not check your biometric privacy choice.");
  expect(await liveConnections()).toBe(before);
});

it("opens no live connection when the page is left while the choice is checked", async () => {
  await choose(true);
  try {
    await startCoherenceSession("longevity");
    const view = render(<CoherenceWorkspace />);
    await screen.findByText("Step phase evolution");
    await page.getByRole("checkbox", { name: /manual coherence/ }).click();
    const before = await liveConnections();
    // With this choice the button does open one, and the count sees it.
    await button("Step over WebSocket").click();
    await button("Disconnect WebSocket").click();
    expect(await liveConnections()).toBe(before + 1);

    await commands.holdCymaticsResponse("privacy-check");
    try {
      await button("Step over WebSocket").click();
      expect(await commands.waitCymaticsResponse()).toBe(200);
      view.unmount();
    } finally {
      await commands.releaseCymaticsResponse();
    }
    // A window of observation: the answer that has arrived now would open the connection at once.
    await new Promise((done) => setTimeout(done, 1_000));
    expect(await liveConnections()).toBe(before + 1);
  } finally {
    await choose(false);
  }
});

it("shows a refusal that the live connection brings and disconnects on request", async () => {
  await choose(true);
  await startCoherenceSession("longevity");
  render(<CoherenceWorkspace />);
  await screen.findByText("Step phase evolution");
  await page.getByRole("checkbox", { name: /manual coherence/ }).click();
  await commands.holdCymaticsResponse("privacy-check");
  await button("Step over WebSocket").click();
  // The page still learns that the choice stands, but the server no longer takes the value.
  expect(await commands.waitCymaticsResponse()).toBe(200);
  await withdrawElsewhere();
  await commands.releaseCymaticsResponse();
  expect(await screen.findByRole("alert")).toHaveTextContent("Optional manual input needs your consent");
  expect(document.querySelector('[data-provenance="manual"]')).toBeNull();
  await button("Disconnect WebSocket").click();
  expect(await screen.findByText("Step over WebSocket")).toBeEnabled();
  expect(screen.queryByText("The live connection ended. Connect again to continue.")).toBeNull();
});

it("keeps the image still while the application reduces motion", async () => {
  await configureSacredGeometry("focus", "thirteen_fold");
  // The session runs before the page opens: a start on the page empties the canvas between two pictures.
  await toggleSacredSession(true);
  document.documentElement.dataset.reduceMotion = "true";
  render(<SacredGeometryWorkspace />);
  const canvas = (await screen.findByTestId("sacred-geometry-canvas")) as HTMLCanvasElement;
  const pixels = () => canvas.getContext("2d")!.getImageData(0, 0, 128, 128).data;
  const drawn = () => expect(pixels().some((value) => value !== 0)).toBe(true);
  try {
    await screen.findByText("Stop session");
    await waitFor(drawn);
    const still = canvas.toDataURL();
    await new Promise((done) => setTimeout(done, 700));
    expect(canvas.toDataURL()).toBe(still);
  } finally {
    delete document.documentElement.dataset.reduceMotion;
    await button("Stop session").click();
    await screen.findByText("Start session");
  }
});

it("keeps an expired account from starting a new run", async () => {
  render(<CoherenceWorkspace />);
  await screen.findByText("Start simulation");
  await commands.clearArsisAccount();
  await button("Start simulation").click();
  await screen.findByText("Could not start Coherence session.");
});

it("reports expired access on every geometry control without changing the last valid state", async () => {
  await configureSacredGeometry("focus", "thirteen_fold");
  render(<SacredGeometryWorkspace />);
  await screen.findByText("P1");
  await commands.clearArsisAccount();
  for (const [label, message] of [
    ["P1", "Could not update 13-petal activation."],
    ["Sync visual bounds", "Could not synchronise visual entrainment bounds."],
    ["Start session", "Could not change Sacred Geometry session state."],
    ["Render audible carrier WAV", "Could not render audible Sacred Geometry carrier."],
  ]) {
    await button(label).click();
    await screen.findByText(message);
  }
  fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "cosmic" } });
  await screen.findByText("Could not update Sacred Geometry configuration.");
});

it("cannot present a stale image after the field is disposed", async () => {
  const source = document.createElement("canvas");
  source.width = source.height = 128;
  const { state, modeColors } = await loadSacredGeometry();
  const shape = await geometryFor(state.pattern, new AbortController().signal);
  const renderer = await createQuadratureRenderer(source, { gpu: null });
  const field = composeField(source, renderer, shape, state, modeColors);
  try {
    expect(field(0, 1).width).toBe(128);
  } finally {
    renderer.dispose();
  }
  expect(() => field(1, 1)).toThrow("Renderer unavailable");
});

it("aborts pending initial reads on navigation", async () => {
  const view = render(
    <>
      <BodyAtlasWorkspace zone="UTC" />
      <CoherenceWorkspace />
      <SacredGeometryWorkspace />
    </>,
  );
  view.unmount();
  await loadSacredGeometry();
  expect(screen.queryAllByRole("alert")).toHaveLength(0);
});

it("clears the canvas for a rejected composite and cancels pending rendering on exit", async () => {
  const { state, modeColors } = await loadSacredGeometry();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const invalid = {
    ...modeColors,
    isoluminant_colors: { ...modeColors.isoluminant_colors, primary: "#FFFFFF" },
  };
  let refused = 0;
  const cancel = presentGeometry(
    canvas,
    state,
    modeColors,
    1,
    () => {},
    () => {
      refused++;
    },
  );
  cancel();
  let backend = "";
  const dispose = presentGeometry(
    canvas,
    state,
    invalid,
    1,
    (kind) => {
      backend = kind;
    },
    () => {
      refused++;
    },
  );
  try {
    await waitFor(() => expect(refused).toBe(1));
    expect(backend).toBe("unavailable");
    expect(
      canvas
        .getContext("2d")!
        .getImageData(0, 0, 128, 128)
        .data.every((v) => v === 0),
    ).toBe(true);
  } finally {
    dispose();
  }
});

it("cancels a pending coherence update when leaving the workspace", async () => {
  await startCoherenceSession("longevity");
  const view = render(<CoherenceWorkspace />);
  const step = await screen.findByText("Step phase evolution");
  fireEvent.click(step);
  view.unmount();
  await stopCoherenceSession();
  expect(screen.queryByRole("alert")).toBeNull();
});
