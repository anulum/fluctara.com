#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Standalone Node locale-catalogue parity and ICU plural syntax gate

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const UNFINISHED_RE = /\b(?:TODO|TBD|FIXME|XXX)\b|\?\?\?/i;
const VALID_PLURAL_KEYWORDS = new Set(["zero", "one", "two", "few", "many", "other"]);

function isValidPluralSelector(key) {
  return VALID_PLURAL_KEYWORDS.has(key) || /^=\d+$/.test(key);
}

function parseTopLevelPlaceholder(template, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < template.length; i += 1) {
    const ch = template[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        const rawBody = template.slice(openIndex + 1, i);
        const name = rawBody.split(",")[0].trim();
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
          throw new SyntaxError(`Invalid placeholder name "${name}"`);
        }
        return { name, endIndex: i, rawBody };
      }
    }
  }
  throw new SyntaxError(`Unbalanced opening brace at index ${openIndex}`);
}

function parsePluralCases(body) {
  const cases = {};
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i])) i += 1;
    if (i >= body.length) break;
    const keyStart = i;
    while (i < body.length && !/[\s{}]/.test(body[i])) i += 1;
    const caseKey = body.slice(keyStart, i);
    if (!isValidPluralSelector(caseKey)) {
      throw new SyntaxError(`Invalid plural selector "${caseKey}"`);
    }
    while (i < body.length && /\s/.test(body[i])) i += 1;
    if (body[i] !== "{") {
      throw new SyntaxError(`Expected "{" after plural selector "${caseKey}"`);
    }
    let depth = 0;
    const contentStart = i + 1;
    let contentEnd = -1;
    for (; i < body.length; i += 1) {
      if (body[i] === "{") depth += 1;
      else if (body[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          contentEnd = i;
          i += 1;
          break;
        }
      }
    }
    if (contentEnd < 0 || depth !== 0) {
      throw new SyntaxError(`Unclosed plural branch for selector "${caseKey}"`);
    }
    cases[caseKey] = body.slice(contentStart, contentEnd);
  }
  if (!("other" in cases)) {
    throw new SyntaxError('ICU plural block requires an explicit "other" fallback branch');
  }
  return cases;
}

/** Extract sorted placeholder names while strictly validating balanced braces and ICU plural syntax. */
export function extractPlaceholders(template) {
  const names = new Set();
  for (let i = 0; i < template.length; i += 1) {
    const ch = template[i];
    if (ch === "}") throw new SyntaxError(`Unmatched closing brace at index ${i}`);
    if (ch === "{") {
      const parsed = parseTopLevelPlaceholder(template, i);
      names.add(parsed.name);
      const commaIdx = parsed.rawBody.indexOf(",");
      if (commaIdx >= 0) {
        const rest = parsed.rawBody.slice(commaIdx + 1);
        const secondComma = rest.indexOf(",");
        if (secondComma >= 0 && rest.slice(0, secondComma).trim() === "plural") {
          const cases = parsePluralCases(rest.slice(secondComma + 1));
          for (const branch of Object.values(cases)) {
            for (const nested of extractPlaceholders(branch)) names.add(nested);
          }
        }
      }
      i = parsed.endIndex;
    }
  }
  return [...names].sort();
}

function loadLocaleObject(relPath) {
  const absPath = resolve(rootDir, relPath);
  const src = readFileSync(absPath, "utf8");
  const sf = ts.createSourceFile(absPath, src, ts.ScriptTarget.ESNext, true);
  let objectNode = null;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
      objectNode = node.initializer;
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  if (!objectNode) throw new Error(`No exported object literal in ${relPath}`);
  function evalObj(expr, prefix = "", out = {}) {
    for (const prop of expr.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : "";
      const path = prefix ? `${prefix}.${key}` : key;
      if (ts.isStringLiteral(prop.initializer) || ts.isNoSubstitutionTemplateLiteral(prop.initializer)) {
        out[path] = prop.initializer.text;
      } else if (ts.isObjectLiteralExpression(prop.initializer)) {
        evalObj(prop.initializer, path, out);
      }
    }
    return out;
  }
  return evalObj(objectNode);
}

/** Audit a reference flat map against peer locale maps. */
export function auditFlatCatalogues(en, peers) {
  const errors = [];
  const enPlaceholders = new Map();
  for (const [k, v] of Object.entries(en)) {
    if (!v.trim()) errors.push(`en:${k} is empty`);
    if (UNFINISHED_RE.test(v)) errors.push(`en:${k} has unfinished marker`);
    try {
      enPlaceholders.set(k, extractPlaceholders(v));
    } catch (err) {
      errors.push(`en:${k} syntax error: ${err.message}`);
    }
  }
  for (const [locale, flat] of Object.entries(peers)) {
    for (const k of Object.keys(en)) {
      if (!(k in flat)) {
        errors.push(`${locale}:${k} missing`);
        continue;
      }
      const v = flat[k];
      if (!v.trim()) errors.push(`${locale}:${k} is empty`);
      if (UNFINISHED_RE.test(v)) errors.push(`${locale}:${k} has unfinished marker`);
      try {
        const ph = extractPlaceholders(v);
        const expected = enPlaceholders.get(k) ?? [];
        if (ph.join(",") !== expected.join(",")) {
          errors.push(`${locale}:${k} placeholder mismatch: expected [${expected}] got [${ph}]`);
        }
      } catch (err) {
        errors.push(`${locale}:${k} syntax error: ${err.message}`);
      }
    }
    for (const k of Object.keys(flat)) {
      if (!(k in en)) errors.push(`${locale}:${k} extra key`);
    }
  }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const en = loadLocaleObject("src/locales/en.ts");
  const sk = loadLocaleObject("src/locales/sk.ts");
  const errors = auditFlatCatalogues(en, { sk });
  if (errors.length > 0) {
    console.error("Locale parity gate FAILED:");
    for (const err of errors) console.error(" -", err);
    process.exit(1);
  }
  console.log(`PASS: locale catalogue parity verified (${Object.keys(en).length} keys across en, sk)`);
}
