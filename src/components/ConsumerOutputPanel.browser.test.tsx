// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Consumer output panel in a real browser
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ConsumerOutputPanel } from "./ConsumerOutputPanel";

afterEach(cleanup);

/** How many observations this page has sent. No backend runs here, so each one is refused. */
const sent = () => performance.getEntriesByType("resource").filter((entry) => entry.name.endsWith("/consumer-output/profiles")).length;
const idle = () => waitFor(() => expect(screen.getByRole("button", { name: "Retest output" })).toBeEnabled(), { timeout: 10_000 });

it("observes the output again when the browser reports another device, until the panel closes", async () => {
  const panel = render(<ConsumerOutputPanel />);
  await waitFor(() => expect(sent()).toBe(1), { timeout: 10_000 });
  await idle();
  expect(await screen.findByRole("alert")).not.toBeEmptyDOMElement();
  navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  await waitFor(() => expect(sent()).toBe(2), { timeout: 10_000 });
  await idle();
  panel.unmount();
  navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
  await new Promise((done) => setTimeout(done, 1_000));
  expect(sent()).toBe(2);
});
