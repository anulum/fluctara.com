// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Studio draft and render lifecycle regressions
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StudioWorkspace } from "./StudioWorkspace";
import { studioAudio, studioSchemas, studioTransport } from "./test-fixtures";

let transport: ReturnType<typeof studioTransport>;
beforeEach(() => { transport = studioTransport(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** Open the real workspace with a short duration matching the native fixture. */
async function openStudio() {
  const view = render(<StudioWorkspace />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Duration (s)"), { target: { value: "0.1" } });
  return view;
}

/** Complete a real request through UI validation, hash, transport and WAV inspection. */
async function generate() {
  fireEvent.click(screen.getByRole("button", { name: "Generate" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
  return screen.findByRole("heading", { name: /Result:/ });
}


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

describe("Studio request lifecycle", () => {
  it("names the queue position of an accepted render with its revision and account", async () => {
    const control = queuedTransport(transport);
    render(<StudioWorkspace owner="account-one" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Duration (s)"), { target: { value: "0.1" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByText("Queued · 1 render ahead… · Binaural · revision 1")).toBeVisible();
    expect(new Headers(control.posts[0].headers).get("X-Fluctara-Account-ID")).toBe("account-one");
    await act(async () => { control.releasePoll(); });
    await screen.findByRole("heading", { name: /Result: Binaural · revision 1/ });
  });

  it("keeps the cancellation notice when an accepted render reports progress after Cancel", async () => {
    render(<StudioWorkspace owner="account-one" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Duration (s)"), { target: { value: "0.1" } });
    const control = queuedTransport(transport, true);
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(control.posts).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    await act(async () => { control.releaseAccepted(); });
    expect(screen.queryByText(/Queued ·/)).not.toBeInTheDocument();
    expect(screen.getByText(/server may still finish/)).toBeVisible();
  });

  it.each(["resolve", "reject"])("discards a late schema %s after navigation", async (outcome) => {
    let finish!: () => void;
    transport.mockImplementationOnce(() => new Promise((resolve, reject) => {
      finish = () => outcome === "resolve" ? resolve(new Response(JSON.stringify(studioSchemas()))) : reject(new Error("offline"));
    }));
    const view = render(<StudioWorkspace />);
    expect(screen.getByRole("button", { name: "Generate" })).toBeDisabled();
    view.unmount();
    await act(async () => finish());
    expect(transport.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("handles unstructured transport rejection and empty duration without losing recovery", async () => {
    transport.mockRejectedValueOnce(null);
    render(<StudioWorkspace />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Generator settings are unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry settings" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Duration (s)"), { target: { value: "" } });
    expect(screen.getByText(/Requested: — s/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("required");
    fireEvent.change(screen.getByLabelText("Duration (s)"), { target: { value: "0.1" } });
    transport.mockRejectedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Generation failed");
    await generate();
  });

  it("cancels during configuration hashing before submitting audio work", async () => {
    await openStudio();
    let finish!: (value: ArrayBuffer) => void;
    const digest = vi.spyOn(crypto.subtle, "digest").mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    await act(async () => finish(new ArrayBuffer(32)));
    expect(transport).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    digest.mockRestore();
    await generate();
  });

  it.each(["resolve", "reject"])("discards media inspection %s after cancellation", async (outcome) => {
    await openStudio();
    const bytes = await studioAudio().arrayBuffer();
    let finish!: () => void;
    const blob = studioAudio();
    vi.spyOn(blob, "arrayBuffer").mockImplementationOnce(() => new Promise((resolve, reject) => {
      finish = () => outcome === "resolve" ? resolve(bytes) : reject(new Error("read failed"));
    }));
    const response = new Response();
    vi.spyOn(response, "blob").mockResolvedValueOnce(blob);
    transport.mockResolvedValueOnce(response);
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    await act(async () => finish());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    await generate();
  });

  it("offers the passport's alpha frequency as the beat or pulse only on a press", async () => {
    render(<StudioWorkspace iaf={{ hz: 10.24, provenance: "measured_eeg" }} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
    const offer = "Use my alpha frequency (10.24 Hz, measured from EEG by the server)";
    expect(screen.getByLabelText("Beat (Hz)")).toHaveValue(10);
    fireEvent.click(screen.getByRole("button", { name: offer }));
    expect(screen.getByLabelText("Beat (Hz)")).toHaveValue(10.2);
    fireEvent.click(screen.getByRole("button", { name: "Isochronic" }));
    fireEvent.click(screen.getByRole("button", { name: offer }));
    expect(screen.getByLabelText("Pulse (Hz)")).toHaveValue(10.2);
    fireEvent.click(screen.getByRole("button", { name: "Noise" }));
    expect(screen.queryByRole("button", { name: offer })).not.toBeInTheDocument();
    cleanup();
    await openStudio();
    expect(screen.queryByRole("button", { name: /alpha frequency/ })).not.toBeInTheDocument();
  });

  it("retains original settings after generator change and never autoplays", async () => {
    await openStudio(); await generate();
    expect(document.querySelector("audio")).not.toHaveAttribute("autoplay");
    expect(screen.getByRole("button", { name: "Play" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Noise" }));
    expect(screen.getByRole("heading", { name: /Result: Binaural/ })).toBeVisible();
    expect(screen.getByRole("link", { name: "Download WAV" })).toHaveAttribute("download", expect.stringContaining("binaural-"));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await screen.findByRole("heading", { name: /Result: Noise/ });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:studio");
  });

  it.each(["", "0", "20001", "-1"])("rejects invalid carrier %s while retaining a valid result", async (value) => {
    await openStudio(); await generate();
    const count = transport.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Carrier (Hz)"), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await screen.findByRole("alert");
    expect(transport).toHaveBeenCalledTimes(count);
    expect(screen.getByRole("heading", { name: /Result: Binaural/ })).toBeVisible();
  });

  it("sends edited select, numeric and quality values as a frozen request", async () => {
    await openStudio();
    fireEvent.click(screen.getByRole("button", { name: "Noise" }));
    fireEvent.change(screen.getByLabelText("Colour"), { target: { value: "brown" } });
    fireEvent.change(screen.getByLabelText("Amplitude"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Quality"), { target: { value: "Max" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await screen.findByRole("alert"); // Fixture is 44.1 kHz/16-bit, so Max must refuse it.
    expect(JSON.parse(transport.mock.calls[1][1]?.body as string)).toMatchObject({
      color: "brown", amplitude: 0, duration_s: 0.1, sample_rate: 192000, bit_depth: 32,
    });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("locks same-tick duplicate submissions and discards a cancelled late reply", async () => {
    await openStudio();
    let complete!: (response: Response) => void;
    transport.mockImplementationOnce(() => new Promise((resolve) => { complete = resolve; }));
    const form = screen.getByRole("button", { name: "Generate" }).closest("form")!;
    fireEvent.submit(form); fireEvent.submit(form);
    await waitFor(() => expect(transport).toHaveBeenCalledTimes(2));
    const oldSignal = transport.mock.calls[1][1]?.signal;
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    expect(oldSignal?.aborted).toBe(true);
    expect(screen.getByText(/server may still finish/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Noise" }));
    await generate();
    await act(async () => { complete(new Response(await studioAudio().arrayBuffer())); });
    expect(screen.getByRole("heading", { name: /Result: Noise · revision 2/ })).toBeVisible();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("releases completed URLs on unmount and cannot allocate from a pending response", async () => {
    const view = await openStudio(); await generate();
    let complete!: (response: Response) => void;
    transport.mockImplementationOnce(() => new Promise((resolve) => { complete = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(complete).toBeDefined());
    view.unmount();
    await act(async () => { complete(new Response(await studioAudio().arrayBuffer())); });
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:studio");
  });

  it("exposes a failed render, allows retry and refuses broken media without losing prior audio", async () => {
    await openStudio(); await generate();
    transport.mockResolvedValueOnce(new Response("", { status: 503 }));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The audio could not be generated. The server cannot answer at the moment.");
    expect(screen.getByRole("heading", { name: /revision 1/ })).toBeVisible();
    await generate();
    await screen.findByRole("heading", { name: /revision 3/ });
    transport.mockResolvedValueOnce(new Response("not audio"));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("WAV");
    expect(screen.getByRole("heading", { name: /revision 3/ })).toBeVisible();
  });

  it("discards audio whose inspection finishes after the request was cancelled", async () => {
    await openStudio();
    const blob = studioAudio();
    const bytes = await blob.arrayBuffer();
    let finish!: () => void;
    vi.spyOn(blob, "arrayBuffer").mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(bytes); }));
    const response = new Response();
    vi.spyOn(response, "blob").mockResolvedValueOnce(blob);
    transport.mockResolvedValueOnce(response);
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(finish).toBeDefined());
    fireEvent.click(screen.getByRole("button", { name: "Cancel request" }));
    await act(async () => { finish(); });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: /Result:/ })).not.toBeInTheDocument();
  });

  it("keeps generation disabled on schema failure and recovers through explicit retry", async () => {
    transport.mockResolvedValueOnce(new Response("", { status: 503 }));
    render(<StudioWorkspace />);
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "Generate" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry settings" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores unknown quality values and discards a render cancelled during the operations-changed event", async () => {
    await openStudio();
    fireEvent.change(screen.getByLabelText("Quality"), { target: { value: "Unknown" } });
    expect(screen.getByText(/Requested: 0\.1 s · 44100 Hz · 16-bit/)).toBeVisible();

    const cancelOnEvent = () => {
      const cancel = screen.queryByRole("button", { name: "Cancel request" });
      if (cancel) fireEvent.click(cancel);
    };
    window.addEventListener("fluctara-audio-operations-changed", cancelOnEvent, { once: true });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Generate" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Generate" })).toBeEnabled());
    } finally {
      window.removeEventListener("fluctara-audio-operations-changed", cancelOnEvent);
    }
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: /Result:/ })).not.toBeInTheDocument();
  });
});
