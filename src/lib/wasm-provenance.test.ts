// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shipped WebAssembly engine provenance test

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

interface ArtefactRecord {
  sha256: string;
  bytes: number;
}

interface WasmProvenance {
  schema: string;
  toolchain: { rustc: string; wasm_pack: string };
  inputs: { crates: string[]; sha256: string };
  artefacts: Record<string, ArtefactRecord>;
}

const manifest = JSON.parse(
  readFileSync(resolve(process.cwd(), "config/wasm-provenance.json"), "utf8"),
) as WasmProvenance;
const mainBinary = readFileSync(resolve(process.cwd(), "public/fluctara_wasm_bg.wasm"));
const workletBinary = readFileSync(resolve(process.cwd(), "public/fluctara_worklet_wasm_bg.wasm"));

describe("shipped WebAssembly engine provenance", () => {
  it("matches the main and slim AudioWorklet binaries the backend recorded for its Rust sources", () => {
    // The backend's tools/wasm_provenance.py writes this manifest when the engines are
    // rebuilt; both app copies must be byte-identical to the backend's shipped artefacts.
    expect(manifest.schema).toBe("fluctara.wasm-provenance.v1");
    for (const [name, binary] of [
      ["fluctara_wasm_bg.wasm", mainBinary],
      ["fluctara_worklet_wasm_bg.wasm", workletBinary],
    ] as const) {
      const recorded = manifest.artefacts[name];
      expect(recorded).toBeDefined();
      expect(binary.byteLength).toBe(recorded.bytes);
      expect(createHash("sha256").update(binary).digest("hex")).toBe(recorded.sha256);
    }
    expect(workletBinary.byteLength).toBeLessThanOrEqual(120_000);
    expect(WebAssembly.Module.imports(new WebAssembly.Module(workletBinary))).toHaveLength(0);
  });

  it("names the toolchain and the Rust inputs it was built from", () => {
    expect(manifest.toolchain.rustc).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.toolchain.wasm_pack).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.inputs.crates).toContain("fluctara-wasm");
    expect(manifest.inputs.crates).toContain("fluctara-worklet-wasm");
    expect(manifest.inputs.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});
