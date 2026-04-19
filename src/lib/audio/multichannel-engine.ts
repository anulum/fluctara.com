// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Multichannel Audio Engine
type HarmonicPresetName = 'pure' | 'warm' | 'bright' | 'ethereal' | 'tibetan' | 'crystal' | 'om' | 'schumann';
type RotationAxis = 'horizontal' | 'vertical' | 'orbit';

type SpatialOptions = {
	azimuth?: number;
	elevation?: number;
	distance?: number;
	radius?: number;
	rotationSpeed?: number;
	rotationAxis?: RotationAxis;
};

type OscillatorOptions = {
	type?: OscillatorType;
	gain?: number;
	detune?: number;
	fadeIn?: number;
	harmonicPreset?: HarmonicPresetName | null;
	spatial?: SpatialOptions | null;
	modulation?: { frequency: number; depth: number } | null;
};

type BinauralOptions = {
	carrierHz: number;
	beatHz: number;
	amplitude?: number;
	harmonicPreset?: HarmonicPresetName | null;
};

type SoundscapeOptions = {
	baseFrequency?: number;
	beatFrequency?: number;
	amplitude?: number;
	harmonicPreset?: HarmonicPresetName | null;
	rotationSpeed?: number;
};

type OscillatorGroup = {
	oscillators: OscillatorNode[];
	gainNodes: GainNode[];
	gainNode: GainNode;
	pannerNode: PannerNode | null;
	stop: () => void;
};

type BinauralPair = {
	left: OscillatorGroup;
	right: OscillatorGroup;
	merger: ChannelMergerNode;
	stop: () => void;
};

const HARMONIC_PRESETS: Record<HarmonicPresetName, { harmonics: number[]; amplitudes: number[] }> = {
	pure: { harmonics: [1], amplitudes: [1] },
	warm: { harmonics: [1, 2, 3, 4], amplitudes: [1, 0.5, 0.25, 0.125] },
	bright: { harmonics: [1, 2, 3, 4, 5, 6, 7, 8], amplitudes: [1, 0.7, 0.5, 0.35, 0.25, 0.18, 0.12, 0.08] },
	ethereal: { harmonics: [1, 2, 4, 8], amplitudes: [1, 0.3, 0.15, 0.07] },
	tibetan: { harmonics: [1, 2.71, 5.17, 8.65], amplitudes: [1, 0.6, 0.4, 0.2] },
	crystal: { harmonics: [1, 3, 5, 7, 9], amplitudes: [1, 0.4, 0.2, 0.1, 0.05] },
	om: { harmonics: [1, 1.5, 2, 3, 4, 6], amplitudes: [1, 0.5, 0.6, 0.3, 0.2, 0.1] },
	schumann: { harmonics: [1, 1.84, 2.63, 3.37, 4.08], amplitudes: [1, 0.7, 0.5, 0.35, 0.25] }
};

function createAudioContext(): AudioContext {
	const Ctor = globalThis.AudioContext ?? (globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!Ctor) {
		throw new Error('AudioContext not available in this environment');
	}
	return new Ctor();
}

function setPannerPosition(panner: PannerNode, azimuth: number, elevation: number, distance: number) {
	const az = (azimuth * Math.PI) / 180;
	const el = (elevation * Math.PI) / 180;
	const radius = Math.max(0.1, distance);
	const x = radius * Math.cos(el) * Math.sin(az);
	const y = radius * Math.sin(el);
	const z = radius * Math.cos(el) * Math.cos(az);

	if ('positionX' in panner) {
		panner.positionX.value = x;
		panner.positionY.value = y;
		panner.positionZ.value = z;
	} else {
		(panner as PannerNode & { setPosition?: (x: number, y: number, z: number) => void }).setPosition?.(x, y, z);
	}
}

export class MultichannelAudioEngine {
	private ctx: AudioContext | null = null;
	private masterGain: GainNode | null = null;
	private analyserNode: AnalyserNode | null = null;
	private compressorNode: DynamicsCompressorNode | null = null;
	private convolverNode: ConvolverNode | null = null;
	private reverbGain: GainNode | null = null;
	private soundscapeSources = new Map<string, OscillatorGroup>();
	private binauralPairs = new Map<string, BinauralPair>();
	private rotationTimers = new Map<string, ReturnType<typeof setInterval>>();
	private volume = 0.8;
	private initialized = false;

	async initialize() {
		if (this.initialized) return;

		this.ctx = createAudioContext();
		this.masterGain = this.ctx.createGain();
		this.masterGain.gain.value = this.volume;

		this.compressorNode = this.ctx.createDynamicsCompressor();
		this.compressorNode.threshold.value = -24;
		this.compressorNode.knee.value = 30;
		this.compressorNode.ratio.value = 12;
		this.compressorNode.attack.value = 0.003;
		this.compressorNode.release.value = 0.25;

		this.analyserNode = this.ctx.createAnalyser();
		this.analyserNode.fftSize = 2048;
		this.analyserNode.smoothingTimeConstant = 0.8;

		await this.createReverb();

		this.masterGain.connect(this.compressorNode);
		this.compressorNode.connect(this.analyserNode);
		this.analyserNode.connect(this.ctx.destination);

		this.initialized = true;
	}

	private async createReverb(duration = 1.5, decay = 2) {
		if (!this.ctx) return;

		const sampleRate = this.ctx.sampleRate;
		const length = Math.floor(sampleRate * duration);
		const impulse = this.ctx.createBuffer(2, length, sampleRate);

		for (let channel = 0; channel < 2; channel++) {
			const channelData = impulse.getChannelData(channel);
			for (let i = 0; i < length; i++) {
				channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
			}
		}

		this.convolverNode = this.ctx.createConvolver();
		this.convolverNode.buffer = impulse;
		this.reverbGain = this.ctx.createGain();
		this.reverbGain.gain.value = 0.18;

		this.convolverNode.connect(this.reverbGain);
		this.reverbGain.connect(this.masterGain ?? this.ctx.destination);
	}

	private ensureContext() {
		if (!this.initialized || !this.ctx || !this.masterGain) {
			throw new Error('MultichannelAudioEngine is not initialized');
		}
	}

	private connectSourceGain(gainNode: GainNode, pannerNode: PannerNode | null) {
		this.ensureContext();
		if (pannerNode) {
			gainNode.connect(pannerNode);
			pannerNode.connect(this.masterGain as GainNode);
			return;
		}
		gainNode.connect(this.masterGain as GainNode);
	}

	private createGainNode(gain: number) {
		this.ensureContext();
		const gainNode = this.ctx!.createGain();
		gainNode.gain.value = gain;
		return gainNode;
	}

	private buildOscillatorGroup(id: string, frequency: number, options: OscillatorOptions): OscillatorGroup {
		this.stop(id);
		this.ensureContext();

		const gainNode = this.createGainNode(options.gain ?? 0.25);
		const pannerNode = options.spatial ? this.ctx!.createPanner() : null;
		if (pannerNode && options.spatial) {
			pannerNode.panningModel = 'HRTF';
			pannerNode.distanceModel = 'inverse';
			setPannerPosition(
				pannerNode,
				options.spatial.azimuth ?? 0,
				options.spatial.elevation ?? 0,
				options.spatial.distance ?? 1
			);
		}

		this.connectSourceGain(gainNode, pannerNode);

		const oscillators: OscillatorNode[] = [];
		const gainNodes: GainNode[] = [];
		const preset = options.harmonicPreset ? HARMONIC_PRESETS[options.harmonicPreset] : null;
		const harmonics = preset?.harmonics ?? [1];
		const amplitudes = preset?.amplitudes ?? [1];
		const type = options.type ?? 'sine';

		harmonics.forEach((harmonic, index) => {
			const osc = this.ctx!.createOscillator();
			osc.type = type;
			osc.frequency.value = frequency * harmonic;
			osc.detune.value = options.detune ?? 0;

			const oscGain = this.createGainNode((amplitudes[index] ?? 1) * (options.gain ?? 0.25));
			osc.connect(oscGain);
			oscGain.connect(gainNode);
			osc.start();

			oscillators.push(osc);
			gainNodes.push(oscGain);
		});

		const group: OscillatorGroup = {
			oscillators,
			gainNodes,
			gainNode,
			pannerNode,
			stop: () => {
				for (const osc of oscillators) {
					try {
						osc.stop();
					} catch {
						/* already stopped */
					}
					osc.disconnect();
				}
				for (const node of gainNodes) node.disconnect();
				gainNode.disconnect();
				pannerNode?.disconnect();
			}
		};

		this.soundscapeSources.set(id, group);

		return group;
	}

	createOscillator(id: string, frequency: number, options: OscillatorOptions = {}) {
		return this.buildOscillatorGroup(id, frequency, options);
	}

	createBinauralBeat(id: string, options: BinauralOptions) {
		this.stop(id);
		this.ensureContext();

		const amplitude = options.amplitude ?? 0.35;
		const preset = options.harmonicPreset ?? null;
		const left = this.buildOscillatorGroup(`${id}:left`, options.carrierHz, {
			type: 'sine',
			gain: amplitude,
			harmonicPreset: preset
		});
		const right = this.buildOscillatorGroup(`${id}:right`, options.carrierHz + options.beatHz, {
			type: 'sine',
			gain: amplitude,
			harmonicPreset: preset
		});

		const merger = this.ctx!.createChannelMerger(2);
		left.gainNode.disconnect();
		right.gainNode.disconnect();
		left.gainNode.connect(merger, 0, 0);
		right.gainNode.connect(merger, 0, 1);
		merger.connect(this.masterGain as GainNode);

		const pair: BinauralPair = {
			left,
			right,
			merger,
			stop: () => {
				this.stop(`${id}:left`);
				this.stop(`${id}:right`);
				merger.disconnect();
			}
		};

		this.binauralPairs.set(id, pair);
		return pair;
	}

	createLayeredSoundscape(id: string, options: SoundscapeOptions = {}) {
		this.ensureContext();
		const baseFrequency = options.baseFrequency ?? 400;
		const beatFrequency = options.beatFrequency ?? 10;
		const amplitude = options.amplitude ?? 0.55;
		const preset = options.harmonicPreset ?? 'warm';

		const binaural = this.createBinauralBeat(`${id}:binaural`, {
			carrierHz: baseFrequency,
			beatHz: beatFrequency,
			amplitude,
			harmonicPreset: preset
		});

		const carrier = this.createOscillator(`${id}:carrier`, baseFrequency * 1.5, {
			type: 'sine',
			gain: amplitude * 0.24,
			harmonicPreset: 'ethereal',
			spatial: { azimuth: -35, elevation: 0, distance: 1.4, rotationSpeed: options.rotationSpeed ?? 10 }
		});
		const shimmer = this.createOscillator(`${id}:shimmer`, baseFrequency * 2, {
			type: 'triangle',
			gain: amplitude * 0.14,
			harmonicPreset: 'crystal',
			spatial: { azimuth: 30, elevation: 10, distance: 1.2, rotationSpeed: options.rotationSpeed ?? 8 }
		});
		const pulse = this.createOscillator(`${id}:pulse`, beatFrequency * 20 + 100, {
			type: 'square',
			gain: amplitude * 0.08,
			spatial: { azimuth: 0, elevation: -15, distance: 1.0, rotationSpeed: options.rotationSpeed ?? 6 }
		});

		this.startSpatialRotation(`${id}:carrier`, { radius: 1.4, rotationSpeed: options.rotationSpeed ?? 10, rotationAxis: 'horizontal' });
		this.startSpatialRotation(`${id}:shimmer`, { radius: 1.2, rotationSpeed: (options.rotationSpeed ?? 8) * 0.75, rotationAxis: 'orbit' });

		return { binaural, carrier, shimmer, pulse };
	}

	startSpatialRotation(id: string, options: SpatialOptions = {}) {
		const source = this.soundscapeSources.get(id);
		if (!source?.pannerNode) return;

		const axis = options.rotationAxis ?? 'horizontal';
		const radius = Math.max(0.5, options.radius ?? options.distance ?? 1.3);
		const speed = Math.max(0.1, options.rotationSpeed ?? 6);
		const elevation = options.elevation ?? 0;
		const azimuthStart = options.azimuth ?? 0;
		const start = performance.now();

		this.stopRotation(id);
		const timer = setInterval(() => {
			const elapsed = (performance.now() - start) / 1000;
			const angle = azimuthStart + elapsed * speed * 30;

			let azimuth = angle;
			let elev = elevation;
			let dist = radius;

			if (axis === 'vertical') {
				elev = Math.sin(elapsed * speed) * 65;
			} else if (axis === 'orbit') {
				elev = elevation + Math.sin(elapsed * speed * 0.5) * 12;
				dist = radius + Math.sin(elapsed * speed * 0.4) * 0.2;
			}

			setPannerPosition(source.pannerNode as PannerNode, azimuth, elev, dist);
		}, 50);

		this.rotationTimers.set(id, timer);
	}

	stopRotation(id: string) {
		const timer = this.rotationTimers.get(id);
		if (timer) {
			clearInterval(timer);
			this.rotationTimers.delete(id);
		}
	}

	stop(id: string) {
		this.stopRotation(id);
		const source = this.soundscapeSources.get(id);
		if (source) {
			source.stop();
			this.soundscapeSources.delete(id);
		}
		const binaural = this.binauralPairs.get(id);
		if (binaural) {
			binaural.stop();
			this.binauralPairs.delete(id);
		}
	}

	stopAll() {
		for (const id of [...this.soundscapeSources.keys()]) this.stop(id);
		for (const id of [...this.binauralPairs.keys()]) this.stop(id);
		for (const timer of this.rotationTimers.values()) clearInterval(timer);
		this.rotationTimers.clear();
	}

	setVolume(value: number) {
		this.volume = Math.min(1, Math.max(0, value));
		if (this.masterGain) this.masterGain.gain.value = this.volume;
	}

	get isPlaying() {
		return this.soundscapeSources.size > 0 || this.binauralPairs.size > 0;
	}

	get activeCount() {
		const topLevelSources = [...this.soundscapeSources.keys()].filter((id) => !id.endsWith(':left') && !id.endsWith(':right'));
		return topLevelSources.length + this.binauralPairs.size;
	}

	getWaveformData(): Float32Array | null {
		if (!this.analyserNode) return null;
		const data = new Float32Array(this.analyserNode.fftSize);
		this.analyserNode.getFloatTimeDomainData(data);
		return data;
	}

	getFrequencyData(): Uint8Array | null {
		if (!this.analyserNode) return null;
		const data = new Uint8Array(this.analyserNode.frequencyBinCount);
		this.analyserNode.getByteFrequencyData(data);
		return data;
	}
}

export const multichannelAudio = new MultichannelAudioEngine();
