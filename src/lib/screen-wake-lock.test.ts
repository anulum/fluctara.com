// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the opt-in screen wake lock
import { describe, expect, it, vi } from "vitest";
import { canKeepScreenOn, keepScreenOn, type ScreenWakeSentinel, type ScreenWakeState } from "./screen-wake-lock";

class FakeDocument extends EventTarget {
  visibilityState = "visible";
  show(state: "visible" | "hidden"): void {
    this.visibilityState = state;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

class FakeSentinel implements ScreenWakeSentinel {
  released = false;
  rejectRelease = false;
  release = vi.fn(async () => {
    this.released = true;
    if (this.rejectRelease) throw new Error("already released");
  });
}

interface PendingRequest {
  grant(): FakeSentinel;
  refuse(): void;
}

function wakeService() {
  const requests: PendingRequest[] = [];
  const request = vi.fn(
    () =>
      new Promise<ScreenWakeSentinel>((resolve, reject) => {
        requests.push({
          grant: () => {
            const sentinel = new FakeSentinel();
            resolve(sentinel);
            return sentinel;
          },
          refuse: () => reject(new DOMException("battery saver", "NotAllowedError")),
        });
      }),
  );
  return { requests, request, nav: { wakeLock: { request } } };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("screen wake lock", () => {
  it("is offered only where the browser has a wake lock service", () => {
    expect(canKeepScreenOn({})).toBe(false);
    expect(canKeepScreenOn(wakeService().nav)).toBe(true);
  });

  it("holds the screen, asks again after the page returns, and lets go when stopped", async () => {
    const doc = new FakeDocument();
    const service = wakeService();
    const states: ScreenWakeState[] = [];
    const stop = keepScreenOn(service.nav, doc, (state) => states.push(state));
    expect(service.request).toHaveBeenCalledWith("screen");
    doc.show("visible");
    expect(service.request).toHaveBeenCalledOnce();
    const first = service.requests[0].grant();
    await settle();
    expect(states).toEqual(["held"]);
    doc.show("visible");
    expect(service.request).toHaveBeenCalledOnce();
    first.released = true;
    doc.show("hidden");
    expect(service.request).toHaveBeenCalledOnce();
    doc.show("visible");
    expect(service.request).toHaveBeenCalledTimes(2);
    const second = service.requests[1].grant();
    await settle();
    expect(states).toEqual(["held", "held"]);
    second.rejectRelease = true;
    stop();
    await settle();
    expect(second.release).toHaveBeenCalledOnce();
    doc.show("visible");
    expect(service.request).toHaveBeenCalledTimes(2);
  });

  it("reports a refusal and asks again on the next return", async () => {
    const doc = new FakeDocument();
    const service = wakeService();
    const onState = vi.fn();
    const stop = keepScreenOn(service.nav, doc, onState);
    service.requests[0].refuse();
    await settle();
    expect(onState).toHaveBeenCalledWith("refused");
    doc.show("visible");
    expect(service.request).toHaveBeenCalledTimes(2);
    stop();
    service.requests[1].refuse();
    await settle();
    expect(onState).toHaveBeenCalledTimes(1);
  });

  it("releases a lock granted after it was stopped and leaves a dropped lock alone", async () => {
    const doc = new FakeDocument();
    const service = wakeService();
    const onState = vi.fn();
    const stop = keepScreenOn(service.nav, doc, onState);
    stop();
    const late = service.requests[0].grant();
    await settle();
    expect(late.release).toHaveBeenCalledOnce();
    expect(onState).not.toHaveBeenCalled();

    const again = keepScreenOn(service.nav, doc, onState);
    const dropped = service.requests[1].grant();
    await settle();
    dropped.released = true;
    again();
    expect(dropped.release).not.toHaveBeenCalled();
  });

  it("waits for a hidden page and does nothing without a service", () => {
    const doc = new FakeDocument();
    doc.visibilityState = "hidden";
    const service = wakeService();
    const stop = keepScreenOn(service.nav, doc, vi.fn());
    expect(service.request).not.toHaveBeenCalled();
    doc.show("visible");
    expect(service.request).toHaveBeenCalledOnce();
    stop();
    const none = keepScreenOn({}, doc, vi.fn());
    doc.show("visible");
    none();
    expect(service.request).toHaveBeenCalledOnce();
  });
});
