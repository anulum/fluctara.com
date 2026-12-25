// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — MIDI playback selection through the shared Chromium audio slots
import { afterEach, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
  bindSharedAudioSlot, clearAllSharedAudioSlots, midiAudioTarget, playSharedAudioSlot,
  setSharedAudioLevelCeiling, sharedAudioSlotState, type SharedAudioSlotId,
} from "./shared-audio-player";

const compiled = "session-compiled";
const protocol = "session-protocol";

afterEach(() => clearAllSharedAudioSlots());

/** Start a looping muted WAV from a real browser interaction. */
async function play(id: SharedAudioSlotId) {
  const button = document.createElement("button");
  document.body.appendChild(button);
  let playback: Promise<void> | undefined;
  button.onclick = () => { playback = playSharedAudioSlot(id); };
  try {
    await userEvent.click(button);
    await playback;
    await expect.poll(() => sharedAudioSlotState(id).playing).toBe(true);
  } finally {
    button.remove();
  }
}

it.each([
  { loaded: [], playing: null, target: null },
  { loaded: [protocol], playing: null, target: protocol },
  { loaded: [compiled, protocol], playing: null, target: compiled },
  { loaded: [compiled, protocol], playing: protocol, target: protocol },
  { loaded: [compiled, protocol], playing: compiled, target: compiled },
] as const)("routes MIDI for %j and retains the selected ceiling", async ({ loaded, playing, target }) => {
  for (const id of loaded) {
    const src = new URL("../../tests/fixtures/studio-binaural.wav", import.meta.url).href + "#" + id;
    bindSharedAudioSlot(id, { accountId: "local", src });
    const audio = Array.from(document.querySelectorAll("audio")).find(node => node.src === src)!;
    audio.muted = true;
    audio.loop = true;
    setSharedAudioLevelCeiling(id, id === compiled ? 0.25 : 0.5);
  }
  if (playing) await play(playing);
  const result = midiAudioTarget(sharedAudioSlotState(compiled), sharedAudioSlotState(protocol));
  expect(result.activeMidiAudioSlot).toBe(target);
  expect(result.activeAudioLevelCeiling).toBe(target ? sharedAudioSlotState(target).levelCeiling : null);
});
