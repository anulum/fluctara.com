// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Verified worklet registration and WebAssembly compilation

import { verifiedModuleBytes, verifyRuntimeModule } from "../module-integrity";
import type {
  AudioWorkletLoaderLike,
  WorkletAudioContextLike,
  ClosedLoopWorkletSessionOptions,
} from "./contracts";

/** Public URL path of the shipped AudioWorklet script. */
export const CLOSEDLOOP_WORKLET_MODULE_PATH = "/closedloop-worklet.js" as const;

/** Public URL path of the compiled slim AudioWorklet WebAssembly DSP binary. */
export const CLOSEDLOOP_WASM_ASSET_PATH = "/fluctara_worklet_wasm_bg.wasm" as const;

const registeredContexts = new WeakSet<object>();
let cachedWasmModulePromise: Promise<WebAssembly.Module> | null = null;

/**
 * Reset the module-level compiled WebAssembly cache (used by deterministic test suites).
 */
export function clearCachedClosedLoopWasmModule(): void {
  cachedWasmModulePromise = null;
}

/**
 * Compile `/fluctara_worklet_wasm_bg.wasm` once and cache the structured-cloneable `WebAssembly.Module`.
 *
 * The bytes are compiled only after their SHA-256 matches the build's runtime module manifest
 * (see `module-integrity.ts`); a missing, stale or altered module is refused before compilation.
 *
 * @param fetcher Optional fetch override returning an ArrayBuffer response (manifest and module).
 * @returns Compiled `WebAssembly.Module` ready for `AudioWorkletNode` transfer.
 */
export async function loadClosedLoopWasmModule(
  fetcher?: ClosedLoopWorkletSessionOptions["fetcher"],
): Promise<WebAssembly.Module> {
  if (!fetcher && cachedWasmModulePromise) {
    return cachedWasmModulePromise;
  }
  const run = async (): Promise<WebAssembly.Module> => {
    const bytes = await verifiedModuleBytes(CLOSEDLOOP_WASM_ASSET_PATH, fetcher);
    return WebAssembly.compile(bytes);
  };
  if (fetcher) {
    return run();
  }
  cachedWasmModulePromise = run().catch((err) => {
    cachedWasmModulePromise = null;
    throw err;
  });
  return cachedWasmModulePromise;
}

/** Register the verified processor once for each audio context. */
export async function ensureWorkletModuleRegistered(
  context: WorkletAudioContextLike,
  worklet: AudioWorkletLoaderLike,
  fetcher?: ClosedLoopWorkletSessionOptions["fetcher"],
): Promise<void> {
  if (registeredContexts.has(context)) {
    return;
  }
  const verifiedWorkletUrl = await verifyRuntimeModule(CLOSEDLOOP_WORKLET_MODULE_PATH, fetcher);
  await worklet.addModule(verifiedWorkletUrl);
  registeredContexts.add(context);
}
