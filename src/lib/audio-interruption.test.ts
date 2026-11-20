// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio session category and interruption recovery tests
import { describe, expect, it, vi } from "vitest";
import { requestPlaybackAudioSession, watchAudioInterruptions } from "./audio-interruption";

class Context extends EventTarget {
  state = "running";
  resume = vi.fn(async () => {
    this.move("running");
  });
  move(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

class Page extends EventTarget {
  visibilityState = "visible";
  show(state: string): void {
    this.visibilityState = state;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

function watched(wanted = { value: true }) {
  const context = new Context();
  const page = new Page();
  const stop = watchAudioInterruptions(context, () => wanted.value, page);
  return { context, page, stop, wanted };
}

describe("playback audio session", () => {
  it("marks the page's audio as playback where the Audio Session API exists", () => {
    const nav = { audioSession: { type: "auto" } };
    requestPlaybackAudioSession(nav);
    expect(nav.audioSession.type).toBe("playback");
    expect(() => requestPlaybackAudioSession({})).not.toThrow();
  });
});

describe("interruption recovery", () => {
  it("resumes when WebKit ends an interruption by suspending the context", () => {
    const { context } = watched();
    context.move("interrupted");
    expect(context.resume).not.toHaveBeenCalled();
    context.move("suspended");
    expect(context.resume).toHaveBeenCalledOnce();
    expect(context.state).toBe("running");
  });

  it("resumes an interrupted context when the page becomes visible again", () => {
    const { context, page } = watched();
    context.move("interrupted");
    page.show("hidden");
    expect(context.resume).not.toHaveBeenCalled();
    page.show("visible");
    expect(context.resume).toHaveBeenCalledOnce();
  });

  it("treats a suspension it did not ask for as an interruption and waits for the page", () => {
    const { context, page } = watched();
    context.move("suspended");
    expect(context.resume).not.toHaveBeenCalled();
    page.show("visible");
    expect(context.resume).toHaveBeenCalledOnce();
  });

  it("never undoes the player's own pause or resumes once playback is no longer wanted", () => {
    const { context, page, wanted } = watched();
    wanted.value = false;
    context.move("suspended");
    page.show("visible");
    expect(context.resume).not.toHaveBeenCalled();
    context.move("interrupted");
    context.move("suspended");
    expect(context.resume).not.toHaveBeenCalled();
  });

  it("forgets an interruption once the context runs again and ignores a closed context", () => {
    const { context, page } = watched();
    context.move("interrupted");
    context.move("running");
    page.show("visible");
    expect(context.resume).not.toHaveBeenCalled();
    context.move("interrupted");
    context.state = "running";
    page.show("visible");
    expect(context.resume).not.toHaveBeenCalled();
    context.state = "closed";
    page.show("visible");
    context.move("closed");
    expect(context.resume).not.toHaveBeenCalled();
  });

  it("swallows a refused resume and tries again on the next visible page", async () => {
    const { context, page } = watched();
    context.resume.mockRejectedValueOnce(new DOMException("still in a call", "InvalidStateError"));
    context.move("interrupted");
    page.show("visible");
    await Promise.resolve();
    expect(context.state).toBe("interrupted");
    page.show("visible");
    expect(context.resume).toHaveBeenCalledTimes(2);
    expect(context.state).toBe("running");
  });

  it("stops listening once released", () => {
    const { context, page, stop } = watched();
    stop();
    context.move("interrupted");
    context.move("suspended");
    page.show("visible");
    expect(context.resume).not.toHaveBeenCalled();
  });
});
