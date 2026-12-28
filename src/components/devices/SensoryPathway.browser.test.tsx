// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Device pathway clearance in the rendered SVG atlas
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { FEEDBACK_LOOP_SPECS, type FeedbackLoopSpec } from "@/lib/sensory-body-map-data";
import { SensoryBodyMap } from "./SensoryBodyMap";

afterEach(cleanup);

function samplePath(path: SVGPathElement) {
  const length = path.getTotalLength();
  const steps = Math.ceil(length);
  expect(steps).toBeGreaterThan(0);
  return Array.from({ length: steps + 1 }, (_, i) => path.getPointAtLength(length * i / steps));
}

function separation(a: readonly DOMPoint[], b: readonly DOMPoint[]) {
  let shortest = Infinity;
  for (const start of a) {
    for (const end of b) {
      shortest = Math.min(shortest, Math.hypot(start.x - end.x, start.y - end.y));
    }
  }
  return shortest;
}

it.each(FEEDBACK_LOOP_SPECS)("keeps $label clear of other sites and its own branches", (loop) => {
  render(
    <SensoryBodyMap
      catalog={[]}
      connections={{}}
      deviceData={null}
      busSnapshot={null}
      audioPlaying={false}
      audioArmed={false}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: loop.label }));
  const map = screen.getByRole("group", { name: /Anatomical anterior/ });
  checkPaths(map, loop);
  fireEvent.click(screen.getByRole("button", { name: "posterior" }));
  const back = screen.getByRole("group", { name: /Anatomical posterior/ });
  const members = [loop.sourceSiteId, loop.targetSiteId, loop.companionSiteId].filter(Boolean);
  if (members.every((id) => back.querySelector(`[data-site-id="${id}"]`))) {
    checkPaths(back, loop);
  } else {
    expect(back.querySelector("[data-direction]")).toBeNull();
  }
});

function checkPaths(map: HTMLElement, loop: FeedbackLoopSpec) {
  const markers = Array.from(map.querySelectorAll<SVGCircleElement>("[data-site-id] > circle:first-child"));
  const controller = map.querySelector<SVGRectElement>("g[data-direction] ~ rect")!.getBBox();
  // Chromium returns an SVGRect here. Only its origin and dimensions are available.
  const right = controller.x + controller.width;
  const bottom = controller.y + controller.height;
  expect(controller.width).toBeGreaterThan(0);
  expect(controller.height).toBeGreaterThan(0);
  const paths = map.querySelectorAll<SVGPathElement>("g[data-direction] > path:last-of-type");
  const ids = [loop.sourceSiteId, loop.targetSiteId, loop.companionSiteId].filter(Boolean);
  expect(paths).toHaveLength(ids.length);
  const traces: DOMPoint[][] = [];
  for (const path of paths) {
    const points = samplePath(path);
    const input = path.parentElement!.dataset.direction === "measures";
    const anchor = input ? points[0] : points.at(-1)!;
    const marker = markers.find((site) =>
      Math.hypot(site.cx.baseVal.value - anchor.x, site.cy.baseVal.value - anchor.y) < 0.01,
    );
    const id = marker!.parentElement!.dataset.siteId;
    expect(ids).toContain(id);
    ids.splice(ids.indexOf(id), 1);

    // Both the marker and the moving signal have a stroke around their fill.
    for (const other of markers) {
      if (other === marker) continue;
      const centre = new DOMPoint(other.cx.baseVal.value, other.cy.baseVal.value);
      const clearance = separation(points, [centre]);
      expect(clearance).toBeGreaterThan(11);
      // The pulse has a 3.5 unit radius and a one unit stroke.
      expect(clearance - other.r.baseVal.value).toBeGreaterThan(4);
    }
    for (const prior of traces) expect(separation(points, prior)).toBeGreaterThan(8);
    traces.push(points);

    // Exactly one end touches the controller. No part of the line runs behind it.
    const offsets = points.map(({ x, y }) => Math.max(
      controller.x - x, x - right, controller.y - y, y - bottom,
    ));
    expect(input ? offsets.at(-1) : offsets[0]).toBeCloseTo(0);
    expect(Math.min(...offsets)).toBeGreaterThanOrEqual(0);
  }
}
