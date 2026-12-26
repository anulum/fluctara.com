// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-backend Living Somatic Body Atlas tests
import { locks } from "node:worker_threads";
import { beforeAll, afterAll, it, expect } from "vitest";
import { startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
beforeAll(async () => {
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  await startRuntime();
}, 120000);
afterAll(stopRuntime, 120000);
import { render, fireEvent, screen, cleanup } from "@testing-library/react";
import { admitCatalogue, clockHour, inWindow, loadAtlas } from "@/lib/body-atlas/client";
import { BodyAtlasWorkspace } from "./BodyAtlasWorkspace";
it("uses a half-open window for each local hour and maps all layers", async () => {
  const { meridians } = await loadAtlas(new AbortController().signal);
  const instant = new Date("2026-11-27T20:00:00Z");
  expect(clockHour("America/Los_Angeles", instant)).toBe(12);
  expect(clockHour("Asia/Tokyo", instant)).toBe(5);
  for (const hour of [23, 0])
    expect(meridians.find((m) => inWindow(m, hour))?.name).toBe("Gallbladder");
  const { container } = render(<BodyAtlasWorkspace zone="America/Los_Angeles" />);
  await screen.findByText("L16");
  for (let i = 1; i <= 16; i++) {
    fireEvent.click(screen.getByText("L" + i));
    expect(screen.getByText("L" + i).getAttribute("aria-pressed")).toBe("true");
  }
  expect(container.querySelectorAll('button [data-evidence="cultural_tradition"]')).toHaveLength(
    12,
  );
  expect(container.querySelectorAll('button [data-evidence="esoteric_tradition"]')).toHaveLength(7);
  fireEvent.click(screen.getByRole("button", { name: /Gallbladder/ }));
  expect(screen.getByText(/Preview 23:00/)).toBeTruthy();
  fireEvent.click(screen.getByText("Return to current hour"));
  expect(screen.getByText(/Local hour/)).toBeTruthy();
  cleanup();
});

it("rejects unclassified claims and overlapping local windows", async () => {
  const catalogue = await loadAtlas(new AbortController().signal);
  const { chakras, meridians } = catalogue;
  const altered = JSON.parse(JSON.stringify(catalogue));
  delete altered.chakras[0].evidence_class;
  altered.chakras[0].name = "Medical treatment";
  expect(() => admitCatalogue(altered)).toThrow();
  expect(() => admitCatalogue({ chakras, meridians: meridians.slice(1) })).toThrow();
  expect(() => admitCatalogue({ chakras: chakras.slice(1), meridians })).toThrow();
  expect(() =>
    admitCatalogue({ chakras, meridians: [meridians[1], ...meridians.slice(1)] }),
  ).toThrow();
  for (const start of [-1, 2.5, 24, 7]) {
    expect(() =>
      admitCatalogue({
        chakras,
        meridians: [{ ...meridians[0], peak_hour_start: start }, ...meridians.slice(1)],
      }),
    ).toThrow();
  }
  expect(() =>
    admitCatalogue({
      chakras: [{ ...chakras[0], scpn_layers: [16, 16] }, ...chakras.slice(1)],
      meridians,
    }),
  ).toThrow();
});
