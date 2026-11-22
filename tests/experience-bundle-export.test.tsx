// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Static portable workspace without browser or account custody
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ExperienceBundleExport } from "../src/components/studio/ExperienceBundleExport";
import original from "./studio-export-generator.json";
import { parseStudioAudioExportJob } from "../src/lib/studio-export-contract";

it("renders a saved original export without browser, download or signing admission during static rendering", async () => {
  const job = await parseStudioAudioExportJob(original);
  if (job.state !== "succeeded" || !job.receipt) throw new Error("Expected the original native completed-job fixture");
  const html = renderToStaticMarkup(<ExperienceBundleExport owner="static-owner" job={{ ...job, state: "succeeded", receipt: job.receipt }}/>);
  expect(html).toContain("Take this experience with you");
  expect(html).toContain("disabled");
  expect(html).not.toContain("blob:");
  const select = html.match(/<select[^>]*aria-label="Claim classification"[^>]*>/)?.[0] ?? "";
  expect(select).toContain("block");
  expect(select).toContain("w-full");
  expect(select).toContain("max-w-full");
  expect(select).not.toContain("ml-2");
});
