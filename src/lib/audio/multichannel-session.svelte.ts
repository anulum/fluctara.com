// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared multichannel audio session helper

import { multichannelAudio } from './multichannel-engine';

type BinauralStartOptions = {
	carrierHz: number;
	beatHz: number;
	amplitude?: number;
	harmonicPreset?: 'pure' | 'warm' | 'bright' | 'ethereal' | 'tibetan' | 'crystal' | 'om' | 'schumann' | null;
};

type OscillatorStartOptions = {
	gain?: number;
	harmonicPreset?: 'pure' | 'warm' | 'bright' | 'ethereal' | 'tibetan' | 'crystal' | 'om' | 'schumann' | null;
	spatial?: {
		azimuth?: number;
		elevation?: number;
		distance?: number;
		radius?: number;
		rotationSpeed?: number;
		rotationAxis?: 'horizontal' | 'vertical' | 'orbit';
	} | null;
};

type SoundscapeStartOptions = {
	baseFrequency?: number;
	beatFrequency?: number;
	amplitude?: number;
	harmonicPreset?: 'pure' | 'warm' | 'bright' | 'ethereal' | 'tibetan' | 'crystal' | 'om' | 'schumann' | null;
	rotationSpeed?: number;
};

export async function prepareMultichannelAudioSession(): Promise<void> {
	await multichannelAudio.initialize();
	multichannelAudio.stopAll();
}

export function getMultichannelSourceCount(): number {
	return multichannelAudio.activeCount;
}

export async function startMultichannelBinauralBeat(id: string, options: BinauralStartOptions): Promise<void> {
	await multichannelAudio.initialize();
	multichannelAudio.createBinauralBeat(id, options);
}

export async function startMultichannelOscillator(
	id: string,
	frequency: number,
	options: OscillatorStartOptions = {}
): Promise<void> {
	await multichannelAudio.initialize();
	multichannelAudio.createOscillator(id, frequency, options);
}

export async function startMultichannelLayeredSoundscape(
	id: string,
	options: SoundscapeStartOptions = {}
): Promise<void> {
	await multichannelAudio.initialize();
	multichannelAudio.createLayeredSoundscape(id, options);
}

export async function startMultichannelSpatialRotation(
	id: string,
	options: NonNullable<OscillatorStartOptions['spatial']>
): Promise<void> {
	await multichannelAudio.initialize();
	multichannelAudio.startSpatialRotation(id, options);
}

export function stopMultichannelAudioSession(): void {
	multichannelAudio.stopAll();
}
