// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated portable experience source qualification
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { ExperienceBundleWorkspace } from "../src/components/studio/ExperienceBundleWorkspace";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import { parseStudioExportSettings } from "../src/lib/studio-export-contract";
import { studioProjects } from "../src/lib/studio-projects";
import ExperiencePage from "../src/app/studio/experience/page";
import vectorText from "./fixtures/experience-bundles.json?raw";
import { nativeExperience, nativeExperienceJob, type ExperienceBrowserFixture } from "./experience-bundle-browser-fixtures";
let fixture: ExperienceBrowserFixture;
beforeAll(async () => { const user = await commands.selectCymaticsAccount(1); fixture = await nativeExperience(user.id); }, 30000);
beforeEach(async () => { await commands.selectCymaticsAccount(1); });
afterEach(() => { cleanup(); });
const cacheKey = "fluctara.experience-issuer-pins.v1";
const profiles: { archives: { archive_b64: string; format: string; projection: string; timeline: boolean; project_json: string }[] } = JSON.parse(vectorText);
/** Use the real FileReader only to transfer this owned native file to the offline driver. */
async function fileBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The owned original fixture could not be read"));
    reader.onload = () => { if (typeof reader.result !== "string") reject(new Error("The original file was not encoded")); else resolve(reader.result.split(",")[1]); };
    reader.readAsDataURL(file);
  });
}

it("opens original file input without autosave, starts only deliberate native playback and saves independently", async () => {
  const before = await studioProjects.list(new AbortController().signal);
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  const input = page.getByLabelText("Experience ZIP file");
  await input.upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
  await expect.element(page.getByText("Claim stage: Exploratory biofeedback / sound study · Sensory safety checked locally")).toBeVisible();
  await expect.element(page.getByText("Files, issuer and decoded WAV PCM SHA-256 verified against the signed receipt.")).toBeVisible();
  const audio = document.querySelector("audio")!;
  expect(audio.autoplay).toBe(false); expect(audio.paused).toBe(true);
  await new Promise(resolve => setTimeout(resolve, 1050));
  expect((await studioProjects.list(new AbortController().signal)).length).toBe(before.length);
  await audio.play(); await expect.poll(() => audio.currentTime).toBeGreaterThan(0);
  const save = page.getByRole("button", { name: "Verify references and save as a new project" });
  await expect.element(save).toBeEnabled(); await save.click();
  await expect.element(page.getByRole("status").filter({ hasText: "Saved independent project" })).toBeVisible();
  const after = await studioProjects.list(new AbortController().signal);
  expect(after.length).toBe(before.length + 1); expect(after[0].sha256).toBe(fixture.archive.portable.sha256);
  await page.getByRole("button", { name: "Close local experience" }).click();
  expect(audio.paused).toBe(true); expect(document.querySelector("audio")).toBeNull();
  await expect.element(input).toHaveFocus();
}, 20000);

it("keeps the verified previous workspace on invalid replacement and can open while signed out", async () => {
  await commands.clearExperienceCookies();
  render(<ExperienceBundleWorkspace owner={null}/>);
  const input = page.getByLabelText("Experience ZIP file");
  await input.upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
  expect(document.querySelector("audio")?.paused).toBe(true);
  await expect.element(page.getByRole("button", { name: "Verify references and save as a new project" })).toBeDisabled();
  await input.upload(new File(["incomplete original file"], "broken.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("alert")).toBeVisible();
  await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
  await page.getByRole("button", { name: "Close local experience" }).click();
  expect(document.querySelector("audio")).toBeNull();
});

it("remounts the real page and stops local media when genuine cookie identity resolves", async () => {
  await commands.holdCymaticsResponse("experience-auth", "experience-page-identity");
  const mounted = render(<ExperiencePage/>);
  try {
    expect(await commands.waitCymaticsResponse("experience-page-identity")).toBe(200);
    await page.getByLabelText("Experience ZIP file").upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
    const audio = document.querySelector("audio")!;
    await audio.play(); await expect.poll(() => audio.currentTime).toBeGreaterThan(0);
    await commands.releaseCymaticsResponse("experience-page-identity");
    await expect.poll(() => document.querySelector("audio")).toBeNull();
    expect(audio.paused).toBe(true);
    await expect.element(page.getByRole("heading", { name: "Open a portable experience" })).toBeVisible();
  } finally {
    await commands.releaseCymaticsResponse("experience-page-identity");
    mounted.unmount();
  }
});

it("recovers corrupt pins only through current connected authority and refuses them offline", async () => {
  await commands.holdCymaticsResponse("experience-capabilities", "initial-workspace-pins");
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  try {
    expect(await commands.waitCymaticsResponse("initial-workspace-pins")).toBe(200);
    localStorage.setItem(cacheKey, "{");
    const input = page.getByLabelText("Experience ZIP file");
    await input.upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
    await commands.releaseCymaticsResponse("initial-workspace-pins");
    await expect.element(page.getByRole("button", { name: "Verify references and save as a new project" })).toBeEnabled();
    const connectedPins = localStorage.getItem(cacheKey);
    expect(connectedPins).not.toBe("{");
    localStorage.setItem(cacheKey, "{");
    try {
      const offline = await commands.inspectExperienceOffline(await fileBase64(fixture.file));
      expect(offline).toEqual({ offline: true, saveDisabled: true, audioPaused: true, errorVisible: true });
    } finally { if (connectedPins !== null) localStorage.setItem(cacheKey, connectedPins); }
    await input.upload([]);
    await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
  } finally { await commands.releaseCymaticsResponse("initial-workspace-pins"); }
});

it("refuses corrupt retained trust when signed out without retrieving replacement keys", async () => {
  const retained = localStorage.getItem(cacheKey);
  await commands.clearExperienceCookies(); localStorage.setItem(cacheKey, "{");
  try {
    render(<ExperienceBundleWorkspace owner={null}/>);
    await page.getByLabelText("Experience ZIP file").upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(document.querySelector("audio")).toBeNull();
  } finally { if (retained !== null) localStorage.setItem(cacheKey, retained); }
});

it("discloses unsupported file versions and incomplete media using only authored refusal text", async () => {
  render(<ExperienceBundleWorkspace owner={null}/>);
  const input = page.getByLabelText("Experience ZIP file"), raw = new Uint8Array(await fixture.file.arrayBuffer());
  const future = raw.slice(), view = new DataView(future.buffer), directory = view.getUint32(future.length - 6, true), size = view.getUint32(directory + 24, true);
  const envelope = new TextDecoder().decode(future.slice(43, 43 + size)).replace("fluctara.experience-bundle.v1", "fluctara.experience-bundle.v9");
  future.set(new TextEncoder().encode(envelope), 43);
  await input.upload(new File([future], "future.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent("Unsupported experience file version");
  const incomplete = raw.slice(), footer = new DataView(incomplete.buffer);
  footer.setUint16(incomplete.length - 14, 10, true); footer.setUint16(incomplete.length - 12, 10, true);
  await input.upload(new File([incomplete], "incomplete.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent("missing or unsupported media roles");
  expect(document.querySelector("audio")).toBeNull();

  // Re-sign an archive with 1 flipped WAV PCM byte under a pinned Ed25519 key to verify ExperienceSafetyRefusal handling:
  const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
    let v = index;
    for (let bit = 0; bit < 8; bit++) v = v & 1 ? 0xedb88320 ^ (v >>> 1) : v >>> 1;
    return v >>> 0;
  });
  const crc32 = (bytes: Uint8Array) => {
    let v = 0xffffffff;
    for (const b of bytes) v = crcTable[(v ^ b) & 255] ^ (v >>> 8);
    return (v ^ 0xffffffff) >>> 0;
  };
  const hexSha256 = async (bytes: Uint8Array) =>
    Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice().buffer)), b => b.toString(16).padStart(2, "0")).join("");
  const toB64 = (bytes: Uint8Array) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(""));
  const retained = localStorage.getItem(cacheKey);
  try {
    const tampered = raw.slice(), tView = new DataView(tampered.buffer);
    let cdCursor = directory;
    while (new TextDecoder().decode(tampered.slice(cdCursor + 46, cdCursor + 46 + tView.getUint16(cdCursor + 28, true))) !== "audio.wav") {
      cdCursor += 46 + tView.getUint16(cdCursor + 28, true);
    }
    const audioLocal = tView.getUint32(cdCursor + 42, true), audioSize = tView.getUint32(cdCursor + 24, true);
    const audioStart = audioLocal + 30 + "audio.wav".length;
    tampered[audioStart + 64] ^= 0xff;
    const audioSlice = tampered.slice(audioStart, audioStart + audioSize);
    const audioCrc = crc32(audioSlice), newAudioSha = await hexSha256(audioSlice);
    tView.setUint32(audioStart + audioSize + 4, audioCrc, true);
    tView.setUint32(cdCursor + 16, audioCrc, true);

    const oldEnvelope = JSON.parse(new TextDecoder().decode(tampered.slice(43, 43 + size))) as {
      schema_version: string;
      projection: string;
      content_json: string;
      sha256: string;
      signature: Record<string, string>;
    };
    const oldAudioSha = fixture.archive.manifest.files.find(f => f.file === "audio.wav")!.sha256;
    const newContentJson = oldEnvelope.content_json.replace(oldAudioSha, newAudioSha);
    const newContentSha = await hexSha256(new TextEncoder().encode(newContentJson));
    const kp = (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"])) as CryptoKeyPair;
    const pubB64 = toB64(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)));
    const sigBytes = new Uint8Array(
      await crypto.subtle.sign(
        "Ed25519",
        kp.privateKey,
        Uint8Array.from(newContentSha.match(/../g)!, h => parseInt(h, 16)),
      ),
    );
    const newSigObj: Record<string, string> = {
      ...oldEnvelope.signature,
      public_key_b64: pubB64,
      signature_b64: toB64(sigBytes),
      signed_sha256: newContentSha,
    };
    const canonicalSig = `{${Object.keys(newSigObj).sort().map(k => `${JSON.stringify(k)}:${JSON.stringify(newSigObj[k])}`).join(",")}}`;
    const newEnvelopeBytes = new TextEncoder().encode(
      `{"content_json":${JSON.stringify(newContentJson)},"projection":${JSON.stringify(oldEnvelope.projection)},"schema_version":${JSON.stringify(oldEnvelope.schema_version)},"sha256":${JSON.stringify(newContentSha)},"signature":${canonicalSig}}`,
    );
    expect(newEnvelopeBytes.length).toBe(size);
    tampered.set(newEnvelopeBytes, 43);
    const manifestCrc = crc32(newEnvelopeBytes);
    tView.setUint32(43 + size + 4, manifestCrc, true);
    tView.setUint32(directory + 16, manifestCrc, true);
    localStorage.setItem(cacheKey, JSON.stringify({ [oldEnvelope.signature.key_id]: pubB64 }));
    await input.upload(new File([tampered], "tampered-pcm.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent("decoded WAV audio differs from its signed PCM receipt");
  } finally {
    if (retained !== null) localStorage.setItem(cacheKey, retained);
    else localStorage.removeItem(cacheKey);
  }
});

it("preserves genuine account consistency errors during key loading and deliberate save", async () => {
  const other = await commands.selectCymaticsAccount(3); await commands.selectCymaticsAccount(1);
  const retained = localStorage.getItem(cacheKey); localStorage.removeItem(cacheKey);
  const wrong = render(<ExperienceBundleWorkspace owner={other.id}/>);
  try {
    await page.getByLabelText("Experience ZIP file").upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent("retry identity changed");
  } finally { wrong.unmount(); if (retained !== null) localStorage.setItem(cacheKey, retained); }
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  await page.getByLabelText("Experience ZIP file").upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
  const save = page.getByRole("button", { name: "Verify references and save as a new project" });
  await expect.element(save).toBeEnabled(); await commands.selectCymaticsAccount(3);
  try { await save.click(); await expect.element(page.getByRole("alert")).toHaveTextContent("retry identity changed"); }
  finally { await commands.selectCymaticsAccount(1); }
});

it("closes an in-flight local open without a late workspace or lost previous media custody", async () => {
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  const input = page.getByLabelText("Experience ZIP file");
  await input.upload(new File([fixture.file], "original.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("heading", { name: fixture.archive.content.title })).toBeVisible();
  localStorage.removeItem(cacheKey);
  await commands.holdCymaticsResponse("experience-capabilities", "pending-local-open");
  try {
    await input.upload(new File([fixture.file], "replacement.zip", { type: "application/zip" }));
    expect(await commands.waitCymaticsResponse("pending-local-open")).toBe(200);
    await page.getByRole("button", { name: "Close local experience" }).click();
    await commands.releaseCymaticsResponse("pending-local-open");
    await expect.element(input).toBeEnabled();
    expect(document.querySelector("audio")).toBeNull();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  } finally { await commands.releaseCymaticsResponse("pending-local-open"); await fixture.api.capabilities(new AbortController().signal); }
});

it("handles real capability transport refusal and aborted capability custody", async () => {
  await commands.failExperienceTransport("capabilities", true);
  try {
    const mounted = render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
    await expect.element(page.getByRole("alert")).toBeVisible(); mounted.unmount();
  } finally { await commands.failExperienceTransport("capabilities", false); }
  await commands.holdCymaticsResponse("experience-capabilities", "abandoned-capability");
  const mounted = render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  try { expect(await commands.waitCymaticsResponse("abandoned-capability")).toBe(200); mounted.unmount(); }
  finally { await commands.releaseCymaticsResponse("abandoned-capability"); mounted.unmount(); }
});

it("keeps the same save identity across genuine wrong-operation refusal and an uncertain committed response", async () => {
  const file = await fixture.api.export(fixture.job.operation_id, "teaching", [], new AbortController().signal);
  const other = await studioProjects.save({ ...fixture.archive.content, title: "Different original native project" }, crypto.randomUUID(), null, new AbortController().signal);
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  const input = page.getByLabelText("Experience ZIP file");
  await input.upload(new File([file], "original.zip", { type: "application/zip" }));
  const save = page.getByRole("button", { name: "Verify references and save as a new project" });
  await expect.element(save).toBeEnabled();
  await commands.misrouteExperienceSave(other.project_id);
  try { await save.click(); await expect.element(page.getByRole("alert")).toBeVisible(); }
  finally { await commands.misrouteExperienceSave(null); }
  const before = (await studioProjects.list(new AbortController().signal)).length;
  await commands.holdCymaticsResponse("experience-import", "uncertain-save");
  try {
    await save.click(); expect(await commands.waitCymaticsResponse("uncertain-save")).toBe(201);
    await page.getByRole("button", { name: "Close local experience" }).click();
    await commands.releaseCymaticsResponse("uncertain-save");
    expect(document.querySelector("audio")).toBeNull();
    await input.upload(new File([file], "original.zip", { type: "application/zip" }));
    await expect.element(save).toBeEnabled(); await save.click();
    await expect.element(page.getByRole("status").filter({ hasText: "Saved independent project" })).toBeVisible();
    expect((await studioProjects.list(new AbortController().signal)).length).toBe(before + 1);
  } finally { await commands.releaseCymaticsResponse("uncertain-save"); }
}, 30000);

it("shows genuine original companions without retrieving paid bytes", async () => {
  await commands.seedExperiencePurchases(fixture.owner, 1);
  const choices = (await fixture.api.references(new AbortController().signal)).references;
  const source = choices.find(item => item.kind === "workspace")!, purchase = choices.find(item => item.kind === "purchase")!;
  if (purchase.kind !== "purchase") throw new Error("The original account-claimed purchase was not offered");
  const file = await fixture.api.export(fixture.job.operation_id, "private", [source, { kind: "purchase", purchase_id: purchase.purchase_id, asset_id: purchase.asset.asset_id }], new AbortController().signal);
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  await page.getByLabelText("Experience ZIP file").upload(new File([file], "companions.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("region", { name: "Reference companions" })).toBeVisible();
  await expect.element(page.getByText(`Purchase ${purchase.purchase_id}:`, { exact: false })).toBeVisible();
  expect(document.querySelector("audio")?.paused).toBe(true);
}, 30000);

/** Corrupt bytes in-place inside one stored ZIP member and re-sign manifest.json with a test Ed25519 key. */
async function corruptMemberAndResign(
  archiveBytes: Uint8Array,
  memberName: string,
  offset: number,
  length: number,
): Promise<{ tampered: Uint8Array<ArrayBuffer>; keyId: string; publicKeyB64: string }> {
  const crc32 = (bytes: Uint8Array): number => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const hexSha256 = async (bytes: Uint8Array): Promise<string> =>
    Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice().buffer)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  const toB64 = (bytes: Uint8Array) =>
    btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));

  const tampered = new Uint8Array(new ArrayBuffer(archiveBytes.byteLength));
  tampered.set(archiveBytes);
  const tView = new DataView(tampered.buffer);
  const directory = tView.getUint32(tampered.length - 6, true);
  const manifestSize = tView.getUint32(directory + 24, true);

  let cdCursor = directory;
  while (
    new TextDecoder().decode(
      tampered.slice(cdCursor + 46, cdCursor + 46 + tView.getUint16(cdCursor + 28, true)),
    ) !== memberName
  ) {
    cdCursor += 46 + tView.getUint16(cdCursor + 28, true);
  }
  const memberLocal = tView.getUint32(cdCursor + 42, true);
  const memberSize = tView.getUint32(cdCursor + 24, true);
  const memberStart = memberLocal + 30 + memberName.length;
  const oldSlice = tampered.slice(memberStart, memberStart + memberSize);
  const oldMemberSha = await hexSha256(oldSlice);
  for (let i = 0; i < length; i += 1) tampered[memberStart + offset + i] ^= 0xff;
  const newSlice = tampered.slice(memberStart, memberStart + memberSize);
  const memberCrc = crc32(newSlice);
  const newMemberSha = await hexSha256(newSlice);
  tView.setUint32(memberStart + memberSize + 4, memberCrc, true);
  tView.setUint32(cdCursor + 16, memberCrc, true);

  const oldEnvelope = JSON.parse(
    new TextDecoder().decode(tampered.slice(43, 43 + manifestSize)),
  ) as {
    schema_version: string;
    projection: string;
    content_json: string;
    sha256: string;
    signature: Record<string, string>;
  };
  const newContentJson = oldEnvelope.content_json.replace(oldMemberSha, newMemberSha);
  const newContentSha = await hexSha256(new TextEncoder().encode(newContentJson));
  const kp = (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"])) as CryptoKeyPair;
  const publicKeyB64 = toB64(new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)));
  const sigBytes = new Uint8Array(
    await crypto.subtle.sign(
      "Ed25519",
      kp.privateKey,
      Uint8Array.from(newContentSha.match(/../g)!, (h) => parseInt(h, 16)),
    ),
  );
  const newSigObj: Record<string, string> = {
    ...oldEnvelope.signature,
    public_key_b64: publicKeyB64,
    signature_b64: toB64(sigBytes),
    signed_sha256: newContentSha,
  };
  const canonicalSig = `{${Object.keys(newSigObj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${JSON.stringify(newSigObj[k])}`)
    .join(",")}}`;
  const newEnvelopeBytes = new TextEncoder().encode(
    `{"content_json":${JSON.stringify(newContentJson)},"projection":${JSON.stringify(oldEnvelope.projection)},"schema_version":${JSON.stringify(oldEnvelope.schema_version)},"sha256":${JSON.stringify(newContentSha)},"signature":${canonicalSig}}`,
  );
  expect(newEnvelopeBytes.length).toBe(manifestSize);
  tampered.set(newEnvelopeBytes, 43);
  const manifestCrc = crc32(newEnvelopeBytes);
  tView.setUint32(43 + manifestSize + 4, manifestCrc, true);
  tView.setUint32(directory + 16, manifestCrc, true);
  return { tampered, keyId: oldEnvelope.signature.key_id, publicKeyB64 };
}

it("shows native timeline/AV profile metadata and actual decoder refusals without a codec-success claim", async () => {
  render(<ExperienceBundleWorkspace owner={null}/>);
  const input = page.getByLabelText("Experience ZIP file");
  const timeline = profiles.archives.find(row => row.timeline && row.projection === "teaching" && JSON.parse(JSON.parse(row.project_json).content_json).markers.length)!;
  // Opaque non-RIFF WAV archives (even signed) are unconditionally refused before workspace open:
  for (const opaqueWav of [timeline, profiles.archives.find(item => item.format === "audiovisual")!]) {
    const raw = Uint8Array.from(atob(opaqueWav.archive_b64), character => character.charCodeAt(0));
    await input.upload(new File([raw], "opaque-wav.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent("decoded WAV audio differs from its signed PCM receipt");
  }
  // Compressed opaque profiles open with container verification only and exercise browser audio decoder refusal:
  for (const format of ["flac", "mp3"] as const) {
    const row = profiles.archives.find(item => item.format === format)!;
    const raw = Uint8Array.from(atob(row.archive_b64), character => character.charCodeAt(0));
    await input.upload(new File([raw], `native-${format}.zip`, { type: "application/zip" }));
    const content = JSON.parse(JSON.parse(row.project_json).content_json);
    await expect.element(page.getByRole("heading", { name: content.title })).toBeVisible();
    const audio = document.querySelector("audio")!;
    await expect(audio.play()).rejects.toThrow();
    await expect.element(page.getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: "Close local experience" }).click();
    expect(document.querySelector("audio")).toBeNull();
  }
  // Real native v2 teaching timeline with markers verifies WAV PCM and renders Original timeline:
  const signal = () => new AbortController().signal;
  const exportsClient = new StudioAudioExports(fixture.owner);
  const savedTimeline = await studioProjects.save(
    {
      schema_version: "fluctara.studio-project.v2",
      title: "Private timeline with marker",
      sample_rate_hz: 44_100,
      master_volume: 0.5,
      loop: false,
      scenes: [
        {
          id: "scene-private",
          label: "Private warmup",
          duration_frames: 8_820,
          transition_frames: 882,
          transition_curve: "linear",
          body: { type: "binaural", carrier_hz: 220, beat_hz: 10, amplitude: 0.2 },
          muted: false,
          solo: false,
          volume: [{ frame: 0, value: 1, rule: "step" }],
        },
      ],
      markers: [{ id: "marker-private", frame: 4_410, label: "Midpoint" }],
    },
    crypto.randomUUID(),
    null,
    signal(),
  );
  let tlJob = await exportsClient.submit(
    savedTimeline,
    parseStudioExportSettings({ format: "wav", bit_depth: 24, cycles: 1 }),
    crypto.randomUUID(),
    signal(),
  );
  while (tlJob.state === "queued" || tlJob.state === "running") {
    await new Promise((resolve) => setTimeout(resolve, 50));
    tlJob = await exportsClient.read(tlJob.operation_id, signal());
  }
  expect(tlJob.state).toBe("succeeded");
  const tlBundle = await fixture.api.export(tlJob.operation_id, "teaching", [], signal());
  await input.upload(new File([tlBundle], "native-teaching-timeline.zip", { type: "application/zip" }));
  await expect.element(page.getByRole("heading", { name: "Teaching experience" })).toBeVisible();
  await expect.element(page.getByRole("region", { name: "Original timeline" })).toBeVisible();
  await page.getByRole("button", { name: "Close local experience" }).click();

  // Real native AV bundle with valid WAV PCM and corrupt preview.mp4 exercises motionless poster + video decoder refusal:
  const avOriginal = await nativeExperienceJob(fixture.owner, {
    format: "audiovisual",
    duration_s: 0.2,
    title: "AV decoder refusal study",
  });
  const avBlob = await avOriginal.api.export(avOriginal.job.operation_id, "private", [], signal());
  const avBytes = new Uint8Array(await avBlob.arrayBuffer());
  const { tampered, keyId, publicKeyB64 } = await corruptMemberAndResign(avBytes, "preview.mp4", 0, 64);
  const retained = localStorage.getItem(cacheKey);
  try {
    localStorage.setItem(cacheKey, JSON.stringify({ [keyId]: publicKeyB64 }));
    await input.upload(new File([tampered], "corrupt-video-av.zip", { type: "application/zip" }));
    await expect.element(page.getByRole("heading", { name: "AV decoder refusal study" })).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Open motionless poster" })).toBeVisible();
    const video = document.querySelector("video")!;
    expect(video.muted).toBe(true);
    await expect(video.play()).rejects.toThrow();
    await expect.poll(() => video.error?.code ?? 0).toBeGreaterThan(0);
    await expect.element(page.getByRole("alert")).toHaveTextContent("This browser could not decode the original");
    await page.getByRole("button", { name: "Close local experience" }).click();
    expect(document.querySelector("audio")).toBeNull();
  } finally {
    if (retained !== null) localStorage.setItem(cacheKey, retained);
    else localStorage.removeItem(cacheKey);
  }
}, 45000);


it.each(["flac", "mp3", "audiovisual"] as const)("manually decodes the actual native %s file without implicit output", async format => {
  const original = await nativeExperienceJob(fixture.owner, { format, duration_s: 0.2, title: `Actual native ${format} experience` });
  const file = await original.api.export(original.job.operation_id, "private", [], new AbortController().signal);
  render(<ExperienceBundleWorkspace owner={fixture.owner}/>);
  await page.getByLabelText("Experience ZIP file").upload(new File([file], `native-${format}.zip`, { type: "application/zip" }));
  await expect.element(page.getByRole("heading", { name: `Actual native ${format} experience` })).toBeVisible();
  const audio = document.querySelector("audio")!;
  expect(audio.paused).toBe(true); expect(audio.autoplay).toBe(false);
  await audio.play(); await expect.poll(() => audio.currentTime).toBeGreaterThan(0); audio.pause();
  if (format === "audiovisual") {
    const video = document.querySelector("video")!;
    expect(video.paused).toBe(true); expect(video.autoplay).toBe(false); expect(video.muted).toBe(true);
    const poster = new Image(); poster.src = video.poster; await poster.decode();
    expect([poster.naturalWidth, poster.naturalHeight]).toEqual([640, 360]);
    await video.play(); await expect.poll(() => video.currentTime).toBeGreaterThan(0);
    expect(video.videoWidth).toBe(640); expect(video.videoHeight).toBe(360);
    video.pause();
  }
  await page.getByRole("button", { name: "Close local experience" }).click();
  expect(audio.paused).toBe(true); expect(document.querySelector("audio,video")).toBeNull();
}, 30000);
