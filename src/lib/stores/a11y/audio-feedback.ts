// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — a11y Audio Feedback Tones
//
// Web-Audio oscillator tones for five interaction classes. Guarded against
// environments that lack a usable AudioContext (jsdom, suspended contexts).

export type FeedbackTone = 'click' | 'info' | 'alert' | 'success' | 'error';

interface ToneSpec {
	freq: number;
	duration: number;
	type: OscillatorType;
}

const TONES: Record<FeedbackTone, ToneSpec> = {
	click: { freq: 800, duration: 0.05, type: 'sine' },
	info: { freq: 600, duration: 0.1, type: 'sine' },
	alert: { freq: 400, duration: 0.2, type: 'triangle' },
	success: { freq: 880, duration: 0.15, type: 'sine' },
	error: { freq: 200, duration: 0.3, type: 'sawtooth' }
};

export function playFeedbackSound(tone: FeedbackTone): void {
	if (typeof window === 'undefined') return;
	const w = window as unknown as {
		AudioContext?: typeof AudioContext;
		webkitAudioContext?: typeof AudioContext;
	};
	const Ctor = w.AudioContext ?? w.webkitAudioContext;
	if (!Ctor) return;
	try {
		const ctx = new Ctor();
		if (typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') return;
		const osc = ctx.createOscillator();
		const gain = ctx.createGain();
		osc.connect(gain);
		gain.connect(ctx.destination);
		const spec = TONES[tone] ?? TONES.click;
		osc.type = spec.type;
		osc.frequency.setValueAtTime(spec.freq, ctx.currentTime);
		gain.gain.setValueAtTime(0.1, ctx.currentTime);
		gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + spec.duration);
		osc.start();
		osc.stop(ctx.currentTime + spec.duration);
	} catch {
		/* no-op — env lacks a usable audio pipeline */
	}
}
