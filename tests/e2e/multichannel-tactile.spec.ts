// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real-Chromium OfflineAudioContext (4-ch & 6-ch) discrete multichannel PCM isolation tests
import { resolve } from "node:path";
import { build } from "esbuild";
import { expect, test, type Page } from "@playwright/test";
import { GENERATORS } from "../../src/lib/generators";

let productionBundle = "";

test.beforeAll(async () => {
  const root = resolve(process.cwd());
  const built = await build({
    stdin: {
      contents: `
        export { buildDiscreteMultichannelOutput } from "./src/lib/audio-graph";
        export {
          attachDiscreteMultichannelTactileStem,
          createTactileDoseLimiter,
          EMPTY_TACTILE_SCREEN,
          getTactileTransducerProfile,
          TACTILE_CEILING_GAIN,
        } from "./src/lib/tactile-stem";
        export { MULTICHANNEL_ROUTE_VERSION, discreteMultichannelRouteReceipt } from "./src/lib/channel-route";
      `,
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "iife",
    globalName: "FluctaraMultichannel",
    // Playwright runs an init script inside a function, where the IIFE's `var` stays local.
    footer: { js: "globalThis.FluctaraMultichannel = FluctaraMultichannel;" },
    platform: "browser",
    target: "es2022",
  });
  productionBundle = built.outputFiles[0].text;
});

/**
 * Open an exported page with the production multichannel bundle on `window`.
 *
 * The bundle goes in as an init script, which the browser runs before the page's own
 * scripts. The app's Trusted Types default policy refuses script text inserted into the DOM,
 * and it must keep refusing it, so `addScriptTag({ content })` cannot be used.
 */
async function loadProductionBundle(page: Page): Promise<void> {
  await page.addInitScript({ content: productionBundle });
  await page.goto("/plans/");
}

interface ChannelMeasurement {
  readonly maxDiffL: number;
  readonly maxDiffR: number;
  readonly tactileRmsL: number;
  readonly tactileRmsR: number;
  readonly tactilePeak: number;
  readonly ceilingGain: number;
  readonly unusedMaxAbs: number;
}

test("4-channel OfflineAudioContext preserves bit-exact dichotic headphone PCM with zero tactile bleed and bounded -12 dBFS tactile output", async ({
  page,
}) => {
  await loadProductionBundle(page);

  const metrics = await page.evaluate(async (): Promise<ChannelMeasurement> => {
    const api = (window as unknown as { FluctaraMultichannel: Record<string, unknown> })
      .FluctaraMultichannel;
    const buildDiscrete = api.buildDiscreteMultichannelOutput as (
      ctx: BaseAudioContext,
      l: AudioNode,
      r: AudioNode,
      route: Record<string, unknown>,
    ) => { merger: ChannelMergerNode };
    const attachTactile = api.attachDiscreteMultichannelTactileStem as (
      opts: Record<string, unknown>,
    ) => { stop: () => Promise<void> };
    const createLimiter = api.createTactileDoseLimiter as (
      ctx: BaseAudioContext,
      profile: unknown,
      env?: unknown,
      limits?: unknown,
    ) => Promise<unknown>;
    const profileOf = api.getTactileTransducerProfile as (id: string) => unknown;
    const ceilingGain = api.TACTILE_CEILING_GAIN as number;
    const version = api.MULTICHANNEL_ROUTE_VERSION as string;

    document.documentElement.dataset.reduceMotion = "true";
    document.documentElement.dataset.tactileOutput = "on";

    const sampleRate = 48_000;
    const frames = 12_000; // 250 ms

    // Reference stereo-only OfflineAudioContext (dichotic 200 Hz L, 210 Hz R, zero tactile).
    const refCtx = new OfflineAudioContext(2, frames, sampleRate);
    refCtx.destination.channelCountMode = "explicit";
    refCtx.destination.channelInterpretation = "discrete";
    const refL = refCtx.createOscillator();
    const refR = refCtx.createOscillator();
    refL.frequency.value = 200;
    refR.frequency.value = 210;
    const refGainL = refCtx.createGain();
    const refGainR = refCtx.createGain();
    refGainL.gain.value = 0.4;
    refGainR.gain.value = 0.4;
    const refMerger = refCtx.createChannelMerger(2);
    refMerger.channelCountMode = "explicit";
    refMerger.channelInterpretation = "discrete";
    refL.connect(refGainL).connect(refMerger, 0, 0);
    refR.connect(refGainR).connect(refMerger, 0, 1);
    refMerger.connect(refCtx.destination);
    refL.start(0);
    refR.start(0);
    const refBuf = await refCtx.startRendering();

    // Production 4-channel discrete graph: headphones on [0, 1], 40 Hz tactile on [2, 3].
    const ctx4 = new OfflineAudioContext(4, frames, sampleRate);
    const oscL = ctx4.createOscillator();
    const oscR = ctx4.createOscillator();
    oscL.frequency.value = 200;
    oscR.frequency.value = 210;
    const gL = ctx4.createGain();
    const gR = ctx4.createGain();
    gL.gain.value = 0.4;
    gR.gain.value = 0.4;
    oscL.connect(gL);
    oscR.connect(gR);

    const route = {
      version,
      totalChannels: 4,
      headphoneChannels: [0, 1],
      tactileChannels: [2, 3],
      pan: 0,
    };
    const discreteOut = buildDiscrete(ctx4, gL, gR, route);
    attachTactile({
      doseLimiter: await createLimiter(ctx4, profileOf("generic_bounded_25_80hz")),
      context: ctx4,
      merger: discreteOut.merger,
      route,
      screen: {
        noPacemakerOrImplant: true,
        noAcuteThrombosis: true,
        notPregnant: true,
        intactContactSkin: true,
      },
      rhythm: { kind: "steady", rhythmHz: 40 },
      level: 1.0,
    });
    oscL.start(0);
    oscR.start(0);
    const buf4 = await ctx4.startRendering();

    const ref0 = refBuf.getChannelData(0);
    const ref1 = refBuf.getChannelData(1);
    const ch0 = buf4.getChannelData(0);
    const ch1 = buf4.getChannelData(1);
    const ch2 = buf4.getChannelData(2);
    const ch3 = buf4.getChannelData(3);

    let maxDiffL = 0;
    let maxDiffR = 0;
    let sumSq2 = 0;
    let sumSq3 = 0;
    let peak = 0;
    for (let i = 0; i < frames; i++) {
      maxDiffL = Math.max(maxDiffL, Math.abs(ch0[i] - ref0[i]));
      maxDiffR = Math.max(maxDiffR, Math.abs(ch1[i] - ref1[i]));
      sumSq2 += ch2[i] * ch2[i];
      sumSq3 += ch3[i] * ch3[i];
      peak = Math.max(peak, Math.abs(ch2[i]), Math.abs(ch3[i]));
    }
    return {
      maxDiffL,
      maxDiffR,
      tactileRmsL: Math.sqrt(sumSq2 / frames),
      tactileRmsR: Math.sqrt(sumSq3 / frames),
      tactilePeak: peak,
      ceilingGain,
      unusedMaxAbs: 0,
    };
  });

  // Zero cross-bleed from 40 Hz tactile stem into dichotic headphone channels 1/2 (bit-exact PCM!).
  expect(metrics.maxDiffL).toBe(0);
  expect(metrics.maxDiffR).toBe(0);
  // Active 40 Hz tactile energy even while reduced motion is enabled (independent tactile axis!).
  expect(metrics.tactileRmsL).toBeGreaterThan(0.05);
  expect(metrics.tactileRmsR).toBeGreaterThan(0.05);
  // Hard -12 dBFS excursion ceiling strictly enforced.
  expect(metrics.tactilePeak).toBeLessThanOrEqual(metrics.ceilingGain + 1e-6);
});

test("6-channel OfflineAudioContext isolates headphones [0,1], leaves unused [2,3] silent, routes tactile to [4,5], and enforces tactile-off & screen gates", async ({
  page,
}) => {
  await loadProductionBundle(page);

  const result = await page.evaluate(async () => {
    const api = (window as unknown as { FluctaraMultichannel: Record<string, unknown> })
      .FluctaraMultichannel;
    const buildDiscrete = api.buildDiscreteMultichannelOutput as (
      ctx: BaseAudioContext,
      l: AudioNode,
      r: AudioNode,
      route: Record<string, unknown>,
    ) => { merger: ChannelMergerNode };
    const attachTactile = api.attachDiscreteMultichannelTactileStem as (
      opts: Record<string, unknown>,
    ) => { stop: () => Promise<void> };
    const createLimiter = api.createTactileDoseLimiter as (
      ctx: BaseAudioContext,
      profile: unknown,
      env?: unknown,
      limits?: unknown,
    ) => Promise<unknown>;
    const profileOf = api.getTactileTransducerProfile as (id: string) => unknown;
    const emptyScreen = api.EMPTY_TACTILE_SCREEN as Record<string, boolean>;
    const ceilingGain = api.TACTILE_CEILING_GAIN as number;
    const version = api.MULTICHANNEL_ROUTE_VERSION as string;

    const sampleRate = 48_000;
    const frames = 12_000;

    // 1. 6-channel active tactile on [4, 5], headphones on [0, 1], unused [2, 3].
    document.documentElement.dataset.tactileOutput = "on";
    const ctx6 = new OfflineAudioContext(6, frames, sampleRate);
    const oscL = ctx6.createOscillator();
    const oscR = ctx6.createOscillator();
    oscL.frequency.value = 180;
    oscR.frequency.value = 186;
    const route = {
      version,
      totalChannels: 6,
      headphoneChannels: [0, 1],
      tactileChannels: [4, 5],
      pan: 0,
    };
    const out6 = buildDiscrete(ctx6, oscL, oscR, route);

    // Contraindication gate must refuse incomplete screen before attaching any oscillator.
    let screenRefused = false;
    try {
      attachTactile({
        context: ctx6,
        merger: out6.merger,
        route,
        screen: emptyScreen,
        rhythm: { kind: "steady", rhythmHz: 50 },
      });
    } catch {
      screenRefused = true;
    }

    attachTactile({
      doseLimiter: await createLimiter(ctx6, profileOf("generic_bounded_25_80hz")),
      context: ctx6,
      merger: out6.merger,
      route,
      screen: {
        noPacemakerOrImplant: true,
        noAcuteThrombosis: true,
        notPregnant: true,
        intactContactSkin: true,
      },
      rhythm: { kind: "steady", rhythmHz: 50 },
      level: 0.9,
    });
    oscL.start(0);
    oscR.start(0);
    const buf6 = await ctx6.startRendering();

    const ch2 = buf6.getChannelData(2);
    const ch3 = buf6.getChannelData(3);
    const ch4 = buf6.getChannelData(4);
    const ch5 = buf6.getChannelData(5);
    let unusedMaxAbs = 0;
    let sumSq4 = 0;
    let peak45 = 0;
    for (let i = 0; i < frames; i++) {
      unusedMaxAbs = Math.max(unusedMaxAbs, Math.abs(ch2[i]), Math.abs(ch3[i]));
      sumSq4 += ch4[i] * ch4[i];
      peak45 = Math.max(peak45, Math.abs(ch4[i]), Math.abs(ch5[i]));
    }

    // 2. Switching data-tactile-output="off" silences channels [4, 5] completely while headphones remain active.
    document.documentElement.dataset.tactileOutput = "off";
    const ctxOff = new OfflineAudioContext(6, frames, sampleRate);
    const oL2 = ctxOff.createOscillator();
    const oR2 = ctxOff.createOscillator();
    oL2.frequency.value = 180;
    oR2.frequency.value = 186;
    const outOff = buildDiscrete(ctxOff, oL2, oR2, route);
    attachTactile({
      doseLimiter: await createLimiter(ctxOff, profileOf("generic_bounded_25_80hz")),
      context: ctxOff,
      merger: outOff.merger,
      route,
      screen: {
        noPacemakerOrImplant: true,
        noAcuteThrombosis: true,
        notPregnant: true,
        intactContactSkin: true,
      },
      rhythm: { kind: "steady", rhythmHz: 50 },
      level: 0.9,
    });
    oL2.start(0);
    oR2.start(0);
    const bufOff = await ctxOff.startRendering();
    let mutedTactileMax = 0;
    let activeHeadphoneMax = 0;
    const off0 = bufOff.getChannelData(0);
    const off4 = bufOff.getChannelData(4);
    const off5 = bufOff.getChannelData(5);
    for (let i = 0; i < frames; i++) {
      activeHeadphoneMax = Math.max(activeHeadphoneMax, Math.abs(off0[i]));
      mutedTactileMax = Math.max(mutedTactileMax, Math.abs(off4[i]), Math.abs(off5[i]));
    }

    return {
      screenRefused,
      unusedMaxAbs,
      tactileRms4: Math.sqrt(sumSq4 / frames),
      peak45,
      ceilingGain,
      mutedTactileMax,
      activeHeadphoneMax,
    };
  });

  expect(result.screenRefused).toBe(true);
  expect(result.unusedMaxAbs).toBe(0);
  expect(result.tactileRms4).toBeGreaterThan(0.05);
  expect(result.peak45).toBeLessThanOrEqual(result.ceilingGain + 1e-6);
  expect(result.mutedTactileMax).toBe(0);
  expect(result.activeHeadphoneMax).toBeGreaterThan(0.5);
});
/** Generate a valid stereo WAV buffer matching exact requested sample rate, bit depth, and duration. */
function makeStereoWav(sampleRate = 8000, bitDepth = 16, durationS = 1): Buffer {
  const numChannels = 2;
  const bytesPerSample = bitDepth / 8;
  const align = numChannels * bytesPerSample;
  const numFrames = Math.max(1, Math.round(sampleRate * durationS));
  const dataBytes = numFrames * align;
  const encoding = bitDepth === 32 ? 3 : 1;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(encoding, 20);
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * align, 28);
  buf.writeUInt16LE(align, 32);
  buf.writeUInt16LE(bitDepth, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < numFrames; i++) {
    const sec = i / sampleRate;
    const lv = 0.25 * Math.sin(2 * Math.PI * 200 * sec);
    const rv = 0.25 * Math.sin(2 * Math.PI * 210 * sec);
    const base = 44 + i * align;
    if (bitDepth === 32) {
      buf.writeFloatLE(lv, base);
      buf.writeFloatLE(rv, base + 4);
    } else if (bitDepth === 24) {
      const li = Math.round(lv * 8388607);
      const ri = Math.round(rv * 8388607);
      buf.writeIntLE(li, base, 3);
      buf.writeIntLE(ri, base + 3, 3);
    } else {
      buf.writeInt16LE(Math.round(lv * 32767), base);
      buf.writeInt16LE(Math.round(rv * 32767), base + 2);
    }
  }
  return buf;
}

const MINIMAL_STEREO_WAV = makeStereoWav(8000, 16, 15);

function studioGeneratorsSchema(): Record<string, unknown> {
  const generators: Record<string, { properties: Record<string, unknown> }> = {};
  for (const gen of GENERATORS) {
    const properties: Record<string, unknown> = {
      duration_s: { type: "number", minimum: 0.5, maximum: 3600 },
      sample_rate: { type: "integer", enum: [44100, 48000, 96000] },
      bit_depth: { type: "integer", enum: [16, 24, 32] },
    };
    for (const param of gen.params) {
      if (param.kind === "select") {
        properties[param.key] = {
          type: "string",
          enum: [...(param.options ?? [])],
        };
      } else {
        properties[param.key] = {
          type: "number",
          minimum: param.min ?? 0,
          maximum: param.max ?? 20000,
        };
      }
    }
    generators[gen.endpoint] = { properties };
  }
  return { schema_version: "audio-generators.v1", generators };
}

test("4-channel OfflineAudioContext renders non-zero route.pan matching discreteMultichannelRouteReceipt exactly", async ({
  page,
}) => {
  await loadProductionBundle(page);

  const checks = await page.evaluate(async () => {
    const api = (window as unknown as { FluctaraMultichannel: Record<string, unknown> })
      .FluctaraMultichannel;
    const buildDiscrete = api.buildDiscreteMultichannelOutput as (
      ctx: BaseAudioContext,
      l: AudioNode,
      r: AudioNode,
      route: Record<string, unknown>,
    ) => { merger: ChannelMergerNode; disconnect: () => void };
    const makeReceipt = api.discreteMultichannelRouteReceipt as (
      route: Record<string, unknown>,
      maxCh: number,
      epoch: number,
      frame: number | null,
    ) => {
      evidenceBasis: string;
      headphoneBalanceGains: [number, number];
      waveformProbe: { input: [number, number, number, number]; output: number[] };
    };
    const version = api.MULTICHANNEL_ROUTE_VERSION as string;

    const results = [];
    for (const pan of [0.6, -0.6]) {
      const route = {
        version,
        totalChannels: 4,
        headphoneChannels: [0, 1],
        tactileChannels: [2, 3],
        pan,
      };
      const receipt = makeReceipt(route, 4, 1, 0);
      const ctx = new OfflineAudioContext(4, 256, 48000);
      const leftSrc = ctx.createConstantSource();
      const rightSrc = ctx.createConstantSource();
      leftSrc.offset.value = 0.25;
      rightSrc.offset.value = -0.5;
      buildDiscrete(ctx, leftSrc, rightSrc, route);
      leftSrc.start(0);
      rightSrc.start(0);
      const rendered = await ctx.startRendering();
      const mid = 128;
      const actual = [
        rendered.getChannelData(0)[mid],
        rendered.getChannelData(1)[mid],
        rendered.getChannelData(2)[mid],
        rendered.getChannelData(3)[mid],
      ];
      results.push({
        pan,
        evidenceBasis: receipt.evidenceBasis,
        predictedHeadphone: [receipt.waveformProbe.output[0], receipt.waveformProbe.output[1]],
        actual,
      });
    }
    return results;
  });

  for (const item of checks) {
    expect(item.evidenceBasis).toBe("predicted_route_matrix");
    expect(Math.abs(item.actual[0] - item.predictedHeadphone[0])).toBeLessThan(1e-5);
    expect(Math.abs(item.actual[1] - item.predictedHeadphone[1])).toBeLessThan(1e-5);
    expect(item.actual[2]).toBe(0);
    expect(item.actual[3]).toBe(0);
  }
});

test("real authenticated 4-page discrete multichannel routing and deferred secondary-sink cancellation across Plans, Closed loop, Session, and Studio", async ({
  page,
}) => {
  // Expose a 6-channel hardware destination capability and concrete secondary sink at the browser boundary
  // while keeping real Chromium AudioContext DSP and oscillators intact.
  await page.addInitScript(() => {
    const destProto = AudioDestinationNode.prototype;
    const nativeMaxDesc = Object.getOwnPropertyDescriptor(destProto, "maxChannelCount");
    const nativeCountDesc = Object.getOwnPropertyDescriptor(AudioNode.prototype, "channelCount");
    const virtualChannelCount = new WeakMap<AudioDestinationNode, number>();
    Object.defineProperty(destProto, "maxChannelCount", {
      configurable: true,
      get() {
        return 6;
      },
    });
    Object.defineProperty(destProto, "channelCount", {
      configurable: true,
      get(this: AudioDestinationNode) {
        return virtualChannelCount.get(this) ?? (nativeCountDesc?.get?.call(this) ?? 2);
      },
      set(this: AudioDestinationNode, value: number) {
        const hwMax = nativeMaxDesc?.get ? Number(nativeMaxDesc.get.call(this)) : 2;
        virtualChannelCount.set(this, value);
        if (nativeCountDesc?.set) {
          nativeCountDesc.set.call(this, Math.min(value, Math.max(1, hwMax)));
        }
      },
    });
    const observedContexts: AudioContext[] = [];
    const NativeAudioContext = window.AudioContext;
    let deferNextSinkId = false;
    let resolveDeferredSink: (() => void) | null = null;
    let secondaryOscillatorsCreated = 0;
    let discreteMergersCreated = 0;

    class TrackedAudioContext extends NativeAudioContext {
      __isDeferredSecondary = false;
      constructor(options?: AudioContextOptions) {
        super(options);
        observedContexts.push(this);
      }
      override createOscillator(): OscillatorNode {
        if (this.__isDeferredSecondary) {
          secondaryOscillatorsCreated += 1;
        }
        return super.createOscillator();
      }
      override createChannelMerger(numberOfInputs?: number): ChannelMergerNode {
        if ((numberOfInputs ?? 6) >= 4) {
          discreteMergersCreated += 1;
        }
        return super.createChannelMerger(numberOfInputs);
      }
    }

    (TrackedAudioContext.prototype as unknown as { setSinkId: (id: string) => Promise<void> }).setSinkId =
      function (this: TrackedAudioContext) {
        if (deferNextSinkId) {
          deferNextSinkId = false;
          this.__isDeferredSecondary = true;
          return new Promise<void>((resolve) => {
            resolveDeferredSink = resolve;
          });
        }
        return Promise.resolve();
      };

    window.AudioContext = TrackedAudioContext as unknown as typeof AudioContext;

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        enumerateDevices: async () => [
          {
            kind: "audiooutput",
            deviceId: "transducer-e2e-1",
            label: "Vibroacoustic Transducer A",
            groupId: "g-1",
            toJSON() {
              return this;
            },
          },
        ],
        selectAudioOutput: async () => ({
          kind: "audiooutput",
          deviceId: "transducer-e2e-2",
          label: "Vibroacoustic Transducer B",
          groupId: "g-2",
          toJSON() {
            return this;
          },
        }),
        addEventListener() {},
        removeEventListener() {},
      },
    });

    (window as unknown as { __multichannelProbe: unknown }).__multichannelProbe = {
      resetContexts() {
        observedContexts.length = 0;
        secondaryOscillatorsCreated = 0;
        discreteMergersCreated = 0;
      },
      discreteMergersCreated: () => discreteMergersCreated,
      armDeferredSinkId() {
        deferNextSinkId = true;
        secondaryOscillatorsCreated = 0;
        resolveDeferredSink = null;
      },
      releaseDeferredSinkId() {
        if (resolveDeferredSink) {
          const fn = resolveDeferredSink;
          resolveDeferredSink = null;
          fn();
          return true;
        }
        return false;
      },
      secondaryOscillatorsCreated: () => secondaryOscillatorsCreated,
      discreteContextSummary: () =>
        observedContexts.map((ctx) => ({
          state: ctx.state,
          channelCount: ctx.destination.channelCount,
          channelInterpretation: ctx.destination.channelInterpretation,
          channelCountMode: ctx.destination.channelCountMode,
        })),
    };

    // Mock WebSocket for /closedloop server-macro demonstration loop
    const NativeWs = window.WebSocket;
    class MockClosedLoopWs extends EventTarget {
      readyState = 0;
      onopen: ((ev: Event) => void) | null = null;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: ((ev: Event) => void) | null = null;
      onclose: ((ev: CloseEvent) => void) | null = null;
      constructor(url: string) {
        super();
        if (!url.includes("/closedloop")) {
          return new NativeWs(url) as unknown as MockClosedLoopWs;
        }
        setTimeout(() => {
          this.readyState = 1;
          this.onopen?.(new Event("open"));
        }, 20);
      }
      send() {}
      close() {
        this.readyState = 3;
        this.onclose?.(new CloseEvent("close"));
      }
    }
    window.WebSocket = MockClosedLoopWs as unknown as typeof WebSocket;
  });

  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (url.includes("/api/v1/auth/me")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "u-multichannel-e2e",
          email: "multichannel@example.com",
          display_name: "Multichannel Tester",
          tier: "standard",
          tier_status: "active",
          email_verified: true,
        }),
      });
      return;
    }
    if (url.includes("/api/v1/membership/listening/admissions") && method === "POST") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ admission_id: "adm-e2e-1", status: "admitted" }),
      });
      return;
    }
    if (url.includes("/api/v1/membership/listening")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          tier: "standard",
          policy: {
            offline_allowed: true,
            max_duration_s: 3600,
            valid_until: null,
            concurrent_streams: 2,
          },
          remaining_s: 3600,
        }),
      });
      return;
    }
    if (url.includes("/api/v1/protocols/stream") || url.includes("/api/v1/stream/file")) {
      await route.fulfill({
        status: 200,
        contentType: "audio/wav",
        body: MINIMAL_STEREO_WAV,
      });
      return;
    }
    if (url.includes("/api/v1/stream/activate")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          admission_id: "adm-stream-1",
          url: "/api/v1/stream/file?token=tok-e2e",
        }),
      });
      return;
    }
    if (url.includes("/api/v1/stream/token") || url.includes("/stream-token")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          token: "tok-e2e",
          url: "/api/v1/stream/file?token=tok-e2e",
          expires_in: 600,
        }),
      });
      return;
    }
    if (url.includes("/api/v1/protocols") && method === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          total: 1,
          protocols: [
            {
              id: "focus-alpha",
              name: "Alpha Focus",
              description: "10 Hz binaural focus protocol",
              category: "cognitive",
              total_duration_minutes: 10,
              phases: [
                {
                  name: "Alpha lock",
                  duration_minutes: 10,
                  waveform: "binaural",
                  volume: 0.4,
                  frequencies: { carrier_hz: 200, beat_hz: 10 },
                },
              ],
            },
          ],
        }),
      });
      return;
    }
    if (url.includes("/api/v1/audio/generators") && method === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(studioGeneratorsSchema()),
      });
      return;
    }
    if (url.includes("/api/v1/audio/") && method === "POST") {
      const payload = (route.request().postDataJSON() ?? {}) as {
        sample_rate?: number;
        bit_depth?: number;
        duration_s?: number;
      };
      const wav = makeStereoWav(
        Number(payload.sample_rate) || 44100,
        Number(payload.bit_depth) || 16,
        Number(payload.duration_s) || 12,
      );
      await route.fulfill({
        status: 200,
        contentType: "audio/wav",
        body: wav,
      });
      return;
    }
    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ detail: "not found" }),
    });
  });

  // 1. /plans: live discrete multichannel activation + deferred secondary-sink cancellation on parent Stop
  await page.goto("/plans", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Start session" }).click();
  const plansDiscreteBtn = page.getByRole("button", { name: /Discrete multichannel \(6 ch\)/i });
  await plansDiscreteBtn.waitFor({ state: "visible", timeout: 10000 });
  await plansDiscreteBtn.click();

  const plansStartTactile = page.getByRole("button", { name: "Start tactile stem" });
  await expect(plansStartTactile).toBeDisabled();
  const plansChecks = page.locator("section[aria-labelledby='tactile-stem-heading'] input[type='checkbox']");
  expect(await plansChecks.count()).toBe(4);
  for (let i = 0; i < 4; i++) {
    await plansChecks.nth(i).check();
  }
  await expect(plansStartTactile).toBeEnabled();
  await plansStartTactile.click();
  await page.getByRole("button", { name: "Stop tactile stem" }).waitFor({ state: "visible", timeout: 5000 });

  const plansDiscreteState = await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { discreteContextSummary: () => Array<Record<string, unknown>> } })
      .__multichannelProbe.discreteContextSummary(),
  );
  expect(
    plansDiscreteState.some(
      (c) => c.channelInterpretation === "discrete" && c.channelCount === 6,
    ),
  ).toBe(true);

  // Seek live /plans playback via the real Session position slider -> merger rebuilds while 6-ch discrete stays owned
  const mergersBeforeSeek = await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { discreteMergersCreated: () => number } })
      .__multichannelProbe.discreteMergersCreated(),
  );
  const seekSlider = page.getByLabel("Session position");
  await seekSlider.evaluate((el) => {
    el.scrollIntoView({ block: "center" });
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, "60000");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect
    .poll(async () =>
      page.evaluate(() =>
        (window as unknown as { __multichannelProbe: { discreteMergersCreated: () => number } })
          .__multichannelProbe.discreteMergersCreated(),
      ),
    )
    .toBeGreaterThan(mergersBeforeSeek);

  // Stop tactile stem after seek -> parent destination MUST return from 6-ch discrete to 2-ch stereo
  const plansStopTactile = page.getByRole("button", { name: "Stop tactile stem" });
  await plansStopTactile.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await plansStopTactile.click();
  await expect
    .poll(async () =>
      page.evaluate(() =>
        (window as unknown as { __multichannelProbe: { discreteContextSummary: () => Array<Record<string, unknown>> } })
          .__multichannelProbe
          .discreteContextSummary()
          .filter((c) => c.state !== "closed"),
      ),
    )
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({ channelInterpretation: "speakers", channelCount: 2 }),
      ]),
    );
  const afterSeekStop = await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { discreteContextSummary: () => Array<Record<string, unknown>> } })
      .__multichannelProbe.discreteContextSummary(),
  );
  expect(
    afterSeekStop.some(
      (c) => c.state !== "closed" && c.channelInterpretation === "discrete" && c.channelCount === 6,
    ),
  ).toBe(false);

  // Switch to secondary sink, hold sink-A setSinkId, then Choose output device -> sink-B cancels pending sink-A with 0 oscillators
  const secBtn = page.getByRole("button", { name: "Secondary audio device" });
  await secBtn.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await secBtn.click();
  await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { armDeferredSinkId: () => void } }).__multichannelProbe.armDeferredSinkId(),
  );
  const startSecBtn = page.getByRole("button", { name: "Start tactile stem" });
  await startSecBtn.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await startSecBtn.click();
  const chooserBtn = page.getByRole("button", { name: /Choose output device/i });
  await chooserBtn.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await chooserBtn.click();
  await expect(page.getByLabel("Tactile output device")).toHaveValue("transducer-e2e-2");
  const chooserReleased = await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { releaseDeferredSinkId: () => boolean } }).__multichannelProbe.releaseDeferredSinkId(),
  );
  expect(chooserReleased).toBe(true);
  await page.waitForTimeout(150);
  const oscAfterChooser = await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { secondaryOscillatorsCreated: () => number } })
      .__multichannelProbe.secondaryOscillatorsCreated(),
  );
  expect(oscAfterChooser).toBe(0);
  await expect(page.getByRole("button", { name: "Stop tactile stem" })).toHaveCount(0);

  // Re-arm deferred setSinkId on sink-B, then stop /plans BEFORE setSinkId resolves
  await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { armDeferredSinkId: () => void } }).__multichannelProbe.armDeferredSinkId(),
  );
  await startSecBtn.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await startSecBtn.click();
  const stopSessionBtn = page.getByRole("button", { name: "Stop session" });
  await stopSessionBtn.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await stopSessionBtn.click();
  const released = await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { releaseDeferredSinkId: () => boolean } }).__multichannelProbe.releaseDeferredSinkId(),
  );
  expect(released).toBe(true);
  await page.waitForTimeout(150);
  const oscCount = await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { secondaryOscillatorsCreated: () => number } })
      .__multichannelProbe.secondaryOscillatorsCreated(),
  );
  expect(oscCount).toBe(0);
  await expect(page.getByRole("button", { name: "Stop tactile stem" })).toHaveCount(0);
  for (let i = 0; i < 4; i++) {
    await expect(plansChecks.nth(i)).not.toBeChecked();
  }

  // 2. /closedloop: live discrete multichannel reachable on closed-loop audio context
  await page.goto("/closedloop", { waitUntil: "domcontentloaded" });
  await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { resetContexts: () => void } }).__multichannelProbe.resetContexts(),
  );
  const serverMacroBtn = page.getByRole("button", { name: /Server macro|Legacy WebSocket/i });
  if ((await serverMacroBtn.count()) > 0) {
    await serverMacroBtn.first().click();
  }
  await page.getByRole("button", { name: "Start session" }).click();
  const clDiscreteBtn = page.getByRole("button", { name: /Discrete multichannel \(6 ch\)/i });
  await clDiscreteBtn.waitFor({ state: "visible", timeout: 10000 });
  await clDiscreteBtn.click();
  const clChecks = page.locator("section[aria-labelledby='tactile-stem-heading'] input[type='checkbox']");
  for (let i = 0; i < 4; i++) {
    await clChecks.nth(i).check();
  }
  await page.getByRole("button", { name: "Start tactile stem" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.getByRole("button", { name: "Start tactile stem" }).click();
  await page.getByRole("button", { name: "Stop tactile stem" }).waitFor({ state: "visible", timeout: 5000 });
  const clDiscreteState = await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { discreteContextSummary: () => Array<Record<string, unknown>> } })
      .__multichannelProbe.discreteContextSummary(),
  );
  expect(
    clDiscreteState.some(
      (c) => c.channelInterpretation === "discrete" && c.channelCount === 6,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Stop session" }).click();

  // 3. /session: protocol audio player exposes live 6-ch discrete multichannel routing
  await page.goto("/session", { waitUntil: "domcontentloaded" });
  await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { resetContexts: () => void } }).__multichannelProbe.resetContexts(),
  );
  await page.getByRole("button", { name: /Alpha Focus/i }).first().click();
  const sessionTransportBtn = page.getByRole("button", { name: /^(Play|Pause)$/i }).first();
  await sessionTransportBtn.waitFor({ state: "visible", timeout: 10000 });
  if (/^Play$/i.test((await sessionTransportBtn.getAttribute("aria-label")) ?? (await sessionTransportBtn.innerText()))) {
    await sessionTransportBtn.click();
  }
  const sessDiscreteBtn = page.getByRole("button", { name: /Discrete multichannel \(6 ch\)/i });
  await sessDiscreteBtn.waitFor({ state: "visible", timeout: 10000 });
  await sessDiscreteBtn.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await sessDiscreteBtn.click();
  const sessChecks = page.locator("section[aria-labelledby='tactile-stem-heading'] input[type='checkbox']");
  for (let i = 0; i < 4; i++) {
    await sessChecks.nth(i).check();
  }
  await page.getByRole("button", { name: "Start tactile stem" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.getByRole("button", { name: "Start tactile stem" }).click();
  await page.getByRole("button", { name: "Stop tactile stem" }).waitFor({ state: "visible", timeout: 5000 });
  const sessDiscreteState = await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { discreteContextSummary: () => Array<Record<string, unknown>> } })
      .__multichannelProbe.discreteContextSummary(),
  );
  expect(
    sessDiscreteState.some(
      (c) => c.channelInterpretation === "discrete" && c.channelCount === 6,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Stop tactile stem" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.getByRole("button", { name: "Stop tactile stem" }).click();

  // 4. /studio: rendered audio player exposes live 6-ch discrete multichannel routing
  await page.goto("/studio", { waitUntil: "domcontentloaded" });
  await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { resetContexts: () => void } }).__multichannelProbe.resetContexts(),
  );
  const durationInput = page.getByLabel(/Duration/i).first();
  await durationInput.waitFor({ state: "visible", timeout: 10000 });
  await durationInput.fill("12");
  const renderBtn = page.getByRole("button", { name: /^Generate$/i }).first();
  await expect(renderBtn).toBeEnabled({ timeout: 10000 });
  await renderBtn.click();
  const studioTransportBtn = page.getByRole("button", { name: /^(Play|Pause)$/i }).first();
  await studioTransportBtn.waitFor({ state: "visible", timeout: 10000 });
  if (/^Play$/i.test((await studioTransportBtn.getAttribute("aria-label")) ?? (await studioTransportBtn.innerText()))) {
    await studioTransportBtn.click();
  }
  const studioDiscreteBtn = page.getByRole("button", { name: /Discrete multichannel \(6 ch\)/i });
  await studioDiscreteBtn.waitFor({ state: "visible", timeout: 10000 });
  await studioDiscreteBtn.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await studioDiscreteBtn.click();
  const studioChecks = page.locator("section[aria-labelledby='tactile-stem-heading'] input[type='checkbox']");
  for (let i = 0; i < 4; i++) {
    await studioChecks.nth(i).check();
  }
  await page.getByRole("button", { name: "Start tactile stem" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.getByRole("button", { name: "Start tactile stem" }).click();
  await page.getByRole("button", { name: "Stop tactile stem" }).waitFor({ state: "visible", timeout: 5000 });
  const studioDiscreteState = await page.evaluate(() =>
    (window as unknown as { __multichannelProbe: { discreteContextSummary: () => Array<Record<string, unknown>> } })
      .__multichannelProbe.discreteContextSummary(),
  );
  expect(
    studioDiscreteState.some(
      (c) => c.channelInterpretation === "discrete" && c.channelCount === 6,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Stop tactile stem" }).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.getByRole("button", { name: "Stop tactile stem" }).click();
});

test("real-Chromium OfflineAudioContext verifies transducer calibration profiles, Dayton BST-1 30 Hz passive notch, monotonic safety/dose taper, Shokz air+bone routing, zero Ch 1-2 bleed, and 4-item somatic screen", async ({
  page,
}) => {
  await loadProductionBundle(page);

  const report = await page.evaluate(async () => {
    const api = (window as unknown as { FluctaraMultichannel: Record<string, unknown> })
      .FluctaraMultichannel;
    const buildDiscrete = api.buildDiscreteMultichannelOutput as (
      ctx: BaseAudioContext,
      l: AudioNode,
      r: AudioNode,
      route: Record<string, unknown>,
    ) => { merger: ChannelMergerNode };
    const attachTactile = api.attachDiscreteMultichannelTactileStem as (
      opts: Record<string, unknown>,
    ) => {
      setSafetyScale: (scale: number) => void;
      setDoseTaperGain: (taper: number) => void;
      status: () => { dose?: { status: string; estimatedA8MS2: number | null; authority: string } | null };
      stop: () => Promise<void>;
    };
    const createLimiter = api.createTactileDoseLimiter as (
      ctx: BaseAudioContext,
      profile: unknown,
      env?: unknown,
      limits?: unknown,
    ) => Promise<unknown>;
    const profileOf = api.getTactileTransducerProfile as (id: string) => unknown;
    const version = api.MULTICHANNEL_ROUTE_VERSION as string;

    document.documentElement.dataset.tactileOutput = "on";
    const sampleRate = 48_000;
    // 3 s: steady state for the filters, and long enough for strict dose limits to reach the limit.
    const frames = 144_000;
    const fullScreen = {
      noPacemakerOrImplant: true,
      noAcuteThrombosis: true,
      notPregnant: true,
      intactContactSkin: true,
    };
    const route = {
      version,
      totalChannels: 4,
      headphoneChannels: [0, 1],
      tactileChannels: [2, 3],
      pan: 0,
    };

    // Reference stereo-only headphone PCM (200 Hz L, 210 Hz R) for bit-exact zero-bleed oracle.
    const refCtx = new OfflineAudioContext(2, frames, sampleRate);
    refCtx.destination.channelCountMode = "explicit";
    refCtx.destination.channelInterpretation = "discrete";
    const refL = refCtx.createOscillator();
    const refR = refCtx.createOscillator();
    refL.frequency.value = 200;
    refR.frequency.value = 210;
    const refGL = refCtx.createGain();
    const refGR = refCtx.createGain();
    refGL.gain.value = 0.4;
    refGR.gain.value = 0.4;
    const refMerger = refCtx.createChannelMerger(2);
    refMerger.channelCountMode = "explicit";
    refMerger.channelInterpretation = "discrete";
    refL.connect(refGL).connect(refMerger, 0, 0);
    refR.connect(refGR).connect(refMerger, 0, 1);
    refMerger.connect(refCtx.destination);
    refL.start(0);
    refR.start(0);
    const refBuf = await refCtx.startRendering();
    const ref0 = refBuf.getChannelData(0);
    const ref1 = refBuf.getChannelData(1);

    async function renderCase(opts: {
      profileId: string;
      rhythmHz: number;
      level?: number;
      safetyScale?: number;
      doseTaperGain?: number;
      boneConduction?: Record<string, unknown>;
      limits?: { proxyEavA8Fs: number; proxyElvA8Fs: number };
    }) {
      const ctx = new OfflineAudioContext(4, frames, sampleRate);
      const oL = ctx.createOscillator();
      const oR = ctx.createOscillator();
      oL.frequency.value = 200;
      oR.frequency.value = 210;
      const gL = ctx.createGain();
      const gR = ctx.createGain();
      gL.gain.value = 0.4;
      gR.gain.value = 0.4;
      oL.connect(gL);
      oR.connect(gR);
      const out = buildDiscrete(ctx, gL, gR, route);
      const controller = attachTactile({
        doseLimiter: await createLimiter(ctx, profileOf(opts.profileId), undefined, opts.limits),
        context: ctx,
        merger: out.merger,
        route,
        screen: fullScreen,
        rhythm: { kind: "steady", rhythmHz: opts.rhythmHz },
        level: opts.level ?? 1.0,
        profileId: opts.profileId,
        safetyScale: opts.safetyScale ?? 1.0,
        doseTaperGain: opts.doseTaperGain ?? 1.0,
        ...(opts.boneConduction ? { boneConduction: opts.boneConduction } : {}),
      });
      oL.start(0);
      oR.start(0);
      const buf = await ctx.startRendering();
      // The limiter's reports cross from the audio thread as messages; let the last ones arrive.
      await new Promise((settle) => setTimeout(settle, 200));
      const dose = controller.status().dose ?? null;
      const ch0 = buf.getChannelData(0);
      const ch1 = buf.getChannelData(1);
      const ch2 = buf.getChannelData(2);
      const ch3 = buf.getChannelData(3);
      let maxDiffL = 0;
      let maxDiffR = 0;
      let peakTactile = 0;
      let sumSqSteady = 0;
      const steadyStart = frames / 2;
      for (let i = 0; i < frames; i += 1) {
        maxDiffL = Math.max(maxDiffL, Math.abs(ch0[i] - ref0[i]));
        maxDiffR = Math.max(maxDiffR, Math.abs(ch1[i] - ref1[i]));
        peakTactile = Math.max(peakTactile, Math.abs(ch2[i]), Math.abs(ch3[i]));
        if (i >= steadyStart) {
          sumSqSteady += ch2[i] * ch2[i];
        }
      }
      return {
        maxDiffL,
        maxDiffR,
        peakTactile,
        steadyRms: Math.sqrt(sumSqSteady / (frames - steadyStart)),
        ch2: new Float32Array(ch2),
        dose,
      };
    }

    // 1. Verify EVERY single missing somatic screen item fails closed before attaching oscillators.
    const screenKeys = [
      "noPacemakerOrImplant",
      "noAcuteThrombosis",
      "notPregnant",
      "intactContactSkin",
    ] as const;
    const screenRefusals: boolean[] = [];
    for (const missingKey of screenKeys) {
      const probeCtx = new OfflineAudioContext(4, 256, sampleRate);
      const probeMerger = probeCtx.createChannelMerger(4);
      let refused = false;
      try {
        attachTactile({
          context: probeCtx,
          merger: probeMerger,
          route,
          screen: { ...fullScreen, [missingKey]: false },
          rhythm: { kind: "steady", rhythmHz: 40 },
          profileId: "woojer_vest_4",
        });
      } catch {
        refused = true;
      }
      screenRefusals.push(refused);
    }

    // 2. Compare Generic vs Dayton BST-1 at 30 Hz in the unclipped linear region (level 0.5) so we measure the exact passive -3 dB notch.
    const gen30 = await renderCase({ profileId: "generic_bounded_25_80hz", rhythmHz: 30, level: 0.5 });
    const bst30 = await renderCase({ profileId: "dayton_bst_1", rhythmHz: 30, level: 0.5 });
    const bstNotchDb = 20 * Math.log10(bst30.steadyRms / gen30.steadyRms);

    // 3. Unpublished vendor (Sensiks Pod) & Woojer Vest 4 keep 0 bleed and <= -12 dBFS.
    const sensiks40 = await renderCase({ profileId: "sensiks_pod", rhythmHz: 40 });
    const woojer40 = await renderCase({ profileId: "woojer_vest_4", rhythmHz: 40 });

    // 4. Single physiological-safety scale point in linear region (level 0.6): strictly proportional downward, 0 -> exact silence.
    const scaleFull = await renderCase({
      profileId: "woojer_vest_4",
      rhythmHz: 40,
      level: 0.6,
      safetyScale: 1.0,
    });
    const scaleHalf = await renderCase({
      profileId: "woojer_vest_4",
      rhythmHz: 40,
      level: 0.6,
      safetyScale: 0.5,
    });
    const scaleStop = await renderCase({
      profileId: "woojer_vest_4",
      rhythmHz: 40,
      level: 0.6,
      safetyScale: 0.0,
    });

    // 5. The production limiter drives the same active output. The same stem rendered with strict
    //    proxy limits and with the defaults (never reached in 3 s): their per-10 ms RMS ratio is the
    //    gain the limiter applied, which must start at 1, never rise, and end in exact silence.
    const strict = await renderCase({
      profileId: "woojer_vest_4",
      rhythmHz: 40,
      limits: { proxyEavA8Fs: 0.00015, proxyElvA8Fs: 0.00035 },
    });
    const block = 480;
    const limiterGains: number[] = [];
    for (let start = 2400; start + block <= frames; start += block) {
      let strictSq = 0;
      let freeSq = 0;
      for (let i = start; i < start + block; i += 1) {
        strictSq += strict.ch2[i] * strict.ch2[i];
        freeSq += woojer40.ch2[i] * woojer40.ch2[i];
      }
      limiterGains.push(Math.sqrt(strictSq / freeSq));
    }
    const silentTail = strict.ch2.subarray(frames - 4800).every((sample) => sample === 0);

    // 6. Shokz OpenRun Pro 2 air+bone phase routing in unclipped linear region (level 0.5): 0 bleed into Ch 1-2, -6 dB passive trim, inverted polarity, bounded delay.
    const shokzPlain = await renderCase({ profileId: "shokz_openrun_pro_2", rhythmHz: 40, level: 0.5 });
    const shokzRouted = await renderCase({
      profileId: "shokz_openrun_pro_2",
      rhythmHz: 40,
      level: 0.5,
      boneConduction: { boneDelayMs: 2.0, boneTrimDb: -6, invertBonePolarity: true },
    });
    const shokzTrimDb = 20 * Math.log10(shokzRouted.steadyRms / shokzPlain.steadyRms);

    return {
      screenRefusals,
      maxBleed: Math.max(
        gen30.maxDiffL,
        gen30.maxDiffR,
        bst30.maxDiffL,
        bst30.maxDiffR,
        sensiks40.maxDiffL,
        sensiks40.maxDiffR,
        woojer40.maxDiffL,
        woojer40.maxDiffR,
        shokzPlain.maxDiffL,
        shokzPlain.maxDiffR,
        shokzRouted.maxDiffL,
        shokzRouted.maxDiffR,
        strict.maxDiffL,
        strict.maxDiffR,
      ),
      maxPeak: Math.max(
        gen30.peakTactile,
        bst30.peakTactile,
        sensiks40.peakTactile,
        woojer40.peakTactile,
        scaleFull.peakTactile,
        shokzPlain.peakTactile,
        shokzRouted.peakTactile,
      ),
      bstNotchDb,
      scaleRms: [scaleFull.steadyRms, scaleHalf.steadyRms, scaleStop.steadyRms],
      limiterGains,
      silentTail,
      strictDose: strict.dose,
      freeDose: woojer40.dose,
      shokzTrimDb,
    };
  });

  // Independent -12 dBFS literal oracle.
  const ceilingOracle = Math.pow(10, -12 / 20);
  expect(report.screenRefusals).toEqual([true, true, true, true]);
  expect(report.maxBleed).toBe(0);
  expect(report.maxPeak).toBeLessThanOrEqual(ceilingOracle + 1e-6);
  expect(report.bstNotchDb).toBeLessThan(-2.2);
  expect(report.bstNotchDb).toBeGreaterThan(-3.8);
  expect(report.scaleRms[0]).toBeGreaterThan(0.1);
  expect(report.scaleRms[1]).toBeLessThan(report.scaleRms[0] * 0.6);
  expect(report.scaleRms[1]).toBeGreaterThan(report.scaleRms[0] * 0.4);
  expect(report.scaleRms[2]).toBe(0);
  expect(report.limiterGains[0]).toBeCloseTo(1, 6);
  for (let i = 1; i < report.limiterGains.length; i += 1) {
    expect(report.limiterGains[i]).toBeLessThanOrEqual(report.limiterGains[i - 1] + 1e-6);
  }
  expect(report.limiterGains.some((gain) => gain > 0.05 && gain < 0.95)).toBe(true);
  expect(report.limiterGains.at(-1)).toBe(0);
  expect(report.silentTail).toBe(true);
  expect(report.strictDose).toMatchObject({
    status: "limit_reached",
    estimatedA8MS2: null,
    authority: "digital_iso2631_weighted_proxy_not_calibrated_vibrometer",
  });
  expect(report.freeDose).toMatchObject({ status: "nominal" });
  expect(report.shokzTrimDb).toBeLessThan(-5.5);
  expect(report.shokzTrimDb).toBeGreaterThan(-6.5);
});
