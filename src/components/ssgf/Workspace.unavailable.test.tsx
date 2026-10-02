// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Workbench on the actual Python-only installation
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { ssgfApi } from "@/lib/ssgf/client";
import { ssgfMessages } from "@/lib/ssgf/messages";
import { Workspace } from "./Workspace";

const m = ssgfMessages("en");
beforeAll(() => {
  vi.stubEnv("FLUCTARA_TEST_RUNTIME_PYTHON", process.env.FLUCTARA_SSGF_PYTHON_ONLY ?? ".venv-ci-py3.11/bin/python");
  return startRuntime();
}, 120_000);
afterAll(async () => { await stopRuntime(); vi.unstubAllEnvs(); }, 120_000);
afterEach(cleanup);
it("saves exact controls while reporting genuinely absent compiled execution", async () => {
  render(<Workspace messages={m} />);
  await waitFor(() => expect(screen.getByRole("button", { name: m.save })).toBeEnabled(), { timeout: 5000 });
  fireEvent.change(screen.getByLabelText(m.seed), { target: { value: "18446744073709551615" } });
  fireEvent.click(screen.getByRole("button", { name: m.save }));
  await screen.findByText(m.notices.saved, { exact: true });
  expect((await ssgfApi.load(new AbortController().signal))?.seed_decimal).toBe("18446744073709551615");
  fireEvent.click(within(screen.getByRole("region", { name: m.rest })).getByRole("button", { name: m.state }));
  await screen.findByText(m.notices.nativeUnavailable, { exact: true });
  expect(screen.queryByRole("table")).toBeNull();
  expect(within(screen.getByRole("region", { name: m.rest })).getByRole("button", { name: m.step })).toBeDisabled();
});
