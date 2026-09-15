// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Links from a selected chart body to its Learn entries.

import type { SkyAspect, SkyBody } from "@/lib/cosmic-sky-api";
import { BODY_INFO, humanize } from "./sky-chart";

/** A Learn entry id and the words that name it. */
export interface LearnLink {
  /** Learn entry id, `topic:key`. */
  id: string;
  /** Words shown on the link. */
  label: string;
}

/** Entries that explain a body's placement: the body, its sign, its house and its aspect kinds. */
export function learnLinksFor(body: SkyBody, aspects: SkyAspect[]): LearnLink[] {
  const links: LearnLink[] = [
    { id: `planet:${body.body}`, label: BODY_INFO[body.body].label },
    { id: `sign:${body.sign}`, label: humanize(body.sign) },
  ];
  if (body.house !== null) links.push({ id: `house:${body.house}`, label: `House ${body.house}` });
  const kinds = aspects
    .filter((aspect) => aspect.body1 === body.body || aspect.body2 === body.body)
    .map((aspect) => aspect.aspect);
  for (const kind of [...new Set(kinds)].sort()) {
    links.push({ id: `aspect:${kind}`, label: humanize(kind) });
  }
  return links;
}

/** Buttons opening the Learn entries of the selected body. */
export function LearnLinks({
  body,
  aspects,
  onLearn,
}: {
  body: SkyBody;
  aspects: SkyAspect[];
  onLearn: (id: string) => void;
}) {
  return (
    <nav aria-label={`Learn about ${BODY_INFO[body.body].label}`} className="mt-3 border-t border-border/70 pt-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">Learn</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {learnLinksFor(body, aspects).map((link) => (
          <li key={link.id}>
            <button
              type="button"
              onClick={() => onLearn(link.id)}
              className="min-h-11 cursor-pointer rounded-full border border-border px-3 text-sm capitalize hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {link.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
