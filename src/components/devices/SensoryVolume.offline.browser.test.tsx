// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — 3D view whose script does not arrive
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { cdp } from "vitest/browser";
import { SensoryBodyMap } from "./SensoryBodyMap";

const props = {
  catalog: [],
  connections: {},
  deviceData: null,
  busSnapshot: null,
  audioPlaying: false,
  audioArmed: false,
};
const failed: string[] = [];
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

// The browser itself refuses the script, as it does without a connection.
beforeEach(async () => {
  failed.length = 0;
  cdp().on("Network.loadingFailed", ({ blockedReason }) => {
    if (blockedReason) failed.push(blockedReason);
  });
  await cdp().send("Network.enable");
  await cdp().send("Network.setBlockedURLs", { urls: ["*/sensory-volume.js*"] });
});
afterEach(async () => {
  cleanup();
  await cdp().send("Network.setBlockedURLs", { urls: [] });
});

it("says nothing about a script that fails after the reader has left the 3D view", async () => {
  render(<SensoryBodyMap {...props} />);
  press("3D volume");
  press("2D atlas");
  await waitFor(() => expect(failed).toEqual(["inspector"]), { timeout: 10_000 });
  // The rejected import settles before the next frame.
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  expect(screen.queryByText(/3D unavailable/)).toBeNull();
  press("3D volume");
  expect(await screen.findByText("3D unavailable. The 2D atlas is active.")).toBeVisible();
  expect(screen.getByRole("group", { name: /Anatomical anterior/ })).toBeVisible();
});
