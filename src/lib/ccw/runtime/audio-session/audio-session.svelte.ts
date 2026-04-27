// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared session-audio transport helper

import { stopSharedAudioPlayback } from '$lib/ccw/runtime/audio-feed/audio-playback.svelte';
import { audio as sessionAudio } from '$lib/ccw/runtime/audio/audio-runtime.svelte';
import type { SessionPlan } from '$lib/ccw/runtime/audio/types';

export async function startSessionAudioPlan(source: SessionPlan | string): Promise<SessionPlan> {
	return sessionAudio.startPlan(source);
}

export function pauseSessionAudioPlan(): void {
	sessionAudio.pause();
}

export function resumeSessionAudioPlan(): void {
	sessionAudio.resume();
}

export function stopSessionAudioPlan(): void {
	sessionAudio.stop();
}

export function stopAllAudioTransport(): void {
	stopSharedAudioPlayback();
	sessionAudio.stop();
}
