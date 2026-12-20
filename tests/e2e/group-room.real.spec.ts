// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real group membership, delivery and WebSocket recovery

import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

interface Session {
  readonly token: string;
  readonly csrf: string;
  readonly user: { readonly id: string };
}

const roomSocketUrl = "ws://127.0.0.1:8817/ws/group";

/** Observe native WebSocket frames for this page without intercepting delivery. */
function observeRoom(page: Page) {
  const sent: Record<string, unknown>[] = [];
  const received: Record<string, unknown>[] = [];
  page.on("websocket", (socket) => {
    if (socket.url() !== roomSocketUrl) return;
    socket.on("framesent", ({ payload }) => sent.push(JSON.parse(payload.toString())));
    socket.on("framereceived", ({ payload }) => received.push(JSON.parse(payload.toString())));
  });
  return { sent, received };
}

/** Install the disposable account cookies and enter the actual Together route. */
async function enterLobby(page: Page, session: Session, name: string) {
  await page.context().addCookies([
    { name: "fl_access", value: session.token, domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Strict" },
    { name: "fl_csrf", value: session.csrf, domain: "127.0.0.1", path: "/", sameSite: "Strict" },
  ]);
  await page.addInitScript(() => localStorage.setItem("fluctara_language", "en"));
  await page.goto("/session/together");
  await page.getByRole("textbox", { name: "Your name in the room" }).fill(name);
}

/** Use Chromium to send a role-check request or disconnect the page's real socket. */
async function useMemberSocket(page: Page, operation: "start" | "disconnect") {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { result: prototype } = await cdp.send("Runtime.evaluate", {
      expression: "WebSocket.prototype",
    });
    if (!prototype.objectId) throw new Error("Native WebSocket prototype was unavailable");
    const { objects } = await cdp.send("Runtime.queryObjects", {
      prototypeObjectId: prototype.objectId,
    });
    if (!objects.objectId) throw new Error("Native WebSocket objects were unavailable");
    const { result, exceptionDetails } = await cdp.send("Runtime.callFunctionOn", {
      objectId: objects.objectId,
      functionDeclaration: `function (url, operation) {
        const sockets = this.filter((socket) => socket.url === url && socket.readyState === WebSocket.OPEN);
        if (sockets.length !== 1) return sockets.length;
        if (operation === "start") sockets[0].send(JSON.stringify({ action: "start", lead_seconds: 5 }));
        else sockets[0].close(4001, "browser connection interrupted");
        return 1;
      }`,
      arguments: [{ value: roomSocketUrl }, { value: operation }],
      returnByValue: true,
    });
    expect(exceptionDetails).toBeUndefined();
    expect(result.value).toBe(1);
  } finally {
    await cdp.detach();
  }
}

/** Send a note using the normal member or host composer. */
async function sendNote(page: Page, text: string) {
  const notes = page.getByRole("region", { name: "Room notes" });
  await notes.getByRole("textbox").fill(text);
  await notes.getByRole("button", { name: "Send", exact: true }).click();
}

test("two actual room members see host controls, notes and reconnect to the same paused session", async ({
  page: host, browser, baseURL,
}, testInfo) => {
  const [hostSession, memberSession] = JSON.parse(
    await readFile("output/playwright/group-room-real-state.json", "utf8"),
  ) as Session[];
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor } = testInfo.project.use;
  const memberContext = await browser.newContext({ baseURL, viewport, userAgent, isMobile, hasTouch, deviceScaleFactor });
  try {
    const member = await memberContext.newPage();
    const hostFrames = observeRoom(host);
    const memberFrames = observeRoom(member);
    await enterLobby(host, hostSession, "Evidence host");
    await enterLobby(member, memberSession, "Evidence member");

    await host.getByRole("button", { name: "Create room", exact: true }).click();
    const code = host.getByTestId("host-join-code");
    await expect(code).toHaveText(/^[A-Z0-9]{6}$/);
    await member.getByRole("textbox", { name: "Six-character room code" }).fill(await code.innerText());
    await member.getByRole("button", { name: "Join room", exact: true }).click();

    const roster = (page: Page) => page.getByRole("region", { name: "In this room" });
    await expect(roster(host).getByText("Evidence member", { exact: true })).toBeVisible();
    await expect(roster(member).getByText("Evidence host", { exact: true })).toBeVisible();
    await expect(roster(member).getByText("Host", { exact: true })).toBeVisible();
    await expect(member.getByTestId("host-join-code")).toHaveCount(0);
    await expect(member.getByRole("button", { name: "Start together" })).toHaveCount(0);

    const created = hostFrames.received.find((frame) => frame.type === "room_created");
    expect(typeof created?.room_id).toBe("string");
    const room = created?.room_id;
    await useMemberSocket(member, "start");
    await expect.poll(() => memberFrames.received).toContainEqual({
      type: "error", msg: "cannot start (not host or not waiting)",
    });
    await sendNote(member, "Room note before reconnect");
    await expect(host.getByRole("region", { name: "Room notes" }).getByText("Room note before reconnect")).toBeVisible();
    await expect.poll(() => hostFrames.received).toContainEqual(expect.objectContaining({
      type: "chat", user_id: memberSession.user.id, text: "Room note before reconnect",
    }));

    await host.getByRole("button", { name: "Start together", exact: true }).click();
    await expect.poll(() => memberFrames.received).toContainEqual(expect.objectContaining({ type: "session_started" }));
    await host.getByRole("button", { name: "Pause", exact: true }).click();
    await expect.poll(() => memberFrames.received).toContainEqual(expect.objectContaining({ type: "session_paused" }));
    await expect(member.getByRole("button", { name: "Resume", exact: true })).toHaveCount(0);

    const afterDrop = hostFrames.received.length;
    await useMemberSocket(member, "disconnect");
    await expect.poll(() => hostFrames.received.slice(afterDrop)).toContainEqual(expect.objectContaining({
      type: "participant_left", user_id: memberSession.user.id,
    }));
    await expect.poll(() => memberFrames.sent).toContainEqual(expect.objectContaining({
      action: "join", room_id: room,
    }));
    await expect.poll(() => memberFrames.received).toContainEqual(expect.objectContaining({
      type: "joined", room_id: room, status: "paused",
    }));
    await expect(member.getByRole("status").filter({ hasText: /^Connected$/ })).toBeVisible();
    await expect(member.getByRole("region", { name: "Synchronised audio" }).getByText(/^Paused · /)).toBeVisible();
    await expect(roster(host).getByText("Evidence member", { exact: true })).toHaveCount(1);

    await sendNote(host, "Room note after reconnect");
    await expect(member.getByRole("region", { name: "Room notes" }).getByText("Room note after reconnect")).toBeVisible();
    await expect.poll(() => memberFrames.received).toContainEqual(expect.objectContaining({
      type: "chat", user_id: hostSession.user.id, text: "Room note after reconnect",
    }));
    await host.getByRole("button", { name: "Resume", exact: true }).click();
    await expect.poll(() => memberFrames.received).toContainEqual(expect.objectContaining({ type: "session_resumed" }));
    await host.getByRole("button", { name: "End room", exact: true }).click();
    await expect.poll(() => memberFrames.received).toContainEqual(expect.objectContaining({ type: "session_ended" }));
    await expect(member.getByRole("region", { name: "Room notes" }).getByRole("textbox")).toBeDisabled();
  } finally {
    await memberContext.close();
  }
});

test("biometric withdrawal in another tab resets room sharing without leaving the room", async ({ page }) => {
  const sessions = JSON.parse(
    await readFile("output/playwright/group-room-real-state.json", "utf8"),
  ) as Session[];
  await enterLobby(page, sessions[2], "Choice host");
  const privacy = await page.context().newPage();
  try {
    await privacy.goto("/privacy");
    const card = privacy.locator("article").filter({
      has: privacy.getByRole("heading", { name: "Optional biometric and sensor processing" }),
    });
    await card.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(card.getByText("Allowed", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Create room", exact: true }).click();
    const code = page.getByTestId("host-join-code");
    await expect(code).toHaveText(/^[A-Z0-9]{6}$/);
    const original = await code.innerText();
    const room = page.locator('input[name="together-evs-share"][value="room"]');
    const feelings = page.locator('input[name="together-self-report-share"][value="host"]');
    await feelings.click();
    await expect(feelings).toBeChecked();
    await room.click();
    await expect(room).toBeChecked();
    await card.getByRole("button", { name: "Withdraw", exact: true }).click();
    await expect(card.getByText("Not allowed", { exact: true })).toBeVisible();
    await expect(page.locator('input[name="together-evs-share"][value="none"]')).toBeChecked();
    await expect(code).toHaveText(original);
    await expect(feelings).toBeChecked();
    await card.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(card.getByText("Allowed", { exact: true })).toBeVisible();
    await expect(room).not.toBeChecked();
    await room.click();
    await expect(room).toBeChecked();
  } finally {
    await privacy.close();
  }
});
