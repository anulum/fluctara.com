// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Static portable workspace without browser or account custody
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { ExperienceBundleExport } from "../src/components/studio/ExperienceBundleExport";
import { nativeExperienceJob } from "./experience-bundle-browser-fixtures";
afterEach(() => { cleanup(); });
it("preserves the actual original native export while file-purpose signing is disabled by the operator", async () => {
  const owner = (await commands.selectCymaticsAccount(0)).id;
  const original = await nativeExperienceJob(owner);
  expect(original.capabilities.export_enabled).toBe(false);
  expect(original.job.state).toBe("succeeded");
  render(<ExperienceBundleExport owner={owner} job={original.job}/>);
  await expect.element(page.getByText("New experience export is disabled. Existing files remain readable.")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Download private experience" })).toBeDisabled();
  await expect.element(page.getByRole("button", { name: "Download redacted teaching experience" })).toBeDisabled();
}, 30000);
