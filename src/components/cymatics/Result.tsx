// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frozen cymatics result and private downloads
import { useEffect, useState } from "react";
import { imageExport } from "@/lib/cymatics/client";
import { MODEL_VERSION, type ImageOutput } from "@/lib/cymatics/contracts";
import type { Messages } from "@/lib/cymatics/messages";
import { ShareResonanceCard } from "@/components/ShareResonanceCard";

/** Display and download the same frozen lossless PNG and complete versioned replay controls. */
export function Result({ output, m, edited, ready }: { output: ImageOutput | null; m: Messages; edited: boolean; ready: (output: ImageOutput) => void }) {
  const [urls, setUrls] = useState<{ png: string; json: string; output: ImageOutput } | null>(null);
  const [decoded, setDecoded] = useState<ImageOutput | null>(null);
  const [failed, setFailed] = useState<ImageOutput | null>(null);
  useEffect(() => {
    if (!output) return;
    const png = URL.createObjectURL(new Blob([new Uint8Array(output.bytes).buffer], { type: "image/png" }));
    const json = URL.createObjectURL(new Blob([imageExport(output)], { type: "application/json" }));
    let active = true;
    queueMicrotask(() => { if (active) setUrls({ png, json, output }); });
    return () => { active = false; URL.revokeObjectURL(png); URL.revokeObjectURL(json); };
  }, [output]);
  if (!output || !urls || urls.output !== output) return <p className="rounded-xl border border-border bg-surface p-5 text-muted">{m.noResult}</p>;
  return <section aria-label={m.displayed} className="space-y-4 rounded-xl border border-border bg-surface p-5">
    <h2 className="text-xl font-semibold">{m.displayed} · {m.kinds[output.controls.study.kind]}</h2>
    {edited && <p className="text-sm text-muted">{m.edited}</p>}
    {/* Local object URLs cannot use the server-side image optimiser without uploading the private result. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={urls.png} alt={m.kinds[output.controls.study.kind]} width={output.controls.width} height={output.controls.height} className="mx-auto h-auto max-h-[70vh] max-w-full object-contain" onLoad={(event) => {
      if (event.currentTarget.naturalWidth === output.controls.width && event.currentTarget.naturalHeight === output.controls.height) { setDecoded(output); ready(output); }
      else setFailed(output);
    }} onError={() => setFailed(output)} />
    {failed === output && <p role="alert">{m.failed}</p>}
    <p className="text-sm text-muted">{MODEL_VERSION} · {output.implementation} · {output.controls.width} × {output.controls.height} · {m.palettes[output.controls.colour_scheme]}</p>
    <p className="text-sm leading-6 text-muted">{m.semantics[output.controls.study.kind]}</p>
    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-background p-3 text-xs">{JSON.stringify(output.controls.study, null, 2)}</pre>
    {decoded === output && failed !== output && <div className="flex flex-wrap gap-3">
      <a className="inline-flex min-h-11 items-center rounded-lg border border-border px-4" href={urls.png} download={`fluctara-${output.controls.study.kind}.png`}>{m.png}</a>
      <a className="inline-flex min-h-11 items-center rounded-lg border border-border px-4" href={urls.json} download={`fluctara-${output.controls.study.kind}.json`}>{m.json}</a>
      <ShareResonanceCard study={output.controls.study} colourScheme={output.controls.colour_scheme} defaultTitle={m.kinds[output.controls.study.kind]} />
    </div>}
  </section>;
}
