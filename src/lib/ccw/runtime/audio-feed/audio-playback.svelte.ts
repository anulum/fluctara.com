// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared generated-audio playback helper

import { audioFeed } from './audio-feed.svelte';

export async function playSharedAudioBlob(blob: Blob, label: string): Promise<void> {
	await audioFeed.playBlob(blob, label);
}

export async function crossfadeSharedAudioBlob(blob: Blob, seconds: number, label: string): Promise<void> {
	await audioFeed.crossfadeTo(blob, seconds, label);
}

export function pauseSharedAudioPlayback(): void {
	audioFeed.pause();
}

export function resumeSharedAudioPlayback(blob: Blob): void {
	audioFeed.resume(blob);
}

export function stopSharedAudioPlayback(): void {
	audioFeed.stop();
}
