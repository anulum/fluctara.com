// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — StudioProjectLibrary
import { webcrypto } from "node:crypto";
import { File as NodeFile } from "node:buffer";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { settlePage } from "../../../tests/settle-page";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { authenticatedFetch } from "@/lib/api";
import { studioSchemas, studioTransport } from "./test-fixtures";
import { StudioProjectLibrary } from "./StudioProjectLibrary";
import { StudioAudioExports } from "@/lib/studio-export-client";
import type { StudioProjectContent } from "@/lib/studio-projects";
import { parseStudioTimeline } from "@/lib/studio-timeline";
import timelineFixture from "../../../tests/fixtures/studio-timeline.json";
vi.mock("@/lib/api", () => ({ authenticatedFetch: vi.fn() }));
const content: StudioProjectContent = { schema_version: "fluctara.studio-project.v1", title: "First", settings: { generator_schema: "audio-generators.v1", generator: "noise", parameters: { duration_s: 1, color: "pink" } }, source_refs: [] };
const json = (value: unknown) => new Response(JSON.stringify(value));
const row = (value = content) => ({ project_id: "studio-" + "a".repeat(32), revision: 1, sha256: "b".repeat(64), content: value });
async function projectFile(title: string, name = "project.json") {
  const content_json = JSON.stringify({ ...content, title });
  const sha256 = Buffer.from(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(content_json))).toString("hex");
  return new NodeFile([JSON.stringify({ schema_version: "fluctara.studio-export.v1", content_json, sha256 })], name, { type: "application/json", lastModified: 1 });
}
function upload(file: NodeFile) {
  fireEvent.change(screen.getByLabelText("Import project"), { target: { files: [file] } });
}
beforeEach(() => {
  studioTransport(); vi.clearAllMocks(); vi.mocked(authenticatedFetch).mockReset(); vi.stubGlobal("crypto", webcrypto);
  // These project lifecycle cases own the project transport. Export history has separate real browser gates.
  vi.spyOn(StudioAudioExports.prototype, "list").mockResolvedValue({ jobs: [], next_cursor: null });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("retries identical content under a renamed file with the original import key", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([])).mockRejectedValueOnce(new TypeError("Network lost")).mockResolvedValueOnce(json(row()));
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  await waitFor(() => expect(authenticatedFetch).toHaveBeenCalledTimes(1));
  upload(await projectFile("First"));
  await screen.findByText("Project operation failed.");
  upload(await projectFile("First", "renamed.json"));
  await screen.findByLabelText("Project title");
  const calls = vi.mocked(authenticatedFetch).mock.calls;
  expect(JSON.parse(String(calls[1][1]?.body)).idempotency_key).toBe(JSON.parse(String(calls[2][1]?.body)).idempotency_key);
});

it("assigns a new import key when content changes despite identical file metadata", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([])).mockRejectedValueOnce(new TypeError("Network lost")).mockResolvedValueOnce(json(row({ ...content, title: "Other" })));
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  await waitFor(() => expect(authenticatedFetch).toHaveBeenCalledTimes(1));
  const first = await projectFile("First"); const changed = await projectFile("Other");
  expect(first.size).toBe(changed.size);
  upload(first); await screen.findByText("Project operation failed.");
  upload(changed); await screen.findByDisplayValue("Other");
  const calls = vi.mocked(authenticatedFetch).mock.calls;
  expect(JSON.parse(String(calls[1][1]?.body)).idempotency_key).not.toBe(JSON.parse(String(calls[2][1]?.body)).idempotency_key);
});

it("does not send an import if unmounted while the file is being read", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([]));
  const mounted = render(<StudioProjectLibrary onDirty={vi.fn()} />);
  await waitFor(() => expect(authenticatedFetch).toHaveBeenCalledTimes(1));
  const file = await projectFile("First");
  let complete!: (text: string) => void;
  const delayed = new Promise<string>(resolve => { complete = resolve; });
  const text = await file.text();
  Object.defineProperty(file, "text", { value: () => delayed });
  const digest = vi.spyOn(crypto.subtle, "digest");
  upload(file); mounted.unmount(); complete(text);
  await waitFor(() => expect(digest).toHaveBeenCalledTimes(1));
  await act(async () => { await digest.mock.results[0].value; });
  digest.mockRestore();
  expect(authenticatedFetch).toHaveBeenCalledTimes(1);
});

it("discards an obsolete catalogue failure after a new project has been saved", async () => {
  let rejectList!: (error: Error) => void;
  const list = new Promise<Response>((_resolve, reject) => { rejectList = reject; });
  let finishSave!: (response: Response) => void;
  const save = new Promise<Response>(resolve => { finishSave = resolve; });
  vi.mocked(authenticatedFetch).mockReturnValueOnce(list).mockReturnValueOnce(save);
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "New project" }));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Save project"})).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Save project" }));
  await waitFor(() => expect(authenticatedFetch).toHaveBeenCalledTimes(2));
  await act(async () => { finishSave(json(row())); });
  await screen.findByRole("button", { name: "First · revision 1" });
  await act(async () => { rejectList(new Error("Obsolete catalogue failure")); });
  expect(screen.queryByText("Obsolete catalogue failure")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Project title")).toHaveValue("First");
});

it("opens saved timelines alongside generator projects and creates a versioned timeline through the library", async () => {
  const timeline = parseStudioTimeline(timelineFixture);
  const retained = { ...row(), project_id: "studio-" + "c".repeat(32), content: timeline };
  let finishSave!: () => void;
  vi.mocked(authenticatedFetch).mockImplementation(async (url, options) => {
    if (url === "/api/v1/studio/projects" && options?.method === "POST") {
      const submitted = JSON.parse(String(options.body));
      return new Promise(resolve => { finishSave = () => resolve(json({ ...retained, content: submitted.content })); });
    }
    if (url === "/api/v1/studio/projects") return json([row(), retained]);
    if (url === "/api/v1/studio/projects/" + retained.project_id) return json(retained);
    return new Response(null, { status: 401 });
  });
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: timeline.title + " · revision 1" }));
  await screen.findByDisplayValue(timeline.title);
  expect(screen.getByLabelText("Timeline title")).toHaveValue(timeline.title);
  expect(screen.getByRole("button", { name: "First · revision 1" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "New timeline" }));
  fireEvent.change(screen.getByLabelText("Timeline title"), { target: { value: "Library composition" } });
  fireEvent.click(screen.getByRole("button", { name: "Save timeline" }));
  await waitFor(() => expect(finishSave).toBeTypeOf("function"));
  await act(async () => { finishSave(); });
  await screen.findByRole("button", { name: "Library composition · revision 1" });
  const writes = vi.mocked(authenticatedFetch).mock.calls.filter(([, options]) => options?.method === "POST");
  expect(writes).toHaveLength(1);
  expect(JSON.parse(String(writes[0][1]?.body)).content.schema_version).toBe("fluctara.studio-project.v2");
  expect(screen.getByLabelText("Timeline title")).toHaveValue("Library composition");
});

it("retains the generator draft when replacing it with a timeline is declined", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([]));
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  await waitFor(() => expect(authenticatedFetch).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "New project" }));
  fireEvent.change(screen.getByLabelText("Project title"), { target: { value: "Retained generator draft" } });
  fireEvent.click(screen.getByRole("button", { name: "New timeline" }));
  expect(confirm).toHaveBeenCalledOnce();
  expect(screen.getByLabelText("Project title")).toHaveValue("Retained generator draft");
  expect(screen.queryByLabelText("Timeline title")).not.toBeInTheDocument();
  expect(authenticatedFetch).toHaveBeenCalledTimes(1);
  confirm.mockRestore();
  await settlePage();
});

it("creates a new intentional import after an identical import succeeds", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([])).mockResolvedValueOnce(json(row())).mockResolvedValueOnce(json({ ...row(), project_id: "studio-" + "c".repeat(32) }));
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  await waitFor(() => expect(authenticatedFetch).toHaveBeenCalledTimes(1));
  const file = await projectFile("First");
  upload(file); await screen.findByLabelText("Project title");
  upload(file); await waitFor(() => expect(screen.getAllByRole("button", { name: "First · revision 1" })).toHaveLength(2));
  const calls = vi.mocked(authenticatedFetch).mock.calls;
  expect(JSON.parse(String(calls[1][1]?.body)).idempotency_key).not.toBe(JSON.parse(String(calls[2][1]?.body)).idempotency_key);
});

it("refuses a corrupt import before sending it and permits a corrected retry", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([])).mockResolvedValueOnce(json(row()));
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  await waitFor(() => expect(authenticatedFetch).toHaveBeenCalledTimes(1));
  const valid = await projectFile("First");
  const corrupt = JSON.parse(await valid.text()); corrupt.sha256 = "0".repeat(64);
  upload(new NodeFile([JSON.stringify(corrupt)], "project.json"));
  await screen.findByText("Project content does not match its digest.");
  expect(authenticatedFetch).toHaveBeenCalledTimes(1);
  upload(valid); await screen.findByDisplayValue("First");
  expect(authenticatedFetch).toHaveBeenCalledTimes(2);
});

it("keeps the current draft when switching is declined and clears dirty state on unmount", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([row()]));
  const onDirty = vi.fn(); const mounted = render(<StudioProjectLibrary onDirty={onDirty} />);
  await screen.findByRole("button", { name: "First · revision 1" });
  fireEvent.click(screen.getByRole("button", { name: "New project" }));
  fireEvent.change(screen.getByLabelText("Project title"), { target: { value: "Draft" } });
  fireEvent.click(screen.getByRole("button", { name: "First · revision 1" }));
  expect(confirm).toHaveBeenCalled();
  expect(screen.getByLabelText("Project title")).toHaveValue("Draft");
  expect(authenticatedFetch).toHaveBeenCalledTimes(1);
  expect(onDirty).toHaveBeenLastCalledWith(true);
  mounted.unmount(); expect(onDirty).toHaveBeenLastCalledWith(false);
  confirm.mockRestore();
});

it("loads another page without replacing existing projects and retries the same cursor after failure", async () => {
  const first = Array.from({ length: 50 }, (_, index) => ({ ...row(), project_id: "studio-" + index.toString(16).padStart(32, "0"), content: { ...content, title: `Project ${index}` } }));
  const last = { ...row(), project_id: "studio-" + "f".repeat(32), content: { ...content, title: "Last project" } };
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json(first)).mockRejectedValueOnce(new TypeError("Page unavailable")).mockResolvedValueOnce(json([first[49], last]));
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Load more projects" }));
  await screen.findByText("Project operation failed.");
  expect(screen.getByRole("button", { name: "Project 0 · revision 1" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Load more projects" }));
  await screen.findByRole("button", { name: "Last project · revision 1" });
  expect(screen.getAllByRole("button", { name: "Project 49 · revision 1" })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Load more projects" })).not.toBeInTheDocument();
  const calls = vi.mocked(authenticatedFetch).mock.calls;
  expect(calls[1][0]).toContain("?before=" + first[49].project_id);
  expect(calls[2][0]).toBe(calls[1][0]);
});

it("duplicates the committed revision into an independent project and deletes only the selected copy", async () => {
  const original=row();
  const copy={...row(),project_id:"studio-"+"c".repeat(32)};
  const portable=JSON.parse(await (await projectFile("First")).text());
  vi.mocked(authenticatedFetch)
    .mockResolvedValueOnce(json([original]))
    .mockResolvedValueOnce(json(original))
    .mockResolvedValueOnce(json(portable))
    .mockResolvedValueOnce(json(copy))
    .mockResolvedValueOnce(json({project_id:copy.project_id,revision:1}));
  const confirm=vi.spyOn(window,"confirm").mockReturnValue(true);
  render(<StudioProjectLibrary onDirty={vi.fn()}/>);
  fireEvent.click(await screen.findByRole("button",{name:"First · revision 1"}));
  fireEvent.click(await screen.findByRole("button",{name:"Duplicate project"}));
  await waitFor(()=>expect(screen.getAllByRole("button",{name:"First · revision 1"})).toHaveLength(2));
  const calls=vi.mocked(authenticatedFetch).mock.calls;
  expect(calls[2][0]).toBe(`/api/v1/studio/projects/${original.project_id}/export?revision=1`);
  expect(calls[3][0]).toBe("/api/v1/studio/projects/import");
  expect(JSON.parse(String(calls[3][1]?.body)).portable).toEqual(portable);
  fireEvent.click(screen.getByRole("button",{name:"Delete project"}));
  await waitFor(()=>expect(screen.queryByLabelText("Project title")).not.toBeInTheDocument());
  expect(screen.getAllByRole("button",{name:"First · revision 1"})).toHaveLength(1);
  expect(calls[4][0]).toBe(`/api/v1/studio/projects/${copy.project_id}`);
  expect(calls[4][1]?.method).toBe("DELETE");
  expect(JSON.parse(String(calls[4][1]?.body)).expected_revision).toBe(1);
  expect(confirm).toHaveBeenCalledWith('Delete “First” and all its saved revisions?');
  confirm.mockRestore();
});

it("downloads the selected committed export and releases its temporary URL", async () => {
  const portable=JSON.parse(await (await projectFile("First")).text());
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([row()]))
    .mockResolvedValueOnce(json(row())).mockResolvedValueOnce(json(portable));
  const downloads:Array<{name:string;href:string}>=[];
  const click=vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(function(this:HTMLAnchorElement){
    downloads.push({name:this.download,href:this.href});
  });
  render(<StudioProjectLibrary onDirty={vi.fn()}/>);
  fireEvent.click(await screen.findByRole("button",{name:"First · revision 1"}));
  fireEvent.click(await screen.findByRole("button",{name:"Export project"}));
  await waitFor(()=>expect(downloads).toEqual([{name:`${row().project_id}-r1.json`,href:"blob:studio"}]));
  expect(vi.mocked(authenticatedFetch).mock.calls[2][0]).toContain("/export?revision=1");
  await waitFor(()=>expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:studio"),{timeout:2000});
  click.mockRestore();
});

it("retains the duplicate operation key after an uncertain import and does not delete when confirmation is declined", async () => {
  const portable=JSON.parse(await (await projectFile("First")).text());
  const copy={...row(),project_id:"studio-"+"c".repeat(32)};
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([row()])).mockResolvedValueOnce(json(row()))
    .mockResolvedValueOnce(json(portable)).mockRejectedValueOnce(new TypeError("Import response lost"))
    .mockResolvedValueOnce(json(portable)).mockResolvedValueOnce(json(copy));
  render(<StudioProjectLibrary onDirty={vi.fn()}/>);
  fireEvent.click(await screen.findByRole("button",{name:"First · revision 1"}));
  fireEvent.click(await screen.findByRole("button",{name:"Duplicate project"}));
  await screen.findByText("Project operation failed.");
  expect(screen.getByLabelText("Project title")).toHaveValue("First");
  fireEvent.click(screen.getByRole("button",{name:"Duplicate project"}));
  await waitFor(()=>expect(screen.getAllByRole("button",{name:"First · revision 1"})).toHaveLength(2));
  const calls=vi.mocked(authenticatedFetch).mock.calls;
  expect(JSON.parse(String(calls[3][1]?.body))).toEqual(JSON.parse(String(calls[5][1]?.body)));
  const confirm=vi.spyOn(window,"confirm").mockReturnValue(false);
  fireEvent.click(screen.getByRole("button",{name:"Delete project"}));
  expect(authenticatedFetch).toHaveBeenCalledTimes(6);
  expect(screen.getByLabelText("Project title")).toBeVisible();
  confirm.mockRestore();
});

it("refuses oversized import before reading or sending and permits a valid retry", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([])).mockResolvedValueOnce(json(row()));
  render(<StudioProjectLibrary onDirty={vi.fn()}/>);
  await waitFor(()=>expect(authenticatedFetch).toHaveBeenCalledTimes(1));
  upload(new NodeFile(["x".repeat(300001)],"oversized.json",{type:"application/json"}));
  await screen.findByText("Project file is too large.");
  expect(authenticatedFetch).toHaveBeenCalledTimes(1);
  upload(await projectFile("First"));
  await screen.findByLabelText("Project title");
  expect(screen.queryByText("Project file is too large.")).not.toBeInTheDocument();
});

it("shows failed catalogue loads and lets refresh recover without losing a saved selection", async () => {
  vi.mocked(authenticatedFetch).mockRejectedValueOnce(new TypeError("Catalogue unavailable"))
    .mockResolvedValueOnce(json([row()])).mockResolvedValueOnce(json(row()))
    .mockRejectedValueOnce(new TypeError("Refresh unavailable"));
  render(<StudioProjectLibrary onDirty={vi.fn()}/>);
  await screen.findByText("Could not load projects.");
  fireEvent.click(screen.getByRole("button",{name:"Refresh projects"}));
  fireEvent.click(await screen.findByRole("button",{name:"First · revision 1"}));
  await screen.findByLabelText("Project title");
  fireEvent.click(screen.getByRole("button",{name:"Refresh projects"}));
  await screen.findByText("Could not load projects.");
  expect(screen.getByLabelText("Project title")).toHaveValue("First");
  expect(screen.getByRole("button",{name:"First · revision 1"})).toBeVisible();
});

it("does not let an older successful catalogue response erase a newly saved project", async () => {
  let complete!: (value:Response)=>void;
  vi.mocked(authenticatedFetch).mockReturnValueOnce(new Promise(resolve=>{complete=resolve;}))
    .mockResolvedValueOnce(json(row()));
  render(<StudioProjectLibrary onDirty={vi.fn()}/>);
  fireEvent.click(screen.getByRole("button",{name:"New project"}));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Save project"})).toBeEnabled());
  fireEvent.click(screen.getByRole("button",{name:"Save project"}));
  await screen.findByRole("button",{name:"First · revision 1"});
  await act(async()=>{complete(json([]));});
  expect(screen.getByRole("button",{name:"First · revision 1"})).toBeVisible();
  expect(screen.getByLabelText("Project title")).toHaveValue("First");
});

it("aborts a duplicate during export on unmount and never imports its late response", async () => {
  let complete!: (response:Response)=>void;
  const portable=JSON.parse(await (await projectFile("First")).text());
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([row()])).mockResolvedValueOnce(json(row()))
    .mockReturnValueOnce(new Promise(resolve=>{complete=resolve;}));
  const mounted=render(<StudioProjectLibrary onDirty={vi.fn()}/>);
  fireEvent.click(await screen.findByRole("button",{name:"First · revision 1"}));
  fireEvent.click(await screen.findByRole("button",{name:"Duplicate project"}));
  await waitFor(()=>expect(authenticatedFetch).toHaveBeenCalledTimes(3));
  const signal=vi.mocked(authenticatedFetch).mock.calls[2][1]?.signal;
  mounted.unmount();
  expect(signal?.aborted).toBe(true);
  await act(async()=>{complete(json(portable));});
  expect(authenticatedFetch).toHaveBeenCalledTimes(3);
  expect(screen.queryByLabelText("Project title")).not.toBeInTheDocument();
});

it("refuses hash-correct imports with malformed parameter names before HTTP admission", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([]));
  render(<StudioProjectLibrary onDirty={vi.fn()}/>);
  await waitFor(()=>expect(authenticatedFetch).toHaveBeenCalledTimes(1));
  for(const key of ["", "x".repeat(129), "\ud800"]){
    const content_json=JSON.stringify({...content,settings:{...content.settings,parameters:{[key]:1}}});
    const sha256=Buffer.from(await webcrypto.subtle.digest("SHA-256",new TextEncoder().encode(content_json))).toString("hex");
    upload(new NodeFile([JSON.stringify({schema_version:"fluctara.studio-export.v1",content_json,sha256})],"invalid-key.json",{type:"application/json"}));
    await screen.findByText("Invalid project parameter.");
    expect(authenticatedFetch).toHaveBeenCalledTimes(1);
  }
});


it("retains a dirty draft when New project or import replacement is declined", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([]));
  const mounted = render(<StudioProjectLibrary onDirty={vi.fn()} />);
  await waitFor(() => expect(authenticatedFetch).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "New project" }));
  fireEvent.change(screen.getByLabelText("Project title"), { target: { value: "Keep my draft" } });
  fireEvent.click(screen.getByRole("button", { name: "New project" }));
  expect(screen.getByLabelText("Project title")).toHaveValue("Keep my draft");
  await settlePage();
  const file = await projectFile("Replacement");
  const read = vi.spyOn(file, "text");
  upload(file);
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(read).not.toHaveBeenCalled();
  expect(authenticatedFetch).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("Project title")).toHaveValue("Keep my draft");
  mounted.unmount();
  confirm.mockRestore();
});


it("ignores a pending page after autosave replaces the catalogue revision", async () => {
  const savedContent = { ...content, settings: { ...content.settings, parameters: Object.fromEntries(Object.entries(studioSchemas().generators.noise.properties).map(([key, value]) => [key, value.default])) } };
  const first = Array.from({ length: 50 }, (_, index) => ({ ...row(), project_id: "studio-" + index.toString(16).padStart(32, "0"), content: { ...savedContent, title: `Project ${index}` } }));
  const updated = { ...first[0], revision: 2, content: { ...savedContent, title: "Renamed while loading" } };
  let complete!: (response: Response) => void;
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json(first)).mockResolvedValueOnce(json(first[0]))
    .mockReturnValueOnce(new Promise(resolve => { complete = resolve; })).mockResolvedValueOnce(json(updated));
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Project 0 · revision 1" }));
  await screen.findByLabelText("Project title");
  await waitFor(() => expect(screen.getByRole("button", { name: "Save project" })).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Project title"), { target: { value: updated.content.title } });
  fireEvent.click(screen.getByRole("button", { name: "Load more projects" }));
  await screen.findByRole("button", { name: "Renamed while loading · revision 2" }, { timeout: 2500 });
  await act(async () => { complete(json([{ ...row(), content: { ...content, title: "Obsolete page" } }])); });
  expect(screen.queryByRole("button", { name: "Obsolete page · revision 1" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Project title")).toHaveValue(updated.content.title);
  expect(screen.getByRole("button", { name: "Renamed while loading · revision 2" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Load more projects" })).toBeEnabled();
});

/** A response whose body stream fails with a non-Error reason, as a reset connection can. */
const brokenBody = () => new Response(new ReadableStream({pull(controller){controller.error("connection reset");}}));

it("names a failed catalogue whose response body fails without an error object", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(brokenBody());
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load projects.");
});

it("names a failed project operation whose response body fails without an error object", async () => {
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json([row()])).mockResolvedValueOnce(brokenBody());
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "First · revision 1" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Project operation failed.");
  expect(screen.getByRole("button", { name: "First · revision 1" })).toBeEnabled();
});

it("keeps offering further pages while each loaded page is full", async () => {
  const page = (start: number) => Array.from({ length: 50 }, (_, index) => ({ ...row(), project_id: "studio-" + (start + index).toString(16).padStart(32, "0"), content: { ...content, title: `Project ${start + index}` } }));
  vi.mocked(authenticatedFetch).mockResolvedValueOnce(json(page(0))).mockResolvedValueOnce(json(page(50))).mockResolvedValueOnce(json([]));
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "Load more projects" }));
  await screen.findByRole("button", { name: "Project 99 · revision 1" });
  fireEvent.click(screen.getByRole("button", { name: "Load more projects" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Load more projects" })).not.toBeInTheDocument());
  const calls = vi.mocked(authenticatedFetch).mock.calls;
  expect(calls[2][0]).toContain("?before=studio-" + (99).toString(16).padStart(32, "0"));
  expect(screen.getAllByRole("listitem")).toHaveLength(100);
});

it("ignores same-tick duplicate project opens while an operation is already in flight", async () => {
  let finishRead!: (response: Response) => void;
  vi.mocked(authenticatedFetch)
    .mockResolvedValueOnce(json([row()]))
    .mockReturnValueOnce(new Promise(resolve => { finishRead = resolve; }));
  render(<StudioProjectLibrary onDirty={vi.fn()} />);
  const openBtn = await screen.findByRole("button", { name: "First · revision 1" });
  act(() => { openBtn.click(); openBtn.click(); });
  await waitFor(() => expect(finishRead).toBeTypeOf("function"));
  expect(authenticatedFetch).toHaveBeenCalledTimes(2);
  await act(async () => { finishRead(json(row())); });
  await screen.findByLabelText("Project title");
});
