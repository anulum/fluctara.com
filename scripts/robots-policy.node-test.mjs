// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — app.fluctara.com robots.txt keeps the AI training reservation

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const ROBOTS = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");

/** Group the robots.txt records: each run of User-agent lines owns the rules that follow it. */
function groups(text) {
  const result = new Map();
  let agents = [];
  let collectingAgents = false;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const [field, ...rest] = line.split(":");
    const value = rest.join(":").trim();
    if (field.toLowerCase() === "user-agent") {
      if (!collectingAgents) agents = [];
      collectingAgents = true;
      assert.ok(!result.has(value.toLowerCase()), `duplicate group for ${value}`);
      agents.push(value.toLowerCase());
      result.set(value.toLowerCase(), []);
    } else {
      collectingAgents = false;
      for (const agent of agents) result.get(agent).push(`${field.toLowerCase()}: ${value}`);
    }
  }
  return result;
}

const GROUPS = groups(ROBOTS);

test("every other agent may fetch the whole app so its noindex directives are seen", () => {
  assert.deepEqual(GROUPS.get("*"), ["allow: /"]);
});

test("the IETF AI training usage preference refuses training to every operator that reads it", () => {
  assert.deepEqual(GROUPS.get("__usage_ai-training"), ["disallow: /"]);
});

test("every named training crawler is refused the whole app and nothing else", () => {
  const named = [...GROUPS.keys()].filter((agent) => agent !== "*");
  assert.ok(named.length >= 30, `expected at least 30 refused groups, found ${named.length}`);
  for (const agent of named) assert.deepEqual(GROUPS.get(agent), ["disallow: /"], agent);
  for (const agent of ["gptbot", "claudebot", "ccbot", "google-extended", "applebot-extended", "bytespider"]) {
    assert.ok(GROUPS.has(agent), `missing training crawler ${agent}`);
  }
});

test("search and user-requested fetch agents keep falling under the wildcard", () => {
  for (const agent of [
    "googlebot",
    "bingbot",
    "applebot",
    "oai-searchbot",
    "chatgpt-user",
    "claude-searchbot",
    "claude-user",
    "perplexity-user",
    "duckassistbot",
  ]) {
    assert.ok(!GROUPS.has(agent), `${agent} must not get its own group`);
  }
});

test("a repeated agent or a rule outside the reservation is refused", () => {
  assert.throws(() => groups("User-agent: GPTBot\nDisallow: /\nUser-agent: gptbot\nDisallow: /\n"), /duplicate group/);
  const loosened = groups(`${ROBOTS}\nUser-agent: Example-Trainer\nAllow: /\n`);
  assert.notDeepEqual(loosened.get("example-trainer"), ["disallow: /"]);
  const shared = groups("User-agent: A\nUser-agent: B\nDisallow: /\n# note\n\nUser-agent: C\nAllow: /\n");
  assert.deepEqual([...shared.entries()], [
    ["a", ["disallow: /"]],
    ["b", ["disallow: /"]],
    ["c", ["allow: /"]],
  ]);
});
