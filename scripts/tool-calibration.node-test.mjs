// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Negative controls for the lint and type-check gates
import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { ESLint } from "eslint";
import ts from "typescript";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// A path inside src/ that no file occupies, so the repository's own rules and ignores apply.
const probePath = join(projectRoot, "src/lib/tool-calibration-probe.ts");

/** Lint one source text as if it were the given file, with the repository's ESLint configuration. */
async function lint(source, filePath = probePath) {
  const [result] = await new ESLint({ cwd: projectRoot }).lintText(source, { filePath });
  return result.messages.filter((message) => message.severity === 2).map((message) => message.ruleId);
}

/** Type-check one source text as the probe file with the compiler options of tsconfig.json. */
function typeCheck(source) {
  const configPath = join(projectRoot, "tsconfig.json");
  const { config, error } = ts.readConfigFile(configPath, ts.sys.readFile);
  assert.equal(error, undefined);
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, projectRoot, undefined, configPath);
  const host = ts.createCompilerHost(options);
  const readSource = host.getSourceFile.bind(host);
  host.getSourceFile = (fileName, languageVersion, ...rest) =>
    resolve(fileName) === probePath
      ? ts.createSourceFile(fileName, source, languageVersion, true)
      : readSource(fileName, languageVersion, ...rest);
  host.fileExists = ((exists) => (fileName) => resolve(fileName) === probePath || exists(fileName))(host.fileExists);
  const program = ts.createProgram({ rootNames: [probePath], options: { ...options, incremental: false }, host });
  return { strict: options.strict, codes: ts.getPreEmitDiagnostics(program).map((diagnostic) => diagnostic.code) };
}

test("the lint gate refuses an explicit any and accepts the same code typed", { timeout: 600_000 }, async () => {
  assert.deepEqual(await lint("export function echo(value: any): any {\n  return value;\n}\n"), [
    "@typescript-eslint/no-explicit-any",
    "@typescript-eslint/no-explicit-any",
  ]);
  assert.deepEqual(await lint("export function echo(value: string): string {\n  return value;\n}\n"), []);
});

test("the lint gate refuses an error message or a confirmation that no screen reader hears", { timeout: 600_000 }, async () => {
  const page = join(projectRoot, "src/app/tool-calibration-probe.tsx");
  const shown = (element) => `export const Probe = ({ error, busError, saveNotice, OFFLINE_NOTICE }: { error: string; busError: Error; saveNotice: string; OFFLINE_NOTICE: string }) => (\n  ${element}\n);\n`;
  for (const silent of [
    "<p>{error}</p>",
    '<p className="text-red-400">{busError.message}</p>',
    '<p role="note">{error}</p>',
    "<p>{saveNotice}</p>",
  ]) {
    assert.deepEqual(await lint(shown(silent), page), ["fluctara/announced-errors"], silent);
  }
  for (const heard of [
    '<p role="alert">{error}</p>',
    '<p role="status">{busError.message}</p>',
    '<div aria-live="polite"><p>{error}</p></div>',
    '<div aria-live="polite">{saveNotice && <p>{saveNotice}</p>}</div>',
    "<p>{busError.name}</p>",
    "<p>{OFFLINE_NOTICE}</p>",
  ]) {
    assert.deepEqual(await lint(shown(heard), page), [], heard);
  }
});

test("the lint gate refuses a property whose result nobody waits for", { timeout: 600_000 }, async () => {
  const property = "fc.assert(fc.property(fc.boolean(), (value) => value || !value));\n";
  assert.deepEqual(await lint(`import fc from "fast-check";\n${property}`), ["no-restricted-syntax"]);
  assert.deepEqual(await lint(`import fc from "fast-check";\nawait ${property}`), []);
});

test("the type check is strict and refuses an assignment of the wrong type", { timeout: 600_000 }, () => {
  const refused = typeCheck('export const count: number = "seven";\n');
  assert.equal(refused.strict, true);
  assert.deepEqual(refused.codes, [2322]);
  assert.deepEqual(typeCheck("export const count: number = 7;\n").codes, []);
});
