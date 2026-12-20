// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shipped tonal processor sample-clock regression
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import test from "node:test";

const path = fileURLToPath(new URL("../public/tonal-worklet.js", import.meta.url));
const source = readFileSync(path, "utf8");

/** Execute the shipped processor with an explicit quantum clock and unchanged PCM algorithm. */
function processor(rate, options) {
  let Constructor;
  const context = createContext({ sampleRate: rate, currentFrame: 0,
    AudioWorkletProcessor: class { port = { onmessage: null }; },
    registerProcessor(name, type) { assert.equal(name, "fluctara-tonal-stream-v1"); Constructor = type; },
  });
  runInContext(source, context, { filename: path });
  const voice = new Constructor({ processorOptions: options });
  return {
    send(data) { voice.port.onmessage({ data }); },
    render(frame, count = 128, channels = 2) {
      context.currentFrame = frame;
      const output = Array.from({ length: channels }, () => new Float32Array(count));
      return { output, running: voice.process([], [output]) };
    },
  };
}

const config = { kind: "stereo-sine", leftHz: 220, rightHz: 230, pulseHz: 10,
  amplitude: 0.25, dutyCycle: 0.5, edgeSamples: 220 };
const phase = { leftRad: 0.4, rightRad: 1.1, pulseRad: 0.3 };

for (const component of ["leftRad", "rightRad", "pulseRad"]) {
  test(`refuses invalid ${component} before starting either output channel`, () => {
    for (const value of [NaN, Infinity, -Infinity, -0.01, 2 * Math.PI, "0", null]) {
      assert.throws(() => processor(48000, { config, initialPhase: { ...phase, [component]: value } }),
        /initial phase/, String(value));
    }
  });
}

test("omitted phases default to zero and a valid phase survives rearming", () => {
  const zero = processor(48000, { config });
  assert.equal(zero.render(0, 1).output[0][0], 0);
  const initialPhase = { leftRad: 2 * Math.PI - 0.01, rightRad: 0, pulseRad: 0 };
  const voice = processor(48000, { config, initialPhase });
  const first = voice.render(0).output;
  assert.ok(first.every(channel => channel.every(Number.isFinite)));
  assert.equal(first[0][0], Math.fround(Math.sin(initialPhase.leftRad) * config.amplitude));
  voice.send({ type: "arm", startFrame: 128 });
  assert.deepEqual(voice.render(128).output, first);
});

test("realtime tonal changes ramp frequency and gain without resetting the authored phase", () => {
  const rate = 48_000;
  const rampFrames = 576;
  const voice = processor(rate, { config, initialPhase: phase });
  const target = { type: "update", leftHz: 440, rightHz: 460, pulseHz: 12, amplitude: 0.5 };
  voice.send(target);
  const first = voice.render(0, rampFrames / 2).output;
  voice.send(target);
  const rest = voice.render(rampFrames / 2, rampFrames / 2 + 1).output;
  let leftPhase = phase.leftRad;
  let rightPhase = phase.rightRad;
  for (let frame = 0; frame <= rampFrames; frame++) {
    const fraction = Math.min(1, (frame + 1) / rampFrames);
    const gain = 0.25 + 0.25 * fraction;
    const firstHalf = frame < rampFrames / 2;
    const block = firstHalf ? first : rest;
    const localFrame = firstHalf ? frame : frame - rampFrames / 2;
    assert.ok(Math.abs(block[0][localFrame] - Math.sin(leftPhase) * gain) < 1e-7);
    assert.ok(Math.abs(block[1][localFrame] - Math.sin(rightPhase) * gain) < 1e-7);
    leftPhase += 2 * Math.PI * (220 + 220 * fraction) / rate;
    rightPhase += 2 * Math.PI * (230 + 230 * fraction) / rate;
  }
  voice.send({ type: "update", leftHz: NaN, rightHz: rate, pulseHz: -1, amplitude: 2 });
  const settled = voice.render(rampFrames + 1, 1).output;
  assert.ok(Math.abs(settled[0][0] - Math.sin(leftPhase) * 0.5) < 1e-7);
  assert.ok(Math.abs(settled[1][0] - Math.sin(rightPhase) * 0.5) < 1e-7);
});

for (const rate of [44100, 48000]) {
  test(`late and discontinuous tonal quanta retain authored phase at ${rate} Hz`, () => {
    const start = 192, voice = processor(rate, { config, initialPhase: phase, startFrame: start });
    const waiting = voice.render(0);
    assert.ok(waiting.output.every(channel => channel.every(value => value === 0)));
    for (const frame of [128, 12345, 12473, 15000]) {
      const { output } = voice.render(frame);
      for (let index = 0; index < output[0].length; index++) {
        const elapsed = frame + index - start;
        const expected = elapsed < 0 ? [0, 0] : [
          Math.sin(phase.leftRad + 2 * Math.PI * config.leftHz * elapsed / rate) * config.amplitude,
          Math.sin(phase.rightRad + 2 * Math.PI * config.rightHz * elapsed / rate) * config.amplitude,
        ];
        for (let channel = 0; channel < 2; channel++) assert.ok(Math.abs(output[channel][index] - expected[channel]) < 1e-7);
      }
    }
    voice.send({ type: "arm", startFrame: 18000 });
    assert.ok(voice.render(17900, 100).output[0].every(value => value === 0));
    const restarted = voice.render(18500, 1, 3).output;
    assert.ok(Math.abs(restarted[0][0] - Math.sin(phase.leftRad + 2 * Math.PI * 220 * 500 / rate) * 0.25) < 1e-7);
    assert.ok(Math.abs(restarted[2][0] - (restarted[0][0] + restarted[1][0]) / 2) < 1e-7);
    voice.send({ type: "reset" });
    const reset = voice.render(18500, 1).output;
    assert.ok(Math.abs(reset[0][0] - Math.sin(phase.leftRad) * 0.25) < 1e-7);
    voice.send({ type: "stop" }); assert.equal(voice.render(19000).running, false);
  });
}

test("late isochronic onset uses the authored pulse phase, including the silent half-cycle", () => {
  const voice = processor(48000, { config: { ...config, kind: "isochronic", pulseHz: 100 }, startFrame: 128 });
  const silent = voice.render(128 + 360, 80).output;
  assert.ok(silent.every(channel => channel.every(value => value === 0)));
  const audible = voice.render(128 + 500, 128).output;
  assert.ok(audible[0].some(value => Math.abs(value) > 0.2));
});

test("zero-edge isochronic voices hold their duty plateau after a late start", () => {
  const voice = processor(48000, { config: { ...config, kind: "isochronic", edgeSamples: 0, pulseHz: 1.6 }, startFrame: 128 });
  const audible = voice.render(4096, 1).output;
  assert.ok(Math.abs(audible[0][0] - Math.sin(2 * Math.PI * 220 * (4096 - 128) / 48000) * 0.25) < 1e-7);
});

test("monaural worklet branch sums symmetric carriers identically on L, R, and folddown channels", () => {
  const rate = 48000;
  const monConfig = {
    kind: "monaural",
    leftHz: 215,
    rightHz: 225,
    pulseHz: 0,
    amplitude: 0.8,
  };
  const start = 128;
  const voice = processor(rate, { config: monConfig, initialPhase: { leftRad: 0, rightRad: 0, pulseRad: 0 }, startFrame: start });
  const { output } = voice.render(start, 256, 3);
  for (let i = 0; i < 256; i++) {
    const t = i / rate;
    const expected = 0.5 * 0.8 * (Math.sin(2 * Math.PI * 215 * t) + Math.sin(2 * Math.PI * 225 * t));
    assert.equal(output[0][i], output[1][i]);
    assert.equal(output[2][i], output[0][i]);
    assert.ok(Math.abs(output[0][i] - expected) < 1e-6);
  }
});

test("spatial_am worklet branch applies exact phase-offset raised-cosine envelopes across L and R", () => {
  const rate = 48000;
  const depth = 0.75;
  const offset = Math.PI / 2;
  const amConfig = {
    kind: "spatial_am",
    leftHz: 220,
    rightHz: 220,
    pulseHz: 8,
    amplitude: 0.5,
    modulationDepth: depth,
    interauralPhaseOffsetRad: offset,
  };
  const start = 64;
  const voice = processor(rate, { config: amConfig, initialPhase: { leftRad: 0.3, rightRad: 0.3, pulseRad: 0 }, startFrame: start });
  const { output } = voice.render(start + 128, 256, 2);
  let maxLrDiff = 0;
  for (let i = 0; i < 256; i++) {
    const elapsed = 128 + i;
    const carrier = Math.sin(0.3 + (2 * Math.PI * 220 * elapsed) / rate) * 0.5;
    const modPhase = (2 * Math.PI * 8 * elapsed) / rate;
    const envL = (1 - depth) + depth * 0.5 * (1 + Math.cos(modPhase));
    const envR = (1 - depth) + depth * 0.5 * (1 + Math.cos(modPhase + offset));
    assert.ok(Math.abs(output[0][i] - carrier * envL) < 1e-6);
    assert.ok(Math.abs(output[1][i] - carrier * envR) < 1e-6);
    maxLrDiff = Math.max(maxLrDiff, Math.abs(output[0][i] - output[1][i]));
  }
  assert.ok(maxLrDiff > 0.05, "non-zero interaural phase offset must separate L and R envelopes");
});

/** Largest absolute sample across the channels of one rendered block. */
function peak(output) {
  return Math.max(...output.map((channel) => Math.max(...channel.map(Math.abs))));
}

test("a voice configured outside the audible band stays silent until both tones are in band", () => {
  for (const [rate, override] of [
    [48_000, { leftHz: 25_000 }],
    [44_100, { rightHz: 19_900 }],
    [48_000, { leftHz: 12 }],
    [48_000, { rightHz: Number.NaN }],
  ]) {
    const voice = processor(rate, { config: { ...config, ...override }, initialPhase: phase });
    assert.equal(peak(voice.render(0).output), 0, JSON.stringify(override));
    voice.send({ type: "update", amplitude: 0.5 });
    assert.equal(peak(voice.render(128, 1024).output), 0, "an amplitude update alone cannot unmute it");
    // Valid tones for both oscillators make the voice audible at the requested level.
    voice.send({ type: "update", leftHz: 220, rightHz: 230 });
    voice.render(1152, 1024);
    const resumed = peak(voice.render(2176, 4800).output);
    assert.ok(resumed > 0.49 && resumed <= 0.5 + 1e-7, `${JSON.stringify(override)} ${resumed}`);
  }
});

test("tone updates outside [20 Hz, min(20 kHz, 0.45 fs)] are ignored", () => {
  const rate = 48_000;
  const voice = processor(rate, { config, initialPhase: phase });
  const reference = processor(rate, { config, initialPhase: phase });
  // 20.5 kHz is below Nyquist at 48 kHz, so it used to be accepted; 10 Hz is below hearing.
  voice.send({ type: "update", leftHz: 20_500, rightHz: 10 });
  assert.deepEqual(voice.render(0, 1024).output, reference.render(0, 1024).output);
  // The ceiling itself is accepted: min(20 kHz, 0.45 x 44.1 kHz) = 19,845 Hz.
  const low = processor(44_100, { config, initialPhase: phase });
  const lowReference = processor(44_100, { config, initialPhase: phase });
  low.send({ type: "update", leftHz: 19_845 });
  assert.notDeepEqual(low.render(0, 1024).output, lowReference.render(0, 1024).output);
});

test("the amplitude is held at -1 dBFS in the configuration and in updates", () => {
  const ceiling = 10 ** (-1 / 20);
  const loud = processor(48_000, { config: { ...config, amplitude: 1 }, initialPhase: phase });
  const loudPeak = peak(loud.render(0, 4800).output);
  assert.ok(loudPeak <= ceiling + 1e-7 && loudPeak > ceiling - 1e-3, `${loudPeak}`);
  const quiet = processor(48_000, { config, initialPhase: phase });
  quiet.send({ type: "update", amplitude: 1 });
  quiet.render(0, 1024);
  const raisedPeak = peak(quiet.render(1024, 4800).output);
  assert.ok(raisedPeak <= ceiling + 1e-7 && raisedPeak > ceiling - 1e-3, `${raisedPeak}`);
});

/** The expected PCM of one oscillator that starts on `hz` while its gain ramps 0 → 0.25 over 12 ms. */
function recoveredChannel(startPhase, hz, frames, rate = 48_000) {
  const ramp = Math.round(0.012 * rate);
  return Array.from({ length: frames }, (_, k) =>
    Math.sin(startPhase + (2 * Math.PI * hz * k) / rate) * (k + 1 >= ramp ? 0.25 : (0.25 * (k + 1)) / ramp));
}

test("a recovered voice starts both oscillators on their legal tone, never sweeping up from 0 Hz", () => {
  const voice = processor(48_000, { config: { ...config, leftHz: 25_000, rightHz: Number.NaN }, initialPhase: phase });
  voice.send({ type: "update", leftHz: 20, rightHz: 20 });
  const { output } = voice.render(0, 640);
  const left = recoveredChannel(phase.leftRad, 20, 640);
  const right = recoveredChannel(phase.rightRad, 20, 640);
  for (let k = 0; k < 640; k++) {
    assert.ok(Math.abs(output[0][k] - left[k]) < 1e-6, `left frame ${k}`);
    assert.ok(Math.abs(output[1][k] - right[k]) < 1e-6, `right frame ${k}`);
  }
});

test("staggered recovery stays silent until the second oscillator is legal, then starts on its tone", () => {
  const voice = processor(48_000, { config: { ...config, leftHz: 25_000, rightHz: Number.NaN }, initialPhase: phase });
  voice.send({ type: "update", leftHz: 20 });
  assert.equal(peak(voice.render(0, 1024).output), 0, "one legal oscillator is not enough");
  voice.send({ type: "update", rightHz: 20 });
  const { output } = voice.render(1024, 640);
  // The left oscillator ran at 20 Hz through the silent block; the right one was still at rest.
  const left = recoveredChannel(phase.leftRad + (2 * Math.PI * 20 * 1024) / 48_000, 20, 640);
  const right = recoveredChannel(phase.rightRad, 20, 640);
  for (let k = 0; k < 640; k++) {
    assert.ok(Math.abs(output[0][k] - left[k]) < 1e-6, `left frame ${k}`);
    assert.ok(Math.abs(output[1][k] - right[k]) < 1e-6, `right frame ${k}`);
  }
});

for (const rate of [44100, 48000]) {
  const ramp = Math.round(rate * 0.012);
  for (const [kind, target] of [
    ["stereo-sine", { amplitude: 0 }],
    ["monaural", { leftHz: 330, rightHz: 340 }],
    ["isochronic", { pulseHz: 43, amplitude: 0.6 }],
    ["spatial_am", { leftHz: 180, rightHz: 510, pulseHz: 57, amplitude: 0.1 }],
  ]) {
    test(`${kind} update advances through missed frames at ${rate} Hz`, () => {
      const options = { config: { ...config, kind, modulationDepth: 0.9, interauralPhaseOffsetRad: 1 },
        initialPhase: phase };
      for (const gap of [73, ramp - 128, 768]) {
        const reference = processor(rate, options);
        const resumed = processor(rate, options);
        for (const voice of [reference, resumed]) {
          voice.render(0);
          voice.send({ type: "update", ...target });
          voice.render(128);
        }
        reference.render(256, gap);
        const expected = reference.render(256 + gap, ramp).output;
        const actual = resumed.render(256 + gap, ramp).output;
        for (const [channel, samples] of actual.entries()) {
          for (const [index, sample] of samples.entries()) {
            assert.ok(Math.abs(sample - expected[channel][index]) < 1e-7,
              `gap ${gap}, channel ${channel}, sample ${index}`);
          }
          if (target.amplitude === 0 && gap >= ramp - 128) {
            assert.ok(samples.every(sample => sample === 0));
          }
        }
      }
    });
  }
}

test("a long gap settles a pending mute before the next sample", () => {
  const voice = processor(48000, { config, initialPhase: phase });
  voice.render(0);
  voice.send({ type: "update", amplitude: 0 });
  assert.ok(voice.render(48000 * 3600).output.every(channel => channel.every(sample => sample === 0)));
});
