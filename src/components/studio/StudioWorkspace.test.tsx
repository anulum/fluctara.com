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

describe("Studio request lifecycle", () => {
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
    expect(await screen.findByRole("alert")).toHaveTextContent("503");
    expect(screen.getByRole("heading", { name: /revision 1/ })).toBeVisible();
    await generate();
    await screen.findByRole("heading", { name: /revision 3/ });
    transport.mockResolvedValueOnce(new Response("not audio"));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("WAV");
    expect(screen.getByRole("heading", { name: /revision 3/ })).toBeVisible();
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
});
