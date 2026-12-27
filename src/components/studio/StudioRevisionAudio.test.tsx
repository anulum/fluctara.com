// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Saved revision audio lifecycle tests
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StudioRevisionAudio } from "./StudioRevisionAudio";
import { studioAudio, studioSchemas, studioTransport } from "./test-fixtures";
import type { StudioProjectRevision } from "@/lib/studio-projects";
const revision: StudioProjectRevision = { project_id: "studio-" + "a".repeat(32), revision: 7, sha256: "b".repeat(64), content: { schema_version: "fluctara.studio-project.v1", title: "Saved binaural", settings: { generator_schema: "audio-generators.v1", generator: "binaural", parameters: { duration_s: 0.1, carrier_hz: 400, beat_hz: 10, amplitude: 0.8, phase_offset: 0, sample_rate: 44100, bit_depth: 16 } }, source_refs: [] } };
let transport: ReturnType<typeof studioTransport>;
beforeEach(() => { transport = studioTransport(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const start = () => fireEvent.click(screen.getByRole("button", { name: "Generate saved revision" }));

/** Server operation used by the queued-render transport below. */
const queuedId = "d".repeat(32);

/**
 * Answer the render POST with 202 Accepted, hold the first status poll open and
 * complete the operation with the native WAV fixture once the poll is released.
 * Response bodies follow the backend queue routes exactly.
 */
function queuedTransport(transport: ReturnType<typeof studioTransport>, gateAccepted = false) {
  const control: { releasePoll: () => void; releaseAccepted: () => void; posts: RequestInit[] } = {
    releasePoll: () => undefined, releaseAccepted: () => undefined, posts: [],
  };
  const poll = new Promise<void>(resolve => { control.releasePoll = resolve; });
  const accepted = new Promise<void>(resolve => { control.releaseAccepted = resolve; });
  transport.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/generators")) return new Response(JSON.stringify(studioSchemas()));
    if (init?.method === "POST") {
      control.posts.push(init);
      const response = Response.json({ operation_id: queuedId, status: "reserved", state: "queued", queued_ahead: 1 }, { status: 202 });
      if (gateAccepted) {
        const parsed = await response.clone().json();
        vi.spyOn(response, "json").mockImplementation(async () => { await accepted; return parsed; });
      }
      return response;
    }
    if (url.includes(`/operations/${queuedId}?wait=25`)) {
      await poll;
      return Response.json({ operation_id: queuedId, state: "completed", queued_ahead: null, failure: null });
    }
    if (url.endsWith(`/operations/${queuedId}/result`)) {
      return new Response(await studioAudio().arrayBuffer(), { headers: { "Content-Type": "audio/wav" } });
    }
    throw new Error(`Unexpected request ${url}`);
  });
  return control;
}

it("shows the queue position of an accepted saved revision and binds it to the account", async () => {
  const control = queuedTransport(transport);
  render(<StudioRevisionAudio owner="account-one" revision={revision} disabled={false} />);
  start();
  expect(await screen.findByText("Queued · 1 render ahead…")).toHaveAttribute("role", "status");
  expect(new Headers(control.posts[0].headers).get("X-Fluctara-Account-ID")).toBe("account-one");
  await act(async () => { control.releasePoll(); });
  await screen.findByRole("heading", { name: "Result: Binaural · revision 7" });
  expect(screen.queryByText(/Queued ·/)).not.toBeInTheDocument();
});

it("shows no progress for an accepted render reported after Stop waiting", async () => {
  const control = queuedTransport(transport, true);
  render(<StudioRevisionAudio owner="account-one" revision={revision} disabled={false} />);
  start();
  await waitFor(() => expect(control.posts).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: "Stop waiting" }));
  await act(async () => { control.releaseAccepted(); });
  expect(screen.queryByText(/Queued ·/)).not.toBeInTheDocument();
  expect(transport.mock.calls.some(([url]) => String(url).includes("?wait="))).toBe(false);
  expect(screen.getByRole("button", { name: "Generate saved revision" })).toBeEnabled();
});

it("keeps the rendered revision and settings when the current project changes", async () => {
  let finish!: (response: Response) => void;
  transport.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const mounted = render(<StudioRevisionAudio revision={revision} disabled={false} />);
  start();
  await waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
  const changed = { ...revision, revision: 8, content: { ...revision.content, title: "New title", settings: { ...revision.content.settings, parameters: { ...revision.content.settings.parameters, beat_hz: 20 } } } };
  mounted.rerender(<StudioRevisionAudio revision={changed} disabled={false} />);
  await act(async () => { finish(new Response(await studioAudio().arrayBuffer())); });
  await screen.findByRole("heading", { name: "Result: Binaural · revision 7" });
  expect(screen.getByText("Rendered project: Saved binaural")).toBeVisible();
  expect(JSON.parse(String(transport.mock.calls[0][1]?.body))).toEqual(revision.content.settings.parameters);
  expect(screen.getByRole("link", { name: "Download WAV" })).toHaveAttribute("download", expect.stringMatching(/binaural-[a-f0-9]{12}\.wav$/));
  expect(document.querySelector("audio")?.autoplay).toBe(false);
  start();
  await screen.findByRole("heading", { name: "Result: Binaural · revision 8" });
  expect(JSON.parse(String(transport.mock.calls[1][1]?.body)).beat_hz).toBe(20);
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  mounted.unmount(); expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
});

it("cancels during hashing without submitting audio and permits a subsequent attempt", async () => {
  let finish!: (bytes: ArrayBuffer) => void;
  const digest = vi.spyOn(crypto.subtle, "digest").mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  render(<StudioRevisionAudio revision={revision} disabled={false} />);
  start(); fireEvent.click(screen.getByRole("button", { name: "Stop waiting" }));
  await act(async () => { finish(new ArrayBuffer(32)); });
  expect(transport).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  digest.mockRestore(); start();
  await screen.findByRole("heading", { name: "Result: Binaural · revision 7" });
});

it.each(["stop", "unmount"])("discards a late render after %s", async action => {
  let finish!: (response: Response) => void;
  transport.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const mounted = render(<StudioRevisionAudio revision={revision} disabled={false} />);
  start(); await waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
  if (action === "stop") fireEvent.click(screen.getByRole("button", { name: "Stop waiting" }));
  else mounted.unmount();
  expect(transport.mock.calls[0][1]?.signal?.aborted).toBe(true);
  await act(async () => { finish(new Response(await studioAudio().arrayBuffer())); });
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(screen.queryByRole("heading", { name: /Result:/ })).not.toBeInTheDocument();
});

it("retains a successful result through invalid audio and transport errors, then recovers", async () => {
  render(<StudioRevisionAudio revision={revision} disabled={false} />);
  start(); await screen.findByRole("heading", { name: /Result:/ });
  transport.mockResolvedValueOnce(new Response("not a WAV")); start();
  await screen.findByText("The server did not return a complete WAV file.");
  expect(screen.getByRole("heading", { name: /Result:/ })).toBeVisible();
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  transport.mockResolvedValueOnce(new Response("Unavailable", { status: 503 })); start();
  await screen.findByText("The audio could not be generated. The server cannot answer at the moment. Try again in a few minutes.");
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  start(); await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it.each(["resolve", "reject"])("ignores media inspection %s after Stop while a new attempt succeeds", async outcome => {
  const blob = studioAudio(); const bytes = await blob.arrayBuffer();
  let finish!: () => void;
  vi.spyOn(blob, "arrayBuffer").mockImplementationOnce(() => new Promise((resolve, reject) => {
    finish = () => outcome === "resolve" ? resolve(bytes) : reject(new Error("Read failed"));
  }));
  const response = new Response(); vi.spyOn(response, "blob").mockResolvedValueOnce(blob);
  transport.mockResolvedValueOnce(response);
  render(<StudioRevisionAudio revision={revision} disabled={false} />);
  start(); await waitFor(() => expect(finish).toBeDefined());
  fireEvent.click(screen.getByRole("button", { name: "Stop waiting" }));
  start(); await screen.findByRole("heading", { name: /Result:/ });
  await act(async () => { finish(); });
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Generate saved revision" })).toBeEnabled();
});

it("names a failed render whose audio body fails without an error object", async () => {
  transport.mockResolvedValueOnce(new Response(new ReadableStream({ pull(controller) { controller.error("connection reset"); } }), { headers: { "Content-Type": "audio/wav" } }));
  render(<StudioRevisionAudio revision={revision} disabled={false} />);
  start();
  expect(await screen.findByRole("alert")).toHaveTextContent("Render failed.");
  expect(screen.getByRole("button", { name: "Generate saved revision" })).toBeEnabled();
});

it("ignores same-tick duplicate clicks, keeps the button disabled when unavailable, and refuses unknown generators", async () => {
  const emptyView = render(<StudioRevisionAudio revision={null} disabled={false} />);
  expect(screen.getByRole("button", { name: "Generate saved revision" })).toBeDisabled();
  emptyView.rerender(<StudioRevisionAudio revision={revision} disabled={true} />);
  expect(screen.getByRole("button", { name: "Generate saved revision" })).toBeDisabled();
  emptyView.unmount();

  let finish!: (response: Response) => void;
  transport.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const activeView = render(<StudioRevisionAudio revision={revision} disabled={false} />);
  const button = screen.getByRole("button", { name: "Generate saved revision" });
  act(() => { button.click(); button.click(); });
  await waitFor(() => expect(transport).toHaveBeenCalledTimes(1));
  await act(async () => { finish(new Response(await studioAudio().arrayBuffer())); });
  await screen.findByRole("heading", { name: "Result: Binaural · revision 7" });
  activeView.unmount();

  const unknownRevision: StudioProjectRevision = {
    ...revision,
    content: { ...revision.content, settings: { ...revision.content.settings, generator: "unsupported-generator" } },
  };
  render(<StudioRevisionAudio revision={unknownRevision} disabled={false} />);
  start();
  expect(await screen.findByRole("alert")).toHaveTextContent("This generator is unavailable.");
  expect(transport).toHaveBeenCalledTimes(1);
});
