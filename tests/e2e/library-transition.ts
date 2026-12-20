// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chain C4 real purchase-to-download end-to-end action chain
import { createHash } from "node:crypto";
import { expect, type APIResponse, type Page } from "@playwright/test";
import { OFFLINE_VAULT_DB_NAME } from "../../src/lib/offline-vault";

const delivery = /\/api\/v1\/order-delivery\/delivery-[0-9a-f]+$/;

/** Pause only after the loopback server has answered, then forward its exact response. */
async function holdResponse(page: Page, path: RegExp, release: Promise<void>) {
  const received = Promise.withResolvers<APIResponse>();
  await page.route(path, async (route) => {
    try {
      expect(new URL(route.request().url()).origin).toBe("http://localhost:3121");
      const response = await route.fetch({ maxRedirects: 0 });
      received.resolve(response);
      await release;
      await route.fulfill({ response });
    } catch (error) {
      received.reject(error);
      throw error;
    }
  }, { times: 1 });
  return { received: received.promise, finished: page.waitForResponse(path) };
}

/** Read the actual committed asset keys without creating a replacement vault. */
async function vaultKeys(page: Page) {
  return page.evaluate(async (name) => {
    if (!(await indexedDB.databases()).some((entry) => entry.name === name)) return [];
    return new Promise<IDBValidKey[]>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const keys = db.transaction("assets").objectStore("assets").getAllKeys();
        keys.onsuccess = () => resolve(keys.result);
        keys.onerror = () => reject(keys.error);
        db.close();
      };
    });
  }, OFFLINE_VAULT_DB_NAME);
}

/** Cross a single real login with three successful buyer responses still in flight. */
export async function verifyLibraryTransition(
  buyer: Page,
  stream: Page,
  asset: { id: string; sha256: string; buyerId: string },
  signInBystander: () => Promise<void>,
) {
  const phrase = (tab: Page) => tab.getByRole("textbox", { name: "Offline vault passphrase" });
  const save = (tab: Page) => tab.getByRole("button", { name: "Save encrypted offline" });
  const decrypt = buyer.getByRole("button", { name: "Decrypt and save" });
  await expect(phrase(buyer)).not.toHaveValue("");
  await expect(decrypt).toBeEnabled();
  expect(await vaultKeys(buyer)).toEqual([asset.sha256]);
  await stream.goto("/library");
  await phrase(stream).fill("second-buyer-tab-passphrase");
  await expect(save(stream)).toBeEnabled();

  const release = Promise.withResolvers<void>();
  const ticket = await holdResponse(buyer, /\/api\/v1\/order-delivery\/tickets$/, release.promise);
  const download = await holdResponse(stream, delivery, release.promise);
  const recovery = await holdResponse(buyer, /\/api\/v1\/order-delivery\/export$/, release.promise);
  const unexpected: string[] = [];
  buyer.on("request", (request) => {
    if (delivery.test(request.url())) unexpected.push("late ticket redemption");
  });
  for (const tab of [buyer, stream]) tab.on("download", () => unexpected.push("late browser save"));
  try {
    await save(buyer).click();
    await save(stream).click();
    await buyer.getByRole("button", { name: "Export purchase record" }).click();
    const [issued, bytes, envelope] = await Promise.all([ticket.received, download.received, recovery.received]);
    expect(issued.status()).toBe(201);
    expect((await issued.json()).ticket.asset.artifact_sha256).toBe(asset.sha256);
    expect(bytes.status()).toBe(206);
    expect(createHash("sha256").update(await bytes.body()).digest("hex")).toBe(asset.sha256);
    expect(envelope.status()).toBe(200);
    expect((await envelope.json()).export.subject_user_id).toBe(asset.buyerId);
    await signInBystander();
    for (const tab of [buyer, stream]) {
      await expect(tab.getByText("No active one-time purchase assets are available.")).toBeVisible();
      await expect(tab.getByText("No encrypted offline assets are stored here.")).toBeVisible();
      await expect(tab.getByRole("button", { name: "Decrypt and save" })).toHaveCount(0);
      await expect(tab.getByText(asset.id, { exact: true })).toHaveCount(0);
      await expect.poll(async () => (await phrase(tab).inputValue()).length).toBe(0);
    }
    await expect.poll(() => vaultKeys(buyer)).toEqual([]);
  } finally {
    release.resolve();
  }
  for (const gate of [ticket, download, recovery]) {
    const response = await gate.finished;
    expect(await response.finished()).toBeNull();
  }
  for (const tab of [buyer, stream]) {
    await tab.waitForLoadState("networkidle");
    expect.soft(await vaultKeys(tab)).toEqual([]);
    await expect(phrase(tab)).toHaveValue("");
    await expect(tab.getByText(/verified and encrypted|export verified and saved/)).toHaveCount(0);
  }
  expect(unexpected).toEqual([]);
}
