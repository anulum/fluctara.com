// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protect utilities excluded from the global stylesheet.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");
const excluded = new Set(
  Array.from(css.matchAll(/@source not inline\("([^"]+)"\);/g), (match) => match[1].split(/\s+/)).flat(),
);

/** Check literal class tokens in JSX and the browser-created controls. */
function conflicts(path: string, source: string): string[] {
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.ESNext, true);
  const errors: string[] = [];
  function visit(node: ts.Node, inClass = false): void {
    if (ts.isJsxAttribute(node)) {
      inClass = node.name.getText(tree) === "className";
    } else if (ts.isBinaryExpression(node) && ts.isPropertyAccessExpression(node.left)) {
      inClass ||= node.left.name.text === "className";
    } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const receiver = node.expression.expression;
      inClass ||= ts.isPropertyAccessExpression(receiver) && receiver.name.text === "classList";
      inClass ||= node.expression.name.text === "setAttribute" &&
        node.arguments[0]?.getText(tree).replace(/['"]/g, "") === "class";
    }
    if (inClass && (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node))) {
      for (const token of node.text.split(/\s+/)) {
        if (excluded.has(token)) {
          const { line } = tree.getLineAndCharacterOfPosition(node.getStart());
          errors.push(`${path}:${line + 1} ${token}`);
        }
      }
    }
    ts.forEachChild(node, (child) => visit(child, inClass));
  }
  visit(tree);
  return errors;
}

test("production class literals stay outside the excluded utility set", () => {
  const errors: string[] = [];
  for (const path of readdirSync("src", { recursive: true, encoding: "utf8" })) {
    if (!/\.[jt]sx?$/.test(path) || path.includes(".test.")) continue;
    const source = readFileSync(join("src", path), "utf8");
    if (Array.from(excluded).some((token) => source.includes(token))) {
      errors.push(...conflicts(path, source));
    }
  }
  expect(errors).toEqual([]);
});

test("excluded names are allowed in prose but detected in class expressions", () => {
  expect(excluded.size).toBeGreaterThan(0);
  for (const token of excluded) {
    expect(conflicts("view.tsx", `<p title="${token}">${token}</p>`)).toEqual([]);
    expect(conflicts("view.tsx", `<p className={ok ? "flex ${token}" : ""} />`)).toHaveLength(1);
    expect(conflicts("view.js", `el.className = "${token}"`)).toHaveLength(1);
    expect(conflicts("view.js", `el.classList.add("${token}")`)).toHaveLength(1);
    expect(conflicts("view.js", `el.setAttribute("class", "${token}")`)).toHaveLength(1);
  }
});
