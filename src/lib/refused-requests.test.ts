// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — What a person reads when a real server refuses a request

import { createServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { failureText, refusalText, UNEXPLAINED_REFUSAL } from "./failure-text";
import { refusedForChoice } from "./privacy-choice";

let answer = { status: 503, body: "" };
const server = createServer((_request, response) => {
  response.writeHead(answer.status, { "Content-Type": answer.body.startsWith("{") ? "application/json" : "text/html" }).end(answer.body);
});
let api: typeof import("./api");
let clients: Record<string, () => Promise<unknown>>;

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing loopback address");
  // The address is read when the modules load, so they are loaded after the server.
  vi.stubEnv("NEXT_PUBLIC_API_BASE", `http://127.0.0.1:${address.port}`);
  api = await import("./api");
  const { signal } = new AbortController();
  const [carriers, studio, projects, study, lab, stored, listening, cards, ambient, sleep] = await Promise.all([
    import("./functional-carriers"), import("./studio-request"), import("./studio-projects"),
    import("./experiment-studio-api"), import("./cosmic-lab-api"), import("./audio-resources"),
    import("./listening-client"), import("./cymatics/resonance-card"), import("./ambient/catalogue"),
    import("./sleep/client"),
  ]);
  clients = {
    "a page that asks for JSON": () => api.authenticatedJson("/api/v1/therapy/exercises"),
    "the export of the account": () => api.api.downloadPrivacyExport("human"),
    "the functional carriers": () => carriers.fetchFunctionalCarrierCatalogue(),
    "a functional carrier": () => carriers.renderServerFunctionalCarrierWav({}),
    "the acoustic dose": () => carriers.projectServerAcousticDose(78, 1),
    "the generator settings": () => studio.loadGeneratorConstraints(signal),
    "a study sound": () => study.experimentStudioApi.blindedAudio("study", 1, "ticket"),
    "a file of the lab": () => lab.cosmicLabApi.bundle("exploration"),
    "stored audio": () => stored.readAudioUsage("owner"),
    "a listening session": () => new listening.ListeningClient("owner").local("intent", "focus", 60),
    "the keys of a card": () => cards.fetchResonanceCardKeys(),
    "the ambient sounds": () => ambient.fetchAmbientCatalogue(),
    "the studio projects": () => projects.studioProjects.list(signal),
    "a sleep sound": () => new sleep.SleepClient("owner").renderSleepAudio({ session_type: "tmr_cue" }, signal),
  };
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  vi.unstubAllEnvs();
});

/** What a page shows for the refusal of one client. */
async function shown(client: () => Promise<unknown>): Promise<string> {
  const reason = await client().then(() => { throw new Error("The request was not refused"); }, (failure: unknown) => failure);
  return failureText(reason, "The page's own sentence.");
}

describe("a gateway that refuses without a reason", () => {
  it.each([
    "a page that asks for JSON", "the export of the account", "the functional carriers", "a functional carrier",
    "the acoustic dose", "the generator settings", "a study sound", "a file of the lab", "stored audio",
    "a listening session", "the keys of a card", "the ambient sounds", "the studio projects", "a sleep sound",
  ])("says what helps and names no status: %s", async (name) => {
    answer = { status: 418, body: "<html><body>refused</body></html>" };
    const sentence = await shown(clients[name]);
    expect(sentence).toContain(UNEXPLAINED_REFUSAL);
    expect(sentence).not.toMatch(/\d|html|JSON/);
  });
});

describe("a server that explains its refusal", () => {
  it("is quoted with its own sentence", async () => {
    answer = { status: 409, body: JSON.stringify({ detail: "This claim was withdrawn." }) };
    expect(await shown(clients["a page that asks for JSON"])).toBe("This claim was withdrawn.");
    expect(await shown(clients["a file of the lab"])).toBe("This claim was withdrawn.");
    expect(await shown(clients["a listening session"])).toBe("This claim was withdrawn.");
  });

  it("leaves the choice of the sentence to the page when it answers with a code or a list only", async () => {
    answer = { status: 403, body: JSON.stringify({ detail: { code: "privacy_choice_required", purpose: "PUR-BIOMETRIC" } }) };
    const refused = await api.authenticatedJson("/api/v1/scpn/compile").catch((failure: unknown) => failure);
    expect(refusedForChoice(refused, "PUR-BIOMETRIC")).toBe(true);
    expect(failureText(refused, "The page's own sentence.")).toBe("The page's own sentence.");
    answer = { status: 422, body: JSON.stringify({ detail: [{ loc: ["query", "days"], msg: "Input should be less than 366" }] }) };
    expect(await shown(clients["a page that asks for JSON"])).toBe("The page's own sentence.");
  });

  it("is not quoted with an empty answer", async () => {
    answer = { status: 403, body: "null" };
    expect(await shown(clients["a page that asks for JSON"])).toBe(refusalText(403));
  });
});
