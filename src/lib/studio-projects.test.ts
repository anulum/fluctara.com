// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Workspace reference wire validation
import { beforeEach, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { authenticatedFetch } from "./api";
import { parseStudioTimeline } from "./studio-timeline";
import timelineFixture from "../../tests/fixtures/studio-timeline.json";
import { parsePortableStudioProject, parseStudioProjectContent, parseStudioProjectRevision,
  studioProjects, type StudioProjectContent } from "./studio-projects";
vi.mock("./api", () => ({ authenticatedFetch: vi.fn() }));

const content: StudioProjectContent = { schema_version: "fluctara.studio-project.v1", title: "Štúdio",
  settings: { generator_schema: "audio-generators.v1", generator: "noise", parameters: { duration_s: 1, color: "pink" } }, source_refs: [] };
const row = { project_id: "studio-" + "a".repeat(32), revision: 2, content, sha256: "b".repeat(64) };
const signal = () => new AbortController().signal;
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("crypto", webcrypto); });
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

it("uses the shared transport with exact retry keys and committed revision boundaries", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValue(response(row));
  expect(await studioProjects.save(content, "same-key", null, signal())).toEqual(row);
  expect(JSON.parse(String(vi.mocked(authenticatedFetch).mock.calls[0][1]?.body))).toEqual({content, idempotency_key:"same-key"});
  vi.mocked(authenticatedFetch).mockResolvedValue(response(row));
  await studioProjects.save(content, "revision-key", row, signal());
  expect(JSON.parse(String(vi.mocked(authenticatedFetch).mock.calls[1][1]?.body)).expected_revision).toBe(2);
  vi.mocked(authenticatedFetch).mockResolvedValue(response(row));
  expect(await studioProjects.read(row.project_id, signal())).toEqual(row);
  vi.mocked(authenticatedFetch).mockResolvedValue(response([row]));
  expect(await studioProjects.list(signal())).toEqual([row]);
  vi.mocked(authenticatedFetch).mockResolvedValue(response({project_id:row.project_id, revision:2}));
  await studioProjects.delete(row,"delete-key",signal());
});

it("verifies exact portable Unicode text and preserves its digest on export/import", async () => {
  const content_json = JSON.stringify(content);
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(content_json))), b=>b.toString(16).padStart(2,"0")).join("");
  const portable = {schema_version:"fluctara.studio-export.v1" as const, content_json, sha256};
  expect(await parsePortableStudioProject(portable)).toEqual(portable);
  await expect(parsePortableStudioProject({...portable,content_json:content_json+" "})).rejects.toThrow("digest");
  vi.mocked(authenticatedFetch).mockResolvedValue(response(portable));
  expect(await studioProjects.export(row,signal())).toEqual(portable);
  expect(vi.mocked(authenticatedFetch).mock.calls[0][0]).toContain("/export?revision=2");
  vi.mocked(authenticatedFetch).mockResolvedValue(response(row));
  expect(await studioProjects.import(portable,"import-key",signal())).toEqual(row);
});

it.each([401,404,409,422,503])("preserves HTTP status %s without adopting an invalid response",async(status)=>{
  vi.mocked(authenticatedFetch).mockResolvedValue(response({},status));
  await expect(studioProjects.read(row.project_id,signal())).rejects.toMatchObject({status});
});

it("refuses aborted and malformed responses without fetching or replacing a draft",async()=>{
  const controller=new AbortController();controller.abort();
  await expect(studioProjects.list(controller.signal)).rejects.toThrow();
  expect(authenticatedFetch).not.toHaveBeenCalled();
  for(const value of [null,[],{...row,revision:0},{...row,project_id:"foreign"},{...row,sha256:"bad"}]) expect(()=>parseStudioProjectRevision(value)).toThrow();
  for(const value of [{...content,schema_version:"old"},{...content,title:""},{...content,title:42},{...content,source_refs:[{}]},
    {...content,settings:{...content.settings,parameters:{duration_s:Infinity}}},
    {...content,settings:{...content.settings,parameters:{duration_s:true}}}]) expect(()=>parseStudioProjectContent(value)).toThrow();
  await expect(parsePortableStudioProject({})).rejects.toThrow();
  vi.mocked(authenticatedFetch).mockResolvedValue(response({}));
  await expect(studioProjects.list(signal())).rejects.toThrow("library");
  vi.mocked(authenticatedFetch).mockResolvedValue(response({revision:1}));
  await expect(studioProjects.delete(row,"key",signal())).rejects.toThrow("acknowledgement");
});


it("preserves JSON parameter keys and discards a response aborted during transport", async()=>{
  const parameters=JSON.parse('{"__proto__":"literal","duration_s":1}');
  const parsed=parseStudioProjectContent({...content,settings:{...content.settings,parameters}});
  expect(Object.hasOwn(parsed.settings.parameters,"__proto__")).toBe(true);
  expect(parsed.settings.parameters["__proto__"]).toBe("literal");
  const controller=new AbortController();
  vi.mocked(authenticatedFetch).mockImplementation(async()=>{controller.abort();return response(row);});
  await expect(studioProjects.read(row.project_id,controller.signal)).rejects.toThrow();
});

it("preserves exact chaos coordinates and refuses vectors outside their supported field", () => {
  const settings = { generator_schema: "audio-generators.v1", generator: "chaos", parameters: { duration_s: 0.1, initial_state: [0.1, -2, 3.25] } };
  const parsed = parseStudioProjectContent({ ...content, settings });
  expect(parsed.settings.parameters.initial_state).toEqual([0.1, -2, 3.25]);
  expect(Object.isFrozen(parsed.settings.parameters.initial_state)).toBe(true);
  for (const initial_state of [[1, 2], [1, 2, 3, 4], [true, 2, 3], ["1", 2, 3], [Infinity, 2, 3], [2 ** 54, 2, 3]]) {
    expect(() => parseStudioProjectContent({ ...content, settings: { ...settings, parameters: { initial_state } } })).toThrow();
  }
  expect(() => parseStudioProjectContent({ ...content, settings: { ...settings, parameters: { duration_s: [1, 2, 3] } } })).toThrow();
});

it("reads server titles at the Unicode code-point limit without truncating them", async () => {
  const title = "🌙".repeat(160);
  vi.mocked(authenticatedFetch).mockResolvedValue(response({...row,content:{...content,title}}));
  expect((await studioProjects.read(row.project_id,signal())).content.title).toBe(title);
  expect(()=>parseStudioProjectContent({...content,title:title+"x"})).toThrow();
});

it.each(["\ud800", "bad\u0000title"])("refuses invalid portable title %j", title=>{
  expect(()=>parseStudioProjectContent({...content,title})).toThrow();
});

it("refuses a valid digest whose export envelope names the other content version", async () => {
  for (const document of [content, parseStudioTimeline(timelineFixture)]) {
    const content_json = JSON.stringify(document);
    const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content_json))).toString("hex");
    const schema_version = document.schema_version === "fluctara.studio-project.v1" ? "fluctara.studio-export.v2" : "fluctara.studio-export.v1";
    await expect(parsePortableStudioProject({ schema_version, content_json, sha256 })).rejects.toThrow("Project and envelope versions differ.");
  }
  expect(authenticatedFetch).not.toHaveBeenCalled();
});

it("refuses a save response from the other version and preserves a correctly versioned timeline", async () => {
  const timeline = parseStudioTimeline(timelineFixture);
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(response({ ...row, content: timeline }));
  await expect(studioProjects.save(content, "generator-save", null, signal())).rejects.toThrow("Saved project version changed unexpectedly.");
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(response(row));
  await expect(studioProjects.save(timeline, "timeline-save", null, signal())).rejects.toThrow("Saved project version changed unexpectedly.");
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(response({ ...row, content: timeline }));
  expect((await studioProjects.save(timeline, "timeline-retry", null, signal())).content).toEqual(timeline);
  const bodies = vi.mocked(authenticatedFetch).mock.calls.map(([, options]) => JSON.parse(String(options?.body)));
  expect(bodies.map(body => body.content.schema_version)).toEqual(["fluctara.studio-project.v1", "fluctara.studio-project.v2", "fluctara.studio-project.v2"]);
  expect(bodies.map(body => body.idempotency_key)).toEqual(["generator-save", "timeline-save", "timeline-retry"]);
});
