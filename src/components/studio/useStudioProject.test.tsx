// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Workspace reference wire validation
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StudioProjectError, studioProjects, type StudioProjectContent, type StudioProjectRevision } from "@/lib/studio-projects";
import { useStudioProject } from "./useStudioProject";
vi.mock("@/lib/studio-projects", async(importOriginal)=>({ ...await importOriginal<typeof import("@/lib/studio-projects")>(), studioProjects:{save:vi.fn()} }));
const content:StudioProjectContent={schema_version:"fluctara.studio-project.v1",title:"Original",settings:{generator_schema:"audio-generators.v1",generator:"noise",parameters:{duration_s:1}},source_refs:[]};
const revision=(value=content,version=1):StudioProjectRevision=>({project_id:"studio-"+"a".repeat(32),revision:version,content:value,sha256:"b".repeat(64)});
beforeEach(()=>{vi.clearAllMocks();vi.useFakeTimers();});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});

it("debounces edits and adopts the actual server-normalized revision",async()=>{
  const {result}=renderHook(()=>useStudioProject(content));
  act(()=>result.current.change({...content,title:"First"}));
  await act(async()=>{await vi.advanceTimersByTimeAsync(500);});
  act(()=>result.current.change({...content,title:"Second"}));
  expect(studioProjects.save).not.toHaveBeenCalled();
  const normalized={...content,title:"Second",settings:{...content.settings,parameters:{duration_s:1,sample_rate:44100}}};
  vi.mocked(studioProjects.save).mockResolvedValue(revision(normalized));
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(studioProjects.save).toHaveBeenCalledTimes(1);
  expect(result.current.phase).toBe("saved");expect(result.current.draft).toEqual(normalized);
  await act(async()=>{await result.current.save();});
  expect(studioProjects.save).toHaveBeenCalledTimes(1);
});

it("keeps edits made during a save and saves them against the newly committed head",async()=>{
  let resolve!:(value:StudioProjectRevision)=>void;
  vi.mocked(studioProjects.save).mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  const {result}=renderHook(()=>useStudioProject(content));
  let pending!:Promise<StudioProjectRevision|null>;
  act(()=>{pending=result.current.save();});
  await act(async()=>{expect(await result.current.save()).toBeNull();});
  act(()=>result.current.change({...content,title:"While saving"}));
  await act(async()=>{resolve(revision());await pending;});
  expect(result.current.draft.title).toBe("While saving");expect(result.current.phase).toBe("dirty");
  vi.mocked(studioProjects.save).mockResolvedValueOnce(revision({...content,title:"While saving"},2));
  await act(async()=>{await vi.advanceTimersByTimeAsync(900);});
  expect(vi.mocked(studioProjects.save).mock.calls[1][2]?.revision).toBe(1);
  expect(result.current.committed?.revision).toBe(2);
});

it("retries an uncertain operation with its original key and payload before newer edits",async()=>{
  vi.mocked(studioProjects.save).mockRejectedValueOnce(new Error("Network lost"));
  const {result}=renderHook(()=>useStudioProject(content));
  await act(async()=>{await result.current.save();});
  const original=vi.mocked(studioProjects.save).mock.calls[0];
  act(()=>result.current.change({...content,title:"New draft"}));
  await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});
  expect(studioProjects.save).toHaveBeenCalledTimes(1);
  vi.mocked(studioProjects.save).mockResolvedValueOnce(revision());
  await act(async()=>{await result.current.save();});
  expect(vi.mocked(studioProjects.save).mock.calls[1].slice(0,3)).toEqual(original.slice(0,3));
  expect(result.current.draft.title).toBe("New draft");expect(result.current.phase).toBe("dirty");
});

it("stops automatic writes after conflict and retains the draft for explicit recovery",async()=>{
  vi.mocked(studioProjects.save).mockRejectedValueOnce(new StudioProjectError(409));
  const {result}=renderHook(()=>useStudioProject(content,revision()));
  act(()=>result.current.change({...content,title:"Conflicting"}));
  await act(async()=>{await result.current.save();await vi.advanceTimersByTimeAsync(2000);});
  expect(result.current.phase).toBe("conflict");
  expect(result.current.error).toContain("elsewhere");
  await act(async()=>{expect(await result.current.save()).toBeNull();});
  expect(studioProjects.save).toHaveBeenCalledTimes(1);
});

it("supports bounded undo and cancels pending effects on account workspace unmount",async()=>{
  let resolve!:(value:StudioProjectRevision)=>void;
  vi.mocked(studioProjects.save).mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  const {result,unmount}=renderHook(()=>useStudioProject(content));
  act(()=>result.current.undo());
  act(()=>result.current.change(content));expect(result.current.canUndo).toBe(false);
  act(()=>result.current.change({...content,title:"Changed"}));
  expect(result.current.canUndo).toBe(true);
  act(()=>result.current.undo());expect(result.current.draft).toEqual(content);
  let pending!:Promise<StudioProjectRevision|null>;
  act(()=>{pending=result.current.save();});
  const signal=vi.mocked(studioProjects.save).mock.calls[0][3];
  unmount();expect(signal.aborted).toBe(true);
  resolve(revision());expect(await pending).toBeNull();
  await vi.advanceTimersByTimeAsync(2000);expect(studioProjects.save).toHaveBeenCalledTimes(1);
});


it("allows correction after definitive validation refusal without replaying rejected content",async()=>{
  vi.mocked(studioProjects.save).mockRejectedValueOnce(new StudioProjectError(422));
  const {result}=renderHook(()=>useStudioProject(content));
  await act(async()=>{await result.current.save();});
  act(()=>result.current.change({...content,title:"Corrected"}));
  vi.mocked(studioProjects.save).mockResolvedValueOnce(revision({...content,title:"Corrected"}));
  await act(async()=>{await result.current.save();});
  expect(vi.mocked(studioProjects.save).mock.calls[1][0].title).toBe("Corrected");
});


it("keeps offline drafts without background retry and ignores late failures after unmount",async()=>{
  vi.spyOn(navigator,"onLine","get").mockReturnValue(false);
  vi.mocked(studioProjects.save).mockRejectedValueOnce("offline");
  const {result,unmount}=renderHook(()=>useStudioProject(content));
  await act(async()=>{await result.current.save();});
  expect(result.current.phase).toBe("offline");
  expect(result.current.error).toBe("Could not save the project.");
  let reject!:(error:Error)=>void;
  vi.mocked(studioProjects.save).mockImplementationOnce(()=>new Promise((_r,j)=>{reject=j;}));
  let pending!:Promise<StudioProjectRevision|null>;
  act(()=>{pending=result.current.save();});
  unmount();reject(new Error("late failure"));expect(await pending).toBeNull();
  expect(await result.current.save()).toBeNull();
});


it("keeps an undo made during an in-flight save instead of restoring the submitted edit",async()=>{
  let resolve!:(value:StudioProjectRevision)=>void;
  vi.mocked(studioProjects.save).mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  const {result}=renderHook(()=>useStudioProject(content,revision()));
  const edited={...content,title:"Submitted edit"};
  act(()=>result.current.change(edited));
  let pending!:Promise<StudioProjectRevision|null>;
  act(()=>{pending=result.current.save();});
  act(()=>result.current.undo());
  expect(result.current.draft.title).toBe("Original");
  await act(async()=>{resolve(revision(edited,2));await pending;});
  expect(result.current.draft.title).toBe("Original");
  expect(result.current.phase).toBe("dirty");
});

it("retries the original valid intent before validating a newer invalid draft", async () => {
  const validate=(value:StudioProjectContent)=>value.title==="Invalid"?"Correct the draft":null;
  const {result}=renderHook(()=>useStudioProject(content,null,validate));
  vi.mocked(studioProjects.save).mockRejectedValueOnce(new TypeError("Network lost"));
  await act(async()=>{await result.current.save();});
  act(()=>result.current.change({...content,title:"Invalid"}));
  vi.mocked(studioProjects.save).mockResolvedValueOnce(revision());
  await act(async()=>{await result.current.save();});
  expect(studioProjects.save).toHaveBeenCalledTimes(2);
  expect(vi.mocked(studioProjects.save).mock.calls[1][0]).toEqual(content);
  expect(vi.mocked(studioProjects.save).mock.calls[1][1]).toBe(vi.mocked(studioProjects.save).mock.calls[0][1]);
  expect(result.current.draft.title).toBe("Invalid");
  await act(async()=>{await result.current.save();});
  expect(studioProjects.save).toHaveBeenCalledTimes(2);
  expect(result.current.error).toBe("Correct the draft");
});
