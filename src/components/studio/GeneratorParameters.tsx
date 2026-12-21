// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Studio parameter editor
import type { GeneratorSpec } from "@/lib/generators";
import type { ParameterConstraint } from "@/lib/studio-request";

/** Return a setting's label, followed by its unit when it has one. */
function parameterLabel(parameter: GeneratorSpec["params"][number]): string {
  return parameter.kind === "number" && parameter.unit ? `${parameter.label} (${parameter.unit})` : parameter.label;
}

/** Editable draft values remain strings so an empty number never becomes zero. */
export function GeneratorParameters({ generator, values, constraints, onChange }: {
  generator: GeneratorSpec;
  values: Readonly<Record<string, number | string>>;
  constraints?: Readonly<Record<string, ParameterConstraint>>;
  onChange: (key: string, value: string) => void;
}) {
  return <div className="mt-6 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
    {generator.params.map((parameter) => {
      const field = constraints?.[parameter.key];
      return <label key={parameter.key} className="flex min-w-0 flex-col gap-1 text-sm">
        <span className="text-muted">{parameterLabel(parameter)}</span>
        {parameter.kind === "select" ? <select value={String(values[parameter.key])}
          onChange={(event) => onChange(parameter.key, event.target.value)}
          className="w-full min-w-0 max-w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground">
          {(field?.enum??parameter.options).map((value) => <option key={value} value={value}>{value}</option>)}
        </select> : <input type="number" required value={values[parameter.key] ?? ""}
          min={field?.minimum} max={field?.maximum} step={field?.type === "integer" ? 1 : "any"}
          onChange={(event) => onChange(parameter.key, event.target.value)}
          className="w-full min-w-0 max-w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground" />}
      </label>;
    })}
  </div>;
}
