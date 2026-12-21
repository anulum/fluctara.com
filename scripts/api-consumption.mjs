// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Server operations consumed by the app
//
// The backend decides which of its routes can be retired by comparing them with this
// snapshot, so the extraction may over-state what the app uses but must never under-state
// it. Every string the TypeScript checker can resolve to an `/api/` or `/ws/` path is
// recorded. A part it cannot resolve becomes `{}` (characters not known statically: none,
// one segment or several); a path handed to code the extraction cannot follow gets a
// trailing `{}` and the method `ANY`. Literals that are only compared are not sends.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Committed snapshot location, relative to the repository root. */
export const SNAPSHOT_PATH = "config/api-consumption.json";

/** Methods a transport rule may yield; `ANY` means every method, `WS` a WebSocket upgrade. */
const HTTP_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
const MARKERS = ["/api/", "/ws/"];
const EQUALITY = new Set([
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
]);
const MAX_VARIANTS = 256;
const MAX_DEPTH = 8;

/**
 * @typedef {object} TransportRule How one transport derives the method of the path passed as its first argument.
 * @property {"init" | "body" | "fixed" | "method"} kind `init` reads `method` from the RequestInit at
 *   `index` (GET when absent), `body` is POST when an argument exists at `index` and GET
 *   otherwise, `method` reads a direct method argument (defaulting to the rule's
 *   `method` when omitted), and `fixed` is the constant `method`.
 * @property {number} [index] Argument position read by `init`, `body` and `method` rules.
 * @property {string} [method] Method of a `fixed` rule or omitted-argument default of a `method` rule.
 */

/**
 * @typedef {object} ApiOperation One server operation the app sends.
 * @property {string} method HTTP method, `WS` for a WebSocket upgrade or `ANY` for every method.
 * @property {string} path Path with `{}` for characters not known statically.
 * @property {string[]} sources Repository-relative files that send it.
 */

/**
 * @typedef {object} ApiConsumption Result of one extraction.
 * @property {ApiOperation[]} operations Operations sorted by path, then method.
 * @property {string[]} errors Transport rules that match no call.
 */

/**
 * Transport rules keyed as `<repository-relative file>#<function>`; `lib#<name>` names a
 * browser global.
 *
 * @type {Readonly<Record<string, TransportRule>>}
 */
export const TRANSPORTS = {
  "lib#fetch": { kind: "init", index: 1 },
  "lib#WebSocket": { kind: "fixed", method: "WS" },
  "lib#EventSource": { kind: "fixed", method: "GET" },
  "src/lib/api-client/transport.ts#requestResponse": { kind: "init", index: 1 },
  "src/lib/api-client/transport.ts#request": { kind: "init", index: 1 },
  "src/lib/api-client/transport.ts#requestBlob": { kind: "fixed", method: "GET" },
  "src/lib/api-client/transport.ts#authenticatedFetch": { kind: "init", index: 1 },
  "src/lib/api-client/transport.ts#authenticatedJson": { kind: "init", index: 1 },
  "src/lib/api-client/transport.ts#streamSrc": { kind: "fixed", method: "GET" },
  "src/lib/listening-client.ts#request": { kind: "body", index: 1 },
  "src/lib/cymatics/client.ts#request": { kind: "method", index: 2, method: "GET" },
  "src/lib/arsis/client.ts#request": { kind: "method", index: 2, method: "GET" },
  "src/lib/sleep/client.ts#request": { kind: "method", index: 2, method: "GET" },
  "src/lib/evidence-findings/client.ts#request": { kind: "init", index: 1 },
  "src/lib/cosmic-lab-api.ts#download": { kind: "fixed", method: "GET" },
  "src/lib/audio-resources.ts#read": { kind: "method", index: 3, method: "GET" },
  "src/lib/audio-generation.ts#generate": { kind: "fixed", method: "POST" },
  "src/lib/protocol-audio.ts#queuedProtocol": { kind: "fixed", method: "POST" },
  "src/lib/experience-bundle-client.ts#response": { kind: "init", index: 2 },
  "src/lib/studio-projects.ts#request": { kind: "method", index: 1, method: "GET" },
  "src/lib/studio-export-client.ts#response": { kind: "method", index: 1, method: "GET" },
  "src/lib/studio-export-client.ts#job": { kind: "method", index: 1, method: "GET" },
  "src/lib/generators.ts#generateQueuedAudio": { kind: "fixed", method: "POST" },
};

/** Return whether a path belongs to the extraction scope: application source, not tests. */
export function isSourceFile(path) {
  return /\.[jt]sx?$/.test(path) && !/\.(test|spec)\.[jt]sx?$/.test(path) && !path.endsWith(".d.ts");
}

/** Build a TypeScript program over the non-test sources under `src/`. */
export function createProgram(root = projectRoot) {
  const configPath = join(root, "tsconfig.json");
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
  // The application tsconfig lists typed roots only. Include JavaScript entry
  // points in src too, including modules loaded lazily by the anatomy viewer.
  const parsed = ts.parseJsonConfigFileContent(
    { ...config.config, include: ["src/**/*"] }, ts.sys, root, { allowJs: true },
  );
  const srcRoot = join(root, "src") + sep;
  const rootNames = parsed.fileNames.filter((file) => resolve(file).startsWith(srcRoot) && isSourceFile(file));
  return ts.createProgram({ rootNames, options: { ...parsed.options, noEmit: true, incremental: false } });
}

/** Remove wrappers that do not change a value: parentheses, `as`, `satisfies` and `!`. */
function unwrapUp(node) {
  let current = node;
  while (
    ts.isParenthesizedExpression(current.parent) ||
    ts.isAsExpression(current.parent) ||
    ts.isSatisfiesExpression(current.parent) ||
    ts.isNonNullExpression(current.parent)
  ) {
    current = current.parent;
  }
  return current;
}

/** Combine variant lists; past the size limit the right side becomes one unknown part. */
function product(left, right) {
  if (left.length * right.length > MAX_VARIANTS) return left.map((a) => `${a}{}`);
  return left.flatMap((a) => right.map((b) => a + b));
}

/** Resolve a type to its string-literal variants, or `null` when it is not a finite literal set. */
function literalVariants(type) {
  const members = type.isUnion() ? type.types : [type];
  const values = [];
  for (const member of members) {
    if (member.isStringLiteral() || member.isNumberLiteral()) values.push(String(member.value));
    else return null;
  }
  return values.length > MAX_VARIANTS ? null : values;
}

/** Resolve an expression to the strings it can take, with `{}` for unknown parts. */
export function resolveVariants(node, checker, depth = 0) {
  if (depth > MAX_DEPTH) return ["{}"];
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isTemplateExpression(node)) {
    let variants = [node.head.text];
    for (const span of node.templateSpans) {
      variants = product(product(variants, resolveVariants(span.expression, checker, depth + 1)), [span.literal.text]);
    }
    return variants;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return product(resolveVariants(node.left, checker, depth + 1), resolveVariants(node.right, checker, depth + 1));
  }
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)) {
    return resolveVariants(node.expression, checker, depth + 1);
  }
  if (ts.isConditionalExpression(node)) {
    return [...resolveVariants(node.whenTrue, checker, depth + 1), ...resolveVariants(node.whenFalse, checker, depth + 1)];
  }
  const literal = literalVariants(checker.getTypeAtLocation(node));
  if (literal) return literal;
  if (ts.isIdentifier(node)) {
    const declaration = constDeclaration(node, checker);
    if (declaration) return resolveVariants(declaration.initializer, checker, depth + 1);
  }
  return ["{}"];
}

/** Return the `const` declaration with an initializer that an identifier refers to, if any. */
function constDeclaration(identifier, checker) {
  const symbol = targetSymbol(checker.getSymbolAtLocation(identifier), checker);
  const declaration = symbol?.valueDeclaration;
  if (!declaration || !ts.isVariableDeclaration(declaration) || !declaration.initializer) return null;
  return declaration.parent.flags & ts.NodeFlags.Const ? declaration : null;
}

/** Follow an import alias to the symbol it names. */
function targetSymbol(symbol, checker) {
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) return checker.getAliasedSymbol(symbol);
  return symbol;
}

/** Normalise one resolved string to an API path, or `null` when it names none. */
export function normalisePath(value) {
  const start = Math.min(...MARKERS.map((marker) => value.indexOf(marker)).filter((index) => index >= 0));
  if (!Number.isFinite(start)) return null;
  let path = value.slice(start);
  const query = path.indexOf("?");
  if (query >= 0) path = path.slice(0, query);
  const hash = path.indexOf("#");
  if (hash >= 0) path = path.slice(0, hash);
  return path.replace(/(\{\})+/g, "{}");
}

/** Return whether a node is one of the string-building expression kinds. */
function isStringExpression(node) {
  return (
    ts.isConditionalExpression(node) ||
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateExpression(node) ||
    (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken)
  );
}

/** Return whether a string expression resolves to at least one API path. */
function namesPath(node, checker) {
  return resolveVariants(node, checker).some((value) => normalisePath(value) !== null);
}

/** Return the outermost string expression that embeds `node`, or `node` itself. */
function outermost(node) {
  let current = unwrapUp(node);
  for (;;) {
    const parent = current.parent;
    const embeds =
      ts.isTemplateSpan(parent) ||
      (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.PlusToken) ||
      (ts.isConditionalExpression(parent) && parent.condition !== current);
    if (!embeds) return current;
    current = unwrapUp(ts.isTemplateSpan(parent) ? parent.parent : parent);
  }
}

/** Identify a callee declaration as a transport key. */
function transportKey(expression, checker, root) {
  const symbol = targetSymbol(checker.getSymbolAtLocation(expression), checker);
  const declaration = symbol?.declarations?.[0];
  if (!declaration) return null;
  const file = declaration.getSourceFile().fileName;
  const name = symbol.getName();
  if (file.includes("/node_modules/typescript/lib/")) {
    // Cache.match and Cache.put use the URL only as a local key. Cache.add
    // performs a fetch and other objects may have unrelated put methods.
    if (ts.isInterfaceDeclaration(declaration.parent) && declaration.parent.name.text === "Cache" &&
        (name === "match" || name === "put")) return "lib#cacheKey";
    return `lib#${name}`;
  }
  return `${relative(root, file).split(sep).join("/")}#${name}`;
}

/** Resolve the methods of a `method` value; unknown values mean every method. */
function methodsOf(node, checker) {
  const values = resolveVariants(node, checker).map((value) => value.toUpperCase());
  return values.every((value) => HTTP_METHODS.has(value)) ? values : ["ANY"];
}

/** Read `method` from a RequestInit-like argument; absent means GET. */
function initMethods(argument, checker) {
  if (!argument) return ["GET"];
  const init = ts.isParenthesizedExpression(argument) ? argument.expression : argument;
  if (!ts.isObjectLiteralExpression(init)) return ["ANY"];
  for (const property of init.properties) {
    if (ts.isSpreadAssignment(property)) return ["ANY"];
    if (property.name && property.name.getText() === "method") {
      if (ts.isPropertyAssignment(property)) return methodsOf(property.initializer, checker);
      return ["ANY"];
    }
  }
  return ["GET"];
}

/** Apply a transport rule to one call. */
function ruleMethods(rule, call, checker) {
  const args = call.arguments;
  if (rule.kind === "fixed") return [rule.method];
  if (rule.kind === "init") return initMethods(args[rule.index], checker);
  if (rule.kind === "method") return args[rule.index] ? methodsOf(args[rule.index], checker) : [rule.method];
  return args.length > rule.index ? ["POST"] : ["GET"];
}

/** Marks a use whose path may be extended by code the extraction cannot follow. */
const EXTENDED = "+";

/** Every method, on the path or any extension of it: the answer when a use escapes analysis. */
const ESCAPED = [`ANY${EXTENDED}`];

/**
 * Work out how a path value is sent, following constants and function returns.
 *
 * @returns Uses such as `POST` (sent as resolved) or `ANY+` (sent with every method, possibly
 *   with more characters appended); an empty list when the value is never sent by itself —
 *   embedded in another recorded path or only compared.
 */
function usageMethods(node, context, depth = 0) {
  const { checker, root, transports } = context;
  if (depth > MAX_DEPTH) return ESCAPED;
  const top = outermost(node);
  const embedded = top !== unwrapUp(node);
  if (embedded && isStringExpression(top) && namesPath(top, checker)) return [];
  const extend = (uses) => (embedded ? uses.map((use) => (use.endsWith(EXTENDED) ? use : use + EXTENDED)) : uses);
  const parent = top.parent;
  if (ts.isBinaryExpression(parent) && EQUALITY.has(parent.operatorToken.kind)) return [];
  if ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && parent.arguments?.[0] === top) {
    const key = transportKey(parent.expression, checker, root);
    if (key === "lib#cacheKey") return [];
    const rule = key ? transports[key] : undefined;
    return rule ? extend(ruleMethods(rule, parent, checker)) : ESCAPED;
  }
  if (ts.isJsxExpression(parent) || ts.isJsxAttribute(parent)) return extend(["GET"]);
  if (ts.isVariableDeclaration(parent) && parent.initializer === top && ts.isIdentifier(parent.name)) {
    return extend(referenceMethods(checker.getSymbolAtLocation(parent.name), context, depth));
  }
  const fn = ts.isReturnStatement(parent)
    ? ts.findAncestor(parent, (candidate) => ts.isFunctionLike(candidate))
    : ts.isArrowFunction(parent) && parent.body === top
      ? parent
      : undefined;
  const name = fn && (fn.name ?? (ts.isVariableDeclaration(fn.parent) ? fn.parent.name : undefined));
  if (name && ts.isIdentifier(name)) return extend(referenceMethods(checker.getSymbolAtLocation(name), context, depth, true));
  if (ts.isPropertyAssignment(parent)) {
    const sibling = parent.parent.properties.find(
      (property) => property !== parent && ts.isPropertyAssignment(property) && property.name.getText() === "method",
    );
    return (sibling ? methodsOf(sibling.initializer, checker) : ["ANY"]).map((use) => use + EXTENDED);
  }
  return ESCAPED;
}

/** Index references once per extraction. Imported aliases and shorthand properties
 * must resolve to the original symbol. Type queries never deliver a request.
 */
function indexReferences(program, checker) {
  const references = new Map();
  function visit(node) {
    if (ts.isIdentifier(node) && !isDeclarationName(node)) {
      const referenced = ts.isShorthandPropertyAssignment(node.parent)
        ? checker.getShorthandAssignmentValueSymbol(node.parent)
        : checker.getSymbolAtLocation(node);
      const symbol = targetSymbol(referenced, checker);
      const nodes = references.get(symbol);
      if (nodes) nodes.push(node);
      else references.set(symbol, [node]);
    }
    ts.forEachChild(node, visit);
  }
  for (const name of program.getRootFileNames()) visit(program.getSourceFile(name));
  return references;
}

/** Union the uses of every reference to a variable (or every call of a function). */
function referenceMethods(symbol, context, depth, called = false) {
  const nodes = context.references.get(symbol);
  if (!nodes) return ESCAPED;
  const uses = new Set();
  for (const node of nodes) {
    const call = called && ts.isCallExpression(node.parent) && node.parent.expression === node;
    const found = called && !call ? ESCAPED : usageMethods(call ? node.parent : node, context, depth + 1);
    for (const use of found) uses.add(use);
  }
  return [...uses];
}

/** Return whether an identifier is the name being declared, imported or inspected only by a type query. */
function isDeclarationName(node) {
  const parent = node.parent;
  return (
    ((ts.isVariableDeclaration(parent) || ts.isFunctionDeclaration(parent) || ts.isParameter(parent)) && parent.name === node) ||
    ts.isTypeQueryNode(parent) ||
    ts.isImportSpecifier(parent) ||
    ts.isImportClause(parent) ||
    ts.isExportSpecifier(parent)
  );
}

/**
 * Extract every server operation the app sends.
 *
 * @param program TypeScript program over the app sources.
 * @param root Repository root used for relative source names and transport keys.
 * @param transports Transport rules keyed as {@link TRANSPORTS}.
 * @returns {ApiConsumption} Sorted operations and the transport rules that match no call.
 */
export function extractApiConsumption(program, root = projectRoot, transports = TRANSPORTS) {
  const checker = program.getTypeChecker();
  const context = { checker, root, references: indexReferences(program, checker), transports };
  const operations = new Map();
  const seenTransports = new Set();
  for (const file of program.getRootFileNames().map((name) => program.getSourceFile(name))) {
    const source = relative(root, file.fileName).split(sep).join("/");
    const visit = (node) => {
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const key = transportKey(node.expression, checker, root);
        if (key && transports[key]) seenTransports.add(key);
      }
      const paths =
        isStringExpression(node) && outermost(node) === unwrapUp(node)
          ? [...new Set(resolveVariants(node, checker).map(normalisePath).filter(Boolean))]
          : [];
      for (const use of paths.length ? usageMethods(node, context) : []) {
        const method = use.endsWith(EXTENDED) ? use.slice(0, -EXTENDED.length) : use;
        for (const resolved of paths) {
          const path = use.endsWith(EXTENDED) ? normalisePath(`${resolved}{}`) : resolved;
          const key = `${method} ${path}`;
          const entry = operations.get(key) ?? { method, path, sources: new Set() };
          entry.sources.add(source);
          operations.set(key, entry);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  const errors = Object.keys(transports)
    .filter((key) => !key.startsWith("lib#") && !seenTransports.has(key))
    .map((key) => `transport rule ${key} matches no call in the app sources`);
  const sorted = [...operations.values()]
    .map((entry) => ({ method: entry.method, path: entry.path, sources: [...entry.sources].sort() }))
    .sort((a, b) => compareText(a.path, b.path) || compareText(a.method, b.method));
  return { operations: sorted, errors };
}

/** Compare by UTF-16 code units, independent of the runtime locale. */
function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Render the committed snapshot text. */
export function renderSnapshot(operations) {
  const document = {
    schema: 1,
    description:
      "Server operations sent by fluctara-app. `{}` stands for characters not known statically (none, one segment or several); `ANY` is every method; `WS` a WebSocket upgrade. Generated by `pnpm api:consumption --write`.",
    operations,
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}

/**
 * Check (default) or rewrite the snapshot.
 *
 * @param argv Command-line arguments; `--write` regenerates the snapshot.
 * @param root Repository root.
 * @param write Receives each output line.
 * @param transports Transport rules keyed as {@link TRANSPORTS}.
 * @returns Process exit status: 0 when the snapshot is current (or was written), otherwise 1.
 */
export function main(argv = [], root = projectRoot, write = (line) => console.log(line), transports = TRANSPORTS) {
  const { operations, errors } = extractApiConsumption(createProgram(root), root, transports);
  for (const error of errors) write(error);
  if (errors.length) return 1;
  const text = renderSnapshot(operations);
  const target = join(root, SNAPSHOT_PATH);
  if (argv.includes("--write")) {
    writeFileSync(target, text);
    write(`API consumption snapshot written: ${operations.length} operations`);
    return 0;
  }
  let committed = "";
  try {
    committed = readFileSync(target, "utf8");
  } catch {
    write(`${SNAPSHOT_PATH} is missing; run pnpm api:consumption --write`);
    return 1;
  }
  if (committed !== text) {
    write(`${SNAPSHOT_PATH} is stale; run pnpm api:consumption --write and review the diff`);
    return 1;
  }
  const unknown = operations.filter((operation) => operation.method === "ANY").length;
  write(`API consumption snapshot current: ${operations.length} operations, ${unknown} with a method not known statically`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
