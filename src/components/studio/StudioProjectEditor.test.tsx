// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — StudioProjectEditor
import { act, fireEvent, render, screen } from "@testing-library/react";
import { settlePage } from "../../../tests/settle-page";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { studioSchemas, studioTransport } from "./test-fixtures";
import { StudioProjectEditor } from "./StudioProjectEditor";
import { StudioProjectError, studioProjects, parseStudioProjectContent, type StudioProjectRevision } from "@/lib/studio-projects";
vi.mock("@/lib/studio-projects",async(original)=>({...await original<typeof import("@/lib/studio-projects")>(),studioProjects:{save:vi.fn()}}));
beforeEach(()=>{studioTransport();});
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();vi.clearAllMocks();});

/** Apply one controlled schema fault only to its owned route, independent of child effects. */
function generatorResponseOnce(response: () => Promise<Response>) {
  const transport = vi.mocked(fetch), original = transport.getMockImplementation()!;
  let used = false;
  transport.mockImplementation((input, init) => {
    if (!used && String(input).endsWith("/generators")) { used = true; return response(); }
    return original(input, init);
  });
}
const initial:StudioProjectRevision={project_id:"studio-"+"a".repeat(32),revision:3,sha256:"b".repeat(64),content:{schema_version:"fluctara.studio-project.v1",title:"Imported project",settings:{generator_schema:"audio-generators.v1",generator:"noise",parameters:{color:"pink",amplitude:0.3,duration_s:2,sample_rate:88200,bit_depth:24,seed:73}},source_refs:[]}};
const callbacks=()=>({onSaved:vi.fn(),onPhase:vi.fn(),onExport:vi.fn(),onDuplicate:vi.fn(),onDelete:vi.fn(),onReload:vi.fn(),busy:false});
it("preserves imported custom quality and binds export to the saved revision",async()=>{
  vi.useFakeTimers();const props=callbacks();
  render(<StudioProjectEditor initial={initial} {...props}/>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  expect(screen.getByLabelText("Sample rate (Hz)")).toHaveValue(88200);
  fireEvent.click(screen.getByRole("button",{name:"Export project"}));
  expect(props.onExport).toHaveBeenCalledWith(initial);
  const renamed={...initial,revision:4,content:{...initial.content,title:"Renamed"}};
  vi.mocked(studioProjects.save).mockResolvedValue(renamed);
  fireEvent.change(screen.getByLabelText("Project title"),{target:{value:"Renamed"}});
  expect(screen.getByRole("button",{name:"Generate saved revision"})).toBeDisabled();
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(parseStudioProjectContent(vi.mocked(studioProjects.save).mock.calls[0][0]).settings.parameters.sample_rate).toBe(88200);
  expect(parseStudioProjectContent(vi.mocked(studioProjects.save).mock.calls[0][0]).settings.parameters.seed).toBe(73);
  expect(screen.getByRole("status")).toHaveTextContent("Saved · revision 4");
  fireEvent.click(screen.getByRole("button",{name:"Export project"}));
  expect(props.onExport).toHaveBeenLastCalledWith(renamed);
});
it("allows undo of generator changes and keeps empty numeric values distinct from zero",async ()=>{
  vi.useFakeTimers();render(<StudioProjectEditor initial={initial} {...callbacks()}/>);
  fireEvent.change(screen.getByLabelText("Generator"),{target:{value:"binaural"}});
  expect(screen.getByLabelText("Generator")).toHaveValue("binaural");
  fireEvent.click(screen.getByRole("button",{name:"Undo edit"}));
  expect(screen.getByLabelText("Generator")).toHaveValue("noise");
  fireEvent.change(screen.getByLabelText("Duration (s)"),{target:{value:""}});
  expect(screen.getByLabelText("Duration (s)")).toHaveValue(null);
  expect(screen.getByRole("button",{name:"Export project"})).toBeDisabled();
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
});

it("retains imported chaos coordinates while renaming and exporting the next saved revision", async () => {
  vi.useFakeTimers(); const props = callbacks();
  const imported = { ...initial, content: { ...initial.content, settings: { ...initial.content.settings, generator: "chaos", parameters: { duration_s: 0.1, sample_rate: 44100, bit_depth: 16, attractor_type: "lorenz", dt: 0.01, initial_state: [0.1, -2, 3.25] as const } } } };
  const saved = { ...imported, revision: 4, content: { ...imported.content, title: "Renamed chaos" } };
  vi.mocked(studioProjects.save).mockResolvedValue(saved);
  render(<StudioProjectEditor initial={imported} {...props} />);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  expect(screen.getByLabelText("Initial state (x, y, z)")).toHaveValue("0.1, -2, 3.25");
  fireEvent.change(screen.getByLabelText("Project title"), { target: { value: "Renamed chaos" } });
  await act(async () => { await vi.advanceTimersByTimeAsync(900); });
  expect(parseStudioProjectContent(vi.mocked(studioProjects.save).mock.calls[0][0]).settings.parameters.initial_state).toEqual([0.1, -2, 3.25]);
  fireEvent.click(screen.getByRole("button", { name: "Export project" }));
  expect(props.onExport).toHaveBeenLastCalledWith(saved);
});

it("edits chaos coordinates, refuses incomplete input locally and restores native defaults explicitly", async () => {
  vi.useFakeTimers();const props=callbacks();
  const imported={...initial,content:{...initial.content,settings:{...initial.content.settings,generator:"chaos",parameters:{duration_s:0.1,sample_rate:44100,bit_depth:16,dt:0.01,attractor_type:"lorenz",initial_state:[0.1,-2,3.25] as const}}}};
  render(<StudioProjectEditor initial={imported} {...props}/>);
  const input=screen.getByLabelText("Initial state (x, y, z)");
  fireEvent.change(input,{target:{value:"1, , 3"}});
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(studioProjects.save).not.toHaveBeenCalled();
  expect(input).toHaveAttribute("aria-invalid","true");
  expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("three finite coordinates");
  expect(screen.getByRole("button",{name:"Export project"})).toBeDisabled();
  vi.mocked(studioProjects.save).mockImplementation(async(content)=>({...imported,revision:4,content}));
  fireEvent.change(input,{target:{value:"1, -2, 4.5"}});
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(parseStudioProjectContent(vi.mocked(studioProjects.save).mock.calls[0][0]).settings.parameters.initial_state).toEqual([1,-2,4.5]);
  fireEvent.change(input,{target:{value:""}});
  fireEvent.click(screen.getByRole("button",{name:"Undo edit"}));
  expect(input).toHaveValue("1, -2, 4.5");
  fireEvent.change(input,{target:{value:""}});
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(parseStudioProjectContent(vi.mocked(studioProjects.save).mock.calls.at(-1)?.[0]).settings.parameters).not.toHaveProperty("initial_state");
});

it("uses loaded bounds for saved drafts and refuses fractional integers and unsupported depth before HTTP writes", async () => {
  vi.useFakeTimers();
  render(<StudioProjectEditor initial={initial} {...callbacks()}/>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  expect(screen.getByLabelText("Sample rate (Hz)")).toHaveAttribute("min","8000");
  expect(screen.getByLabelText("Seed")).toHaveAttribute("step","1");
  for(const [label,value,message] of [["Amplitude","1.1","Amplitude"],["Sample rate (Hz)","44100.5","sample rate"],["Bit depth","20","bit depth"]]){
    fireEvent.change(screen.getByLabelText(label),{target:{value}});
    await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
    expect(screen.getByRole("alert", { name: "" })).toHaveTextContent(message);
    expect(studioProjects.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Undo edit"}));
  }
  vi.mocked(studioProjects.save).mockImplementation(async(content)=>({...initial,revision:4,content}));
  fireEvent.change(screen.getByLabelText("Seed"),{target:{value:"74"}});
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(studioProjects.save).toHaveBeenCalledTimes(1);
  expect(parseStudioProjectContent(vi.mocked(studioProjects.save).mock.calls[0][0]).settings.parameters.seed).toBe(74);
});

it("retains edits while schema load fails and retries settings before allowing save", async () => {
  vi.useFakeTimers();
  generatorResponseOnce(async () => new Response("",{status:503}));
  render(<StudioProjectEditor initial={initial} {...callbacks()}/>);
  fireEvent.change(screen.getByLabelText("Project title"),{target:{value:"Keep this draft"}});
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  expect(screen.getByRole("button",{name:"Save project"})).toBeDisabled();
  expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("The generator settings could not be loaded. The server cannot answer at the moment.");
  expect(studioProjects.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Retry settings"}));
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  expect(screen.getByLabelText("Project title")).toHaveValue("Keep this draft");
  vi.mocked(studioProjects.save).mockImplementation(async(content)=>({...initial,revision:4,content}));
  fireEvent.click(screen.getByRole("button",{name:"Save project"}));
  await act(async()=>{});
  expect(vi.mocked(studioProjects.save).mock.calls[0][0].title).toBe("Keep this draft");
});

it("aborts settings loading on unmount and keeps a late failure out of the next project", async () => {
  let fail!: (reason:Error)=>void;
  generatorResponseOnce(() => new Promise((_resolve,reject)=>{fail=reject;}));
  const mounted=render(<StudioProjectEditor initial={initial} {...callbacks()}/>);
  const signal=vi.mocked(fetch).mock.calls.find(([input]) => String(input).endsWith("/generators"))?.[1]?.signal;
  mounted.unmount();
  expect(signal?.aborted).toBe(true);
  render(<StudioProjectEditor initial={{...initial,content:{...initial.content,title:"Next project"}}} {...callbacks()}/>);
  await act(async()=>{fail(new Error("Old settings failed"));});
  expect(screen.queryByText("Old settings failed")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Project title")).toHaveValue("Next project");
});

it("keeps an edit made before settings arrive and saves it only after validation is available", async () => {
  vi.useFakeTimers();
  let complete!: (response:Response)=>void;
  generatorResponseOnce(() => new Promise(resolve=>{complete=resolve;}));
  render(<StudioProjectEditor initial={initial} {...callbacks()}/>);
  fireEvent.change(screen.getByLabelText("Project title"),{target:{value:"Edited while loading"}});
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(studioProjects.save).not.toHaveBeenCalled();
  expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("Load generator settings before saving");
  expect(screen.getByRole("button",{name:"Retry save"})).toBeDisabled();
  await act(async()=>{complete(new Response(JSON.stringify(studioSchemas())));});
  expect(screen.getByLabelText("Project title")).toHaveValue("Edited while loading");
  vi.mocked(studioProjects.save).mockImplementation(async content=>({...initial,revision:4,content}));
  fireEvent.click(screen.getByRole("button",{name:"Retry save"}));
  await act(async()=>{});
  expect(vi.mocked(studioProjects.save).mock.calls[0][0].title).toBe("Edited while loading");
});

it("locks all draft inputs and Undo during replacement and restores the retained draft afterward", async () => {
  vi.useFakeTimers();
  const props = callbacks();
  const view = render(<StudioProjectEditor initial={initial} {...props} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  fireEvent.change(screen.getByLabelText("Project title"), { target: { value: "Retained draft" } });
  expect(screen.getByRole("button", { name: "Undo edit" })).toBeEnabled();
  view.rerender(<StudioProjectEditor initial={initial} {...props} busy />);
  for (const control of view.container.querySelectorAll("input, select")) expect(control).toBeDisabled();
  expect(screen.getByRole("button", { name: "Undo edit" })).toBeDisabled();
  view.rerender(<StudioProjectEditor initial={initial} {...props} />);
  expect(screen.getByLabelText("Project title")).toBeEnabled();
  expect(screen.getByLabelText("Project title")).toHaveValue("Retained draft");
  fireEvent.click(screen.getByRole("button", { name: "Undo edit" }));
  expect(screen.getByLabelText("Project title")).toHaveValue(initial.content.title);
});

/** A response whose body stream fails with a non-Error reason, as a reset connection can. */
const brokenBody=()=>new Response(new ReadableStream({pull(controller){controller.error("connection reset");}}));

it("names unavailable generator settings when their response body fails without an error object",async()=>{
  generatorResponseOnce(async()=>brokenBody());
  render(<StudioProjectEditor initial={initial} {...callbacks()}/>);
  expect(await screen.findByRole("alert", { name: "" })).toHaveTextContent("Generator settings are unavailable.");
  expect(screen.getByRole("button",{name:"Retry settings"})).toBeVisible();
});

it("shows saving, then an offline retry that keeps the draft, and reloads the committed revision",async()=>{
  vi.useFakeTimers();const props=callbacks();
  let fail!:(reason:unknown)=>void;
  vi.mocked(studioProjects.save).mockImplementationOnce(()=>new Promise((_resolve,reject)=>{fail=reject;}));
  const online=vi.spyOn(navigator,"onLine","get").mockReturnValue(false);
  render(<StudioProjectEditor initial={initial} {...props}/>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  fireEvent.change(screen.getByLabelText("Project title"),{target:{value:"Offline edit"}});
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(screen.getByRole("status")).toHaveTextContent("Saving…");
  await act(async()=>{fail(new TypeError("Failed to fetch"));});
  expect(screen.getByRole("status")).toHaveTextContent("Offline — draft retained in this page");
  expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("Could not save the project.");
  expect(screen.getByRole("alert", { name: "" })).not.toHaveTextContent("Failed to fetch");
  expect(screen.getByRole("button",{name:"Retry save"})).toBeEnabled();
  expect(screen.getByLabelText("Project title")).toHaveValue("Offline edit");
  fireEvent.click(screen.getByRole("button",{name:"Reload saved project"}));
  expect(props.onReload).toHaveBeenCalledWith(initial);
  online.mockRestore();
});

it("shows the normalised coordinates once the field loses focus",async()=>{
  const chaos={...initial,content:{...initial.content,settings:{...initial.content.settings,generator:"chaos",parameters:{duration_s:0.1,sample_rate:44100,bit_depth:16,dt:0.01,attractor_type:"lorenz",initial_state:[0.1,-2,3.25] as const}}}};
  render(<StudioProjectEditor initial={chaos} {...callbacks()}/>);
  const input=screen.getByLabelText("Initial state (x, y, z)");
  fireEvent.change(input,{target:{value:"1,2,3"}});
  expect(input).toHaveValue("1,2,3");
  fireEvent.blur(input);
  expect(input).toHaveValue("1, 2, 3");
  await settlePage();
});

it("reports a conflicting save and keeps the draft until the user reloads or keeps it",async()=>{
  vi.useFakeTimers();
  vi.mocked(studioProjects.save).mockRejectedValueOnce(new StudioProjectError(409));
  render(<StudioProjectEditor initial={initial} {...callbacks()}/>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  fireEvent.change(screen.getByLabelText("Project title"),{target:{value:"Edited elsewhere"}});
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(screen.getByRole("status")).toHaveTextContent("Conflict — reload or keep your draft");
  expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("This project changed elsewhere. Reload it before saving.");
  expect(screen.getByRole("button",{name:"Save project"})).toBeDisabled();
  expect(screen.getByLabelText("Project title")).toHaveValue("Edited elsewhere");
});

it("refuses saving when a loaded revision references an unsupported generator",async()=>{
  vi.useFakeTimers();
  const unsupported:StudioProjectRevision={...initial,content:{...initial.content,settings:{...initial.content.settings,generator:"unsupported-generator"}}};
  render(<StudioProjectEditor initial={unsupported} {...callbacks()}/>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  fireEvent.change(screen.getByLabelText("Project title"),{target:{value:"Edited unsupported"}});
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(screen.getByRole("alert",{name:""})).toHaveTextContent("Unsupported generator.");
  expect(studioProjects.save).not.toHaveBeenCalled();
});
