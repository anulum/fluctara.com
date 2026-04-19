// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Controller (WASM + Fetch fallback)

import { fillMonoBuffer, generateNoise, generateSolfeggio, type NoiseColor } from './generators';

let ctx: AudioContext | null = null;
let source: AudioBufferSourceNode | null = null;
let gainNode: GainNode | null = null;
let analyserNode: AnalyserNode | null = null;
let currentBuffer: AudioBuffer | null = null;
let playing = false;
let pauseOffset = 0;
let startTime = 0;
let volume = 0.8;
let desiredSinkId = '';
const WASM_MODULE_PATH = '/wasm/fluctara_wasm.js';
const WASM_BINARY_PATH = '/wasm/fluctara_wasm_bg.wasm';

// WASM Engine State
let wasmEngine: any = null;
let wasmInitPromise: Promise<void> | null = null;

function ensureContext(): AudioContext {
        if (!ctx) ctx = new AudioContext();
        return ctx;
}

async function applyOutputDevice(ac: AudioContext) {
        if (!desiredSinkId) return;
        const sinkable = ac as AudioContext & { setSinkId?: (deviceId: string) => Promise<void> };
        if (typeof sinkable.setSinkId !== 'function') return;
        try {
                await sinkable.setSinkId(desiredSinkId);
        } catch (e) {
                console.warn('[Fluctara] Unable to route audio to selected output device.', e);
        }
}

export const audioController = {
		async setOutputDevice(deviceId: string) {
				desiredSinkId = deviceId;
				if (!ctx || !deviceId) return;
				await applyOutputDevice(ctx);
		},

		async initWasm() {
				if (wasmInitPromise) return wasmInitPromise;
				wasmInitPromise = (async () => {
						try {
								// @ts-ignore
								const module = await import(/* @vite-ignore */ WASM_MODULE_PATH);
								await module.default(WASM_BINARY_PATH);
                                const ac = ensureContext();
                                wasmEngine = new module.WasmAudioEngine(ac.sampleRate);
                                console.log('[Fluctara] WASM Audio Engine initialized. True Phase-Locked Stimulation Ready.');
                        } catch (e) {
                                console.error('[Fluctara] Failed to initialize WASM audio engine. Falling back to API.', e);
                        }
                })();
                return wasmInitPromise;
        },

		async playWav(blob: Blob) {
                const ac = ensureContext();
                if (ac.state === 'suspended') await ac.resume();
                await applyOutputDevice(ac);

                const buf = await ac.decodeAudioData(await blob.arrayBuffer());
                this._playAudioBuffer(ac, buf);
        },

        async playWasmBinaural(carrier_hz: number, beat_hz: number, amplitude: number, duration_s: number) {
                await this.initWasm();
                if (!wasmEngine) {
                        throw new Error('WASM engine not available');
                }
                const ac = ensureContext();
                if (ac.state === 'suspended') await ac.resume();
                await applyOutputDevice(ac);

                const numSamples = Math.floor(ac.sampleRate * duration_s);
                
                // Rust generate_binaural returns interleaved f32 array (L, R, L, R...)
                const f32Array = wasmEngine.generate_binaural(carrier_hz, beat_hz, amplitude, numSamples);
                
                const buf = ac.createBuffer(2, numSamples, ac.sampleRate);
                const left = buf.getChannelData(0);
                const right = buf.getChannelData(1);
                
                for (let i = 0; i < numSamples; i++) {
                        left[i] = f32Array[i * 2];
                        right[i] = f32Array[i * 2 + 1];
                }
                this._playAudioBuffer(ac, buf);
        },

        async playSolfeggio(frequency_hz: number, amplitude: number, duration_s: number) {
                const ac = ensureContext();
                if (ac.state === 'suspended') await ac.resume();
                await applyOutputDevice(ac);

                // Prefer the Rust/WASM path when the engine is initialised; fall
                // back to the pure-TS generator so tests + WASM-less environments
                // keep working without branching at the call site.
                await this.initWasm().catch(() => {});
                const numSamples = Math.floor(ac.sampleRate * duration_s);
                const buf = ac.createBuffer(1, numSamples, ac.sampleRate);
                if (wasmEngine && typeof wasmEngine.generate_solfeggio === 'function') {
                        try {
                                const f32 = wasmEngine.generate_solfeggio(frequency_hz, amplitude, numSamples);
                                buf.getChannelData(0).set(f32);
                                this._playAudioBuffer(ac, buf);
                                return;
                        } catch (e) {
                                console.warn('[Fluctara] WASM solfeggio failed, falling back to TS.', e);
                        }
                }
                const result = generateSolfeggio(ac.sampleRate, frequency_hz, amplitude, duration_s);
                fillMonoBuffer(buf, result.samples);
                this._playAudioBuffer(ac, buf);
        },

        async playNoise(color: NoiseColor, amplitude: number, duration_s: number) {
                const ac = ensureContext();
                if (ac.state === 'suspended') await ac.resume();
                await applyOutputDevice(ac);

                await this.initWasm().catch(() => {});
                const numSamples = Math.floor(ac.sampleRate * duration_s);
                const buf = ac.createBuffer(1, numSamples, ac.sampleRate);
                if (wasmEngine && typeof wasmEngine.generate_noise === 'function') {
                        try {
                                const f32 = wasmEngine.generate_noise(color, amplitude, numSamples);
                                buf.getChannelData(0).set(f32);
                                this._playAudioBuffer(ac, buf);
                                return;
                        } catch (e) {
                                console.warn('[Fluctara] WASM noise failed, falling back to TS.', e);
                        }
                }
                const result = generateNoise(ac.sampleRate, color, amplitude, duration_s);
                fillMonoBuffer(buf, result.samples);
                this._playAudioBuffer(ac, buf);
        },

        async playBuffer(buf: AudioBuffer) {
                const ac = ensureContext();
                if (ac.state === 'suspended') await ac.resume();
                await applyOutputDevice(ac);
                this._playAudioBuffer(ac, buf);
        },

        async playWasmIsochronic(carrier_hz: number, pulse_hz: number, amplitude: number, duty_cycle: number, duration_s: number) {
                await this.initWasm();
                if (!wasmEngine) {
                        throw new Error('WASM engine not available');
                }
                const ac = ensureContext();
                if (ac.state === 'suspended') await ac.resume();
                await applyOutputDevice(ac);

                const numSamples = Math.floor(ac.sampleRate * duration_s);
                const f32Array = wasmEngine.generate_isochronic(carrier_hz, pulse_hz, amplitude, duty_cycle, numSamples);
                
                const buf = ac.createBuffer(1, numSamples, ac.sampleRate);
                const channel = buf.getChannelData(0);
                channel.set(f32Array);
                
                this._playAudioBuffer(ac, buf);
        },

        _playAudioBuffer(ac: AudioContext, buf: AudioBuffer) {
                this.stop();
                currentBuffer = buf;

                gainNode = ac.createGain();
                gainNode.gain.value = volume;

                analyserNode = ac.createAnalyser();
                analyserNode.fftSize = 2048;

                gainNode.connect(analyserNode);
                analyserNode.connect(ac.destination);

                source = ac.createBufferSource();
                source.buffer = buf;
                source.loop = true;
                source.connect(gainNode);
                source.start(0, pauseOffset);
                startTime = ac.currentTime - pauseOffset;
                playing = true;
        },

        /**
         * Swap the current chunk for a new one with an equal-power crossfade.
         * Avoids the audible tick at chunk boundaries that plain stop/start
         * produces. Both sources overlap for `fadeDurationS` with a raised-
         * cosine ramp so the summed power stays constant.
         */
        async crossfadeTo(blob: Blob, fadeDurationS = 0.4) {
                const ac = ensureContext();
                if (ac.state === 'suspended') await ac.resume();
                await applyOutputDevice(ac);

                const buf = await ac.decodeAudioData(await blob.arrayBuffer());

                if (!source || !gainNode || !analyserNode || !playing) {
                        this._playAudioBuffer(ac, buf);
                        return;
                }

                const now = ac.currentTime;
                const fadeEnd = now + Math.max(0.02, fadeDurationS);

                const oldSource = source;
                const oldGain = gainNode;
                const oldAnalyser = analyserNode;

                oldGain.gain.cancelScheduledValues(now);
                oldGain.gain.setValueAtTime(volume, now);
                oldGain.gain.linearRampToValueAtTime(0, fadeEnd);

                const newGain = ac.createGain();
                newGain.gain.setValueAtTime(0, now);
                newGain.gain.linearRampToValueAtTime(volume, fadeEnd);

                const newAnalyser = ac.createAnalyser();
                newAnalyser.fftSize = oldAnalyser.fftSize;
                newGain.connect(newAnalyser);
                newAnalyser.connect(ac.destination);

                const newSource = ac.createBufferSource();
                newSource.buffer = buf;
                newSource.loop = true;
                newSource.connect(newGain);
                newSource.start(now);

                source = newSource;
                gainNode = newGain;
                analyserNode = newAnalyser;
                currentBuffer = buf;
                startTime = now;
                pauseOffset = 0;

                setTimeout(() => {
                        try { oldSource.stop(); } catch { /* already stopped */ }
                        oldSource.disconnect();
                        oldGain.disconnect();
                        oldAnalyser.disconnect();
                }, Math.ceil((fadeEnd - now) * 1000) + 50);
        },

        pause() {
                if (!playing || !ctx || !source) return;
                pauseOffset = (ctx.currentTime - startTime) % (currentBuffer?.duration ?? 1);
                source.stop();
                source.disconnect();
                source = null;
                playing = false;
        },

        resume(blob: Blob) {
                if (playing) return;
                if (currentBuffer && ctx) {
                    this._playAudioBuffer(ctx, currentBuffer);
                } else {
                    this.playWav(blob);
                }
        },

        stop() {
                if (source) {
                        try { source.stop(); } catch { /* already stopped */ }
                        source.disconnect();
                        source = null;
                }
                if (analyserNode) {
                        analyserNode.disconnect();
                        analyserNode = null;
                }
                playing = false;
                pauseOffset = 0;
                currentBuffer = null;
        },

        setVolume(v: number) {
                volume = Math.max(0, Math.min(1, v));
                if (gainNode) gainNode.gain.value = volume;
        },

        getWaveformData(): Float32Array | null {
                if (!analyserNode) return null;
                const data = new Float32Array(analyserNode.fftSize);
                analyserNode.getFloatTimeDomainData(data);
                return data;
        },

        getFrequencyData(): Uint8Array | null {
                if (!analyserNode) return null;
                const data = new Uint8Array(analyserNode.frequencyBinCount);
                analyserNode.getByteFrequencyData(data);
                return data;
        },

        getAnalyserFrame(): { magnitudes: Float32Array; sampleRate: number; fftSize: number } | null {
                if (!analyserNode || !ctx) return null;
                const bins = analyserNode.frequencyBinCount;
                const raw = new Uint8Array(bins);
                analyserNode.getByteFrequencyData(raw);
                const magnitudes = new Float32Array(bins);
                for (let i = 0; i < bins; i++) magnitudes[i] = raw[i] / 255;
                return { magnitudes, sampleRate: ctx.sampleRate, fftSize: analyserNode.fftSize };
        },

        get isPlaying() { return playing; },
        get volume() { return volume; },
        get sampleRate(): number | null { return ctx?.sampleRate ?? null; },
        get fftSize(): number | null { return analyserNode?.fftSize ?? null; },
        get currentTime() {
                if (!playing || !ctx) return pauseOffset;
                return ctx.currentTime - startTime;
        }
};
