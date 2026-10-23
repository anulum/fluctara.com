// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Static portable workspace without browser or account custody
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ExperienceBundleWorkspace } from "../src/components/studio/ExperienceBundleWorkspace";

it("renders an independent file entry without a browser, account redirect, media URL or server save", () => {
  const html = renderToStaticMarkup(<ExperienceBundleWorkspace owner={null}/>);
  expect(html).toContain("Experience ZIP file");
  expect(html).toContain('type="file"');
  expect(html).toMatch(/<input[^>]+disabled/);
  expect(html).toContain("Opening starts no output and makes no server save.");
  expect(html).not.toMatch(/<(audio|video|form)\b/);
  expect(html).not.toContain("blob:");
});
