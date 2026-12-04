// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared executable-script fixtures for build and streamed deployment.

/** HTML and independently specified script bodies both CSP parsers must recognise. */
export const CSP_PARSER_CORPUS = [
  { name: "plain script", html: "<script>run()</script>", bodies: ["run()"] },
  { name: "empty script", html: "<script></script>", bodies: [] },
  { name: "whitespace body", html: "<script> \n</script>", bodies: [" \n"] },
  { name: "external script", html: '<script src="/app.js">ignored()</script>', bodies: [] },
  { name: "unquoted source", html: "<script SRC=/app.js>ignored()</script>", bodies: [] },
  { name: "empty source", html: '<script src="">ignored()</script>', bodies: [] },
  { name: "boolean source", html: "<script src>ignored()</script>", bodies: [] },
  { name: "data source", html: '<script data-src="/lazy.js">run()</script>', bodies: ["run()"] },
  { name: "other hyphenated source", html: "<script lazy-src=/lazy.js>run()</script>", bodies: ["run()"] },
  { name: "source text in a value", html: '<script data-info=" src=/lazy.js">run()</script>', bodies: ["run()"] },
  { name: "data type", html: '<script data-type="application/json">run()</script>', bodies: ["run()"] },
  { name: "non-ASCII source attribute name", html: '<script \u00a0src="/ignored.js">run()</script>', bodies: ["run()"] },
  { name: "non-ASCII type attribute name", html: '<script \u00a0type="text/plain">run()</script>', bodies: ["run()"] },
  { name: "empty type", html: '<script type="">run()</script>', bodies: ["run()"] },
  { name: "whitespace type", html: '<script type=" ">ignored()</script>', bodies: [] },
  { name: "padded module is a data block", html: '<script type=" module ">ignored()</script>', bodies: [] },
  { name: "padded JavaScript", html: '<script type=" text/javascript ">run()</script>', bodies: ["run()"] },
  { name: "module", html: '<script type="module">run()</script>', bodies: ["run()"] },
  { name: "unquoted JavaScript", html: "<script type=text/javascript>run()</script>", bodies: ["run()"] },
  { name: "JavaScript parameter is a data block", html: '<script type="text/javascript; charset=utf-8">run()</script>', bodies: [] },
  { name: "case and spacing", html: "<SCRIPT TYPE = 'APPLICATION/JAVASCRIPT'>run()</SCRIPT>", bodies: ["run()"] },
  { name: "legacy JavaScript MIME", html: '<script type="text/ecmascript">run()</script>', bodies: ["run()"] },
  { name: "named slash", html: '<script type="text&sol;javascript">run()</script>', bodies: ["run()"] },
  { name: "decimal slash", html: '<script type="text&#47;javascript">run()</script>', bodies: ["run()"] },
  { name: "hexadecimal slash", html: '<script type="text&#x2F;javascript">run()</script>', bodies: ["run()"] },
  { name: "reference without semicolon", html: '<script type="text&#x2fjavascript">run()</script>', bodies: ["run()"] },
  { name: "encoded module letter", html: '<script type="m&#111;dule">run()</script>', bodies: ["run()"] },
  { name: "named period", html: '<script type="text/javascript1&period;0">run()</script>', bodies: ["run()"] },
  { name: "named ASCII whitespace", html: '<script type="&Tab;text/javascript&NewLine;">run()</script>', bodies: ["run()"] },
  { name: "out of range reference", html: '<script type="text/&#1114112;">ignored()</script>', bodies: [] },
  { name: "surrogate reference", html: '<script type="text/&#55296;">ignored()</script>', bodies: [] },
  { name: "null reference", html: '<script type="text/javascript&#0;">ignored()</script>', bodies: [] },
  { name: "named references are case sensitive", html: '<script type="text&SOL;javascript">ignored()</script>', bodies: [] },
  { name: "reference is not decoded twice", html: '<script type="text&amp;sol;javascript">ignored()</script>', bodies: [] },
  { name: "JSON", html: '<script type="application/json">{"a":1}</script>', bodies: [] },
  { name: "unquoted JSON-LD", html: '<script type=application/ld+json>{"a":1}</script>', bodies: [] },
  { name: "plain text", html: '<script type="text/plain">not JavaScript</script>', bodies: [] },
  { name: "import map", html: '<script type=importmap>{"imports":{}}</script>', bodies: [] },
  { name: "speculation rules", html: '<script type="speculationrules">{}</script>', bodies: [] },
  { name: "unknown type", html: '<script type="application/unknown">ignored()</script>', bodies: [] },
  { name: "first duplicate type wins", html: '<script type="text/plain" type="module">ignored()</script>', bodies: [] },
  { name: "quoted angle bracket", html: '<script data-label="a > b">run()</script>', bodies: ["run()"] },
  { name: "different element", html: "<script-widget>ignored()</script-widget>", bodies: [] },
  { name: "duplicate bodies", html: "<script>run()</script><script>run()</script>", bodies: ["run()", "run()"] },
];
