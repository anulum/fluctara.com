// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { ExperienceBundleExport } from "../src/components/studio/ExperienceBundleExport";
import { nativeExperience, nativeExperienceJob, type ExperienceBrowserFixture } from "./experience-bundle-browser-fixtures";
let fixture: ExperienceBrowserFixture;
beforeAll(async () => { const user = await commands.selectCymaticsAccount(2); fixture = await nativeExperience(user.id); }, 30000);
beforeEach(async () => { await commands.selectCymaticsAccount(2); });
afterEach(async () => {
  cleanup();
  for (const operation of ["capabilities", "references", "export"] as const) await commands.failExperienceTransport(operation, false);
  await commands.misrouteExperienceExport(null);
  for (const id of ["export-caps", "export-refs", "export-file", "export-more"]) { await commands.releaseCymaticsResponse(id); await commands.releaseCymaticsResponse(id); }
});
it("downloads both explicit verified projections from the actual completed owned export", async () => {
  render(<ExperienceBundleExport owner={fixture.owner} job={fixture.job}/>);
  const privateFile = page.getByRole("button", { name: "Download private experience" });
  await expect.element(privateFile).toBeEnabled(); await privateFile.click();
  await expect.element(page.getByText("Private working file verified and downloaded.")).toBeVisible();
  await new Promise(resolve => setTimeout(resolve, 1100));
  const teaching = page.getByRole("button", { name: "Download redacted teaching experience" });
  await teaching.click(); await expect.element(page.getByText("Redacted teaching file verified and downloaded.")).toBeVisible();
  await page.getByLabelText("Claim classification").selectOptions("cultural");
  await privateFile.click(); await expect.element(page.getByText("Private working file verified and downloaded.")).toBeVisible();
  await commands.misrouteExperienceExport(fixture.job.operation_id, "private");
  await privateFile.click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("The experience file could not be verified or downloaded.");
  await commands.misrouteExperienceExport(null);
  await expect.element(page.getByRole("link", { name: "Open a portable experience" })).toHaveAttribute("href", "/studio/experience");
});
it("selects actual source metadata for private sharing and excludes it from teaching", async () => {
  render(<ExperienceBundleExport owner={fixture.owner} job={fixture.job}/>);
  await page.getByText("Optional source and purchase companions").click();
  await expect.poll(() => document.querySelectorAll('input[type="checkbox"]').length).toBe(7);
  await page.getByRole("checkbox").first().click();
  await expect.element(page.getByText("Teaching excludes all selected private companions.")).toBeVisible();
  await page.getByRole("button", { name: "Download private experience" }).click();
  await expect.element(page.getByText("Private working file verified and downloaded.")).toBeVisible();
  await page.getByRole("button", { name: "Download redacted teaching experience" }).click();
  await expect.element(page.getByText("Redacted teaching file verified and downloaded.")).toBeVisible();
});

it("pages genuine claimed purchases and preserves selections through the actual 32-companion bound", async () => {
  await commands.seedExperiencePurchases(fixture.owner, 33);
  render(<ExperienceBundleExport owner={fixture.owner} job={fixture.job}/>);
  await page.getByText("Optional source and purchase companions").click();
  await expect.poll(() => document.querySelectorAll('input[type="checkbox"]').length).toBe(39);
  await page.getByRole("button", { name: "More purchase companions" }).click();
  await expect.poll(() => document.querySelectorAll('input[type="checkbox"]').length).toBe(40);
  for (let index = 0; index < 32; index++) await page.getByRole("checkbox").nth(index).click();
  await expect.element(page.getByRole("checkbox").nth(32)).toBeDisabled();
  await page.getByRole("checkbox").first().click();
  await expect.element(page.getByRole("checkbox").nth(32)).toBeEnabled();
  await page.getByRole("checkbox").nth(32).click();
  await page.getByRole("button", { name: "Download private experience" }).click();
  await expect.element(page.getByText("Private working file verified and downloaded.")).toBeVisible();
}, 30000);


it("reports genuine availability and companion transport failures without enabling a download", async () => {
  await commands.failExperienceTransport("capabilities", true);
  await commands.failExperienceTransport("references", true);
  render(<ExperienceBundleExport owner={fixture.owner} job={fixture.job}/>);
  await expect.element(page.getByText("Experience signing or issuer configuration is unavailable. Keep the original export.")).toBeVisible();
  await page.getByText("Optional source and purchase companions").click();
  await expect.element(page.getByText("Companion choices are unavailable. Independent original media can still be exported.")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Download private experience" })).toBeDisabled();
});

it("aborts actual pending initial reads when their account-owned component unmounts", async () => {
  await commands.holdCymaticsResponse("experience-capabilities", "export-caps");
  await commands.holdCymaticsResponse("experience-references", "export-refs");
  const mounted = render(<ExperienceBundleExport owner={fixture.owner} job={fixture.job}/>);
  expect(await commands.waitCymaticsResponse("export-caps")).toBe(200);
  expect(await commands.waitCymaticsResponse("export-refs")).toBe(200);
  mounted.unmount();
  await commands.releaseCymaticsResponse("export-caps");
  await commands.releaseCymaticsResponse("export-refs");
  await expect.element(page.getByRole("region", { name: "Portable experience export" })).not.toBeInTheDocument();
});

it("reports a genuine export network failure and recovers through the same owned completed job", async () => {
  render(<ExperienceBundleExport owner={fixture.owner} job={fixture.job}/>);
  const download = page.getByRole("button", { name: "Download private experience" });
  await expect.element(download).toBeEnabled();
  await commands.failExperienceTransport("export", true); await download.click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("The experience file could not be verified or downloaded.");
  await commands.failExperienceTransport("export", false); await download.click();
  await expect.element(page.getByText("Private working file verified and downloaded.")).toBeVisible();
});

it("releases an actual successful export response after its owning component has unmounted", async () => {
  const mounted = render(<ExperienceBundleExport owner={fixture.owner} job={fixture.job}/>);
  const download = page.getByRole("button", { name: "Download private experience" });
  await expect.element(download).toBeEnabled();
  await commands.holdCymaticsResponse("experience-export", "export-file"); await download.click();
  expect(await commands.waitCymaticsResponse("export-file")).toBe(200);
  mounted.unmount(); await commands.releaseCymaticsResponse("export-file");
  await expect.element(page.getByRole("region", { name: "Portable experience export" })).not.toBeInTheDocument();
});

it("preserves real paginated companions through network failure, retry and an aborted later page", async () => {
  let mounted = render(<ExperienceBundleExport owner={fixture.owner} job={fixture.job}/>);
  await page.getByText("Optional source and purchase companions").click();
  await expect.poll(() => document.querySelectorAll('input[type="checkbox"]').length).toBe(39);
  await commands.failExperienceTransport("references", true);
  await page.getByRole("button", { name: "More purchase companions" }).click();
  await expect.element(page.getByText("More companion choices could not be loaded. Retry this page.")).toBeVisible();
  await commands.failExperienceTransport("references", false);
  await page.getByRole("button", { name: "More purchase companions" }).click();
  await expect.poll(() => document.querySelectorAll('input[type="checkbox"]').length).toBe(40);
  mounted.unmount();
  mounted = render(<ExperienceBundleExport owner={fixture.owner} job={fixture.job}/>);
  await page.getByText("Optional source and purchase companions").click();
  await expect.poll(() => document.querySelectorAll('input[type="checkbox"]').length).toBe(39);
  await commands.holdCymaticsResponse("experience-references", "export-more");
  await page.getByRole("button", { name: "More purchase companions" }).click();
  expect(await commands.waitCymaticsResponse("export-more")).toBe(200);
  mounted.unmount(); await commands.releaseCymaticsResponse("export-more");
}, 30000);

it.each(["projection", "pcm", "settings", "project"] as const)("refuses a different genuine signed original file with changed %s", async mismatch => {
  const other = mismatch === "projection" ? fixture.job : (await nativeExperienceJob(fixture.owner, { title: "Another original native project", duration_s: mismatch === "pcm" ? 0.2 : 4, format: mismatch === "settings" ? "flac" : "wav" })).job;
  if (mismatch === "settings" || mismatch === "project") expect(other.receipt.canonical_pcm_sha256).toBe(fixture.job.receipt.canonical_pcm_sha256);
  await commands.misrouteExperienceExport(other.operation_id, mismatch === "projection" ? "teaching" : "private");
  render(<ExperienceBundleExport owner={fixture.owner} job={fixture.job}/>);
  const download = page.getByRole("button", { name: "Download private experience" });
  await expect.element(download).toBeEnabled(); await download.click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("The experience file could not be verified or downloaded.");
  await expect.element(page.getByText("Private working file verified and downloaded.")).not.toBeInTheDocument();
}, 30000);
