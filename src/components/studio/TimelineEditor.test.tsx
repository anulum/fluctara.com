// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Studio timeline editor interaction qualification
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fixture from "../../../tests/fixtures/studio-timeline.json";
import { parseStudioTimeline } from "@/lib/studio-timeline";
import { studioProjects, StudioProjectError, type StudioDocument, type StudioProjectRevision } from "@/lib/studio-projects";
import { TimelineEditor } from "./TimelineEditor";

vi.mock("@/lib/studio-projects", async original => ({ ...await original<typeof import("@/lib/studio-projects")>(), studioProjects: { save: vi.fn() } }));
const initial = { project_id: "studio-" + "a".repeat(32), revision: 2, sha256: "b".repeat(64), content: parseStudioTimeline(fixture) };
/** Independent library actions are real callbacks; only the save transport is controlled. */
function callbacks() { return { onSaved: vi.fn(), onPhase: vi.fn(), onExport: vi.fn(), onDuplicate: vi.fn(), onDelete: vi.fn(), onReload: vi.fn(), busy: false }; }
beforeEach(() => { vi.useFakeTimers(); vi.mocked(studioProjects.save).mockImplementation(async content => ({ ...initial, revision: 3, content } as StudioProjectRevision<StudioDocument>)); });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

it("creates a reachable independent timeline and retains exact undo before its first save", async () => {
  const props = callbacks(); render(<TimelineEditor initial={null} {...props}/>);
  expect(screen.getByText("Unavailable — ambient qualification is still pending.")).toBeVisible();
  expect(screen.getByText("Unavailable — visual timeline integration is still pending.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Play saved timeline" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Timeline title"), { target: { value: "My composition" } });
  fireEvent.click(screen.getByRole("button", { name: "Undo timeline edit" }));
  expect(screen.getByLabelText("Timeline title")).toHaveValue("Untitled timeline");
  fireEvent.change(screen.getByLabelText("Timeline title"), { target: { value: "My composition" } });
  fireEvent.click(screen.getByRole("button", { name: "Save timeline" }));
  await act(async () => {});
  expect(screen.getByText("Saved · revision 3")).toBeVisible();
  expect(props.onSaved).toHaveBeenCalled();
});

it("edits frame lanes with keyboard controls, mute/solo and exact ramp trimming", async () => {
  render(<TimelineEditor initial={initial} {...callbacks()}/>);
  fireEvent.change(screen.getByLabelText("Duration (frames)"), { target: { value: "11025" } });
  expect(screen.getByLabelText("Point 2 frame")).toHaveValue(11025);
  expect(screen.getByLabelText("Point 2 gain")).toHaveValue(0.625);
  fireEvent.click(screen.getByRole("button", { name: "Undo timeline edit" }));
  expect(screen.getByLabelText("Duration (frames)")).toHaveValue(44100);
  fireEvent.change(screen.getByLabelText("Duration (frames)"), { target: { value: "22050" } });
  expect(screen.getByLabelText("Point 2 frame")).toHaveValue(22050);
  expect(screen.getByLabelText("Point 2 gain")).toHaveValue(0.25);
  expect(screen.queryByLabelText("Point 3 frame")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save timeline" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Undo timeline edit" }));
  fireEvent.click(screen.getByLabelText("Mute scene")); fireEvent.click(screen.getByLabelText("Solo scene"));
  expect(screen.getByRole("button", { name: /Binaural · binaural/ })).toHaveTextContent("muted · solo");
  fireEvent.click(screen.getByRole("button", { name: "Duplicate scene" }));
  expect(screen.getByLabelText("Scene title")).toHaveValue("Copy of Binaural");
  fireEvent.click(screen.getByRole("button", { name: "Move scene earlier" }));
  expect(screen.getByRole("button", { name: "Move scene earlier" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Move scene later" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove scene" }));
  expect(screen.getByLabelText("Scene title")).toHaveValue("Binaural");
  fireEvent.click(screen.getByRole("button", { name: "Add scene" }));
  expect(screen.getByLabelText("Scene title")).toHaveValue("New scene");
  fireEvent.click(screen.getByRole("button", { name: /Isochronic · isochronic/ }));
  expect(screen.getByLabelText("Inspect frame")).toHaveValue(44100);
  await act(async () => { await vi.advanceTimersByTimeAsync(900); });
  expect(studioProjects.save).toHaveBeenCalled();
});

it("edits every supported carrier and automation parameter without starting sound", async () => {
  render(<TimelineEditor initial={initial} {...callbacks()}/>);
  fireEvent.change(screen.getByLabelText("Timeline sample rate"), { target: { value: "48000" } });
  fireEvent.change(screen.getByLabelText("Master volume"), { target: { value: "0.5" } });
  fireEvent.click(screen.getByLabelText("Loop timeline"));
  fireEvent.change(screen.getByLabelText("Scene title"), { target: { value: "Custom carrier" } });
  fireEvent.change(screen.getByLabelText("carrier hz"), { target: { value: "330" } });
  fireEvent.change(screen.getByLabelText("Transition (frames)"), { target: { value: "2400" } });
  fireEvent.change(screen.getByLabelText("Boundary curve"), { target: { value: "hold" } });
  fireEvent.change(screen.getByLabelText("Point 2 frame"), { target: { value: "10000" } });
  fireEvent.change(screen.getByLabelText("Point 2 gain"), { target: { value: "0.2" } });
  fireEvent.change(screen.getByLabelText("Point 2 rule"), { target: { value: "step" } });
  fireEvent.click(screen.getByRole("button", { name: "Remove volume point 3" }));
  fireEvent.click(screen.getByRole("button", { name: "Add volume point" }));
  expect(screen.getByLabelText("Point 3 frame")).toHaveValue(44100);
  expect(screen.getByRole("button", { name: "Add volume point" })).toBeDisabled();
  for (const kind of ["isochronic", "solfeggio", "noise"]) {
    fireEvent.change(screen.getByLabelText("Scene type"), { target: { value: kind } });
  }
  fireEvent.change(screen.getByLabelText("Noise color"), { target: { value: "brown" } });
  expect(screen.getByText(/noise has no oscillator phase/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Stop timeline" })).toBeDisabled();
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
});

it("refuses an invalid carrier with authored text while retaining the editable draft", async () => {
  render(<TimelineEditor initial={initial} {...callbacks()}/>);
  fireEvent.change(screen.getByLabelText("carrier hz"), { target: { value: "-1" } });
  expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("The timeline could not be validated. Check its scene parameters.");
  expect(screen.getByRole("button", { name: "Save timeline" })).toBeDisabled();
  expect(screen.getByLabelText("carrier hz")).toHaveValue(-1);
  expect(studioProjects.save).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
});

it("pins annotations globally and rejects unreachable edits while keeping the saved revision", async () => {
  render(<TimelineEditor initial={initial} {...callbacks()}/>);
  fireEvent.change(screen.getByLabelText("Inspect frame"), { target: { value: "22050" } });
  fireEvent.change(screen.getByLabelText("Annotation text"), { target: { value: "Break" } });
  fireEvent.change(screen.getByLabelText("Annotation frame"), { target: { value: "22050" } });
  fireEvent.click(screen.getByRole("button", { name: "Add annotation at inspected frame" }));
  expect(screen.getAllByLabelText("Annotation frame").map(element => (element as HTMLInputElement).value)).toEqual(["22050", "22050"]);
  fireEvent.change(screen.getAllByLabelText("Annotation text")[1], { target: { value: "Independent annotation" } });
  fireEvent.change(screen.getAllByLabelText("Annotation frame")[1], { target: { value: "30000" } });
  expect(screen.getAllByLabelText("Annotation frame").map(element => (element as HTMLInputElement).value)).toEqual(["22050", "30000"]);
  fireEvent.click(screen.getAllByRole("button", { name: "Remove annotation" })[1]);
  fireEvent.change(screen.getByLabelText("Annotation frame"), { target: { value: "10000000" } });
  expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("Annotation exceeds");
  expect(screen.getByRole("button", { name: "Save timeline" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Play saved timeline r2" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Undo timeline edit" }));
  fireEvent.change(screen.getByLabelText("Inspect frame"), { target: { value: "1.5" } });
  expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("whole frame");
  for (const value of ["-1", "88200"]) {
    fireEvent.change(screen.getByLabelText("Inspect frame"), { target: { value } });
    expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("whole frame inside the timeline");
    expect(screen.getByRole("button", { name: "Add annotation at inspected frame" })).toBeDisabled();
    expect(screen.queryByText(/Scene Binaural · local frame/)).not.toBeInTheDocument();
  }
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
});

it("rejects negative trim without losing the editor, and reports conflicts with retained drafts", async () => {
  const props = callbacks(); render(<TimelineEditor initial={initial} {...props}/>);
  fireEvent.change(screen.getByLabelText("Duration (frames)"), { target: { value: "-1" } });
  expect(screen.getByLabelText("Point 1 gain")).toHaveValue(1);
  expect(screen.getByRole("button", { name: "Save timeline" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Undo timeline edit" }));
  vi.mocked(studioProjects.save).mockRejectedValueOnce(new StudioProjectError(409));
  fireEvent.change(screen.getByLabelText("Timeline title"), { target: { value: "Retained draft" } });
  await act(async () => { await vi.advanceTimersByTimeAsync(900); });
  expect(screen.getByText("Conflict — reload or keep your draft")).toBeVisible();
  expect(screen.getByRole("alert", { name: "" })).toHaveTextContent("changed elsewhere");
  fireEvent.click(screen.getByRole("button", { name: "Reload saved project" }));
  expect(props.onReload).toHaveBeenCalledWith(initial);
});

it("binds library actions to the exact saved revision and locks draft controls during operations", async () => {
  const props = callbacks(); const view = render(<TimelineEditor initial={initial} {...props}/>);
  for (const [label, callback] of [["Export project", props.onExport], ["Duplicate project", props.onDuplicate], ["Delete project", props.onDelete]] as const) {
    fireEvent.click(screen.getByRole("button", { name: label })); expect(callback).toHaveBeenCalledWith(initial);
  }
  view.rerender(<TimelineEditor initial={initial} {...props} busy/>);
  for (const control of within(screen.getByRole("group", { name: "Selected scene" })).getAllByRole("spinbutton")) expect(control).toBeDisabled();
  expect(screen.getByRole("button", { name: "Undo timeline edit" })).toBeDisabled();
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
});

it("enforces the actual maximum scene, automation and annotation budgets in the editor", async () => {
  const content = parseStudioTimeline({ ...fixture,
    scenes: Array.from({ length: 64 }, (_, index) => ({ ...fixture.scenes[0], id: `scene-${index}`, volume: index === 0 ? Array.from({ length: 128 }, (_, frame) => ({ frame, value: 1, rule: "step" })) : fixture.scenes[0].volume })),
    markers: Array.from({ length: 128 }, (_, index) => ({ id: `note-${index}`, frame: 0, label: "Boundary" })),
  });
  render(<TimelineEditor initial={{ ...initial, content }} {...callbacks()}/>);
  for (const name of ["Add scene", "Duplicate scene", "Add volume point", "Add annotation at inspected frame"]) expect(screen.getByRole("button", { name })).toBeDisabled();
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
});
