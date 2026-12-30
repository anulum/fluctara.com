// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Keyboard use, recording support and sources in the device catalogue
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import type { DeviceCatalogEntry, DeviceReference } from "@/lib/api";
import { DeviceCatalogue } from "./DeviceCatalogue";

afterEach(cleanup);

// Small excerpts of the 2026-12-30 public catalogue. The browser chain reads
// every entry from the running server and compares it to the published guides.
const devices: DeviceCatalogEntry[] = [
  {
    device_type: "emotibit", display_name: "EmotiBit", category: "biofeedback",
    sample_rate: 25, eeg_channels: [], integration: "not_integrated",
    paths: [{ transport: "brainflow_local", status: "not_integrated",
      requirement: "The BrainFlow 5.24.0 driver does not limit the size of an EmotiBit packet. Connections are disabled until a fixed release is available and pinned." }],
  },
  {
    device_type: "openbci_cyton", display_name: "OpenBCI Cyton", category: "eeg",
    sample_rate: 250, eeg_channels: [1, 2, 3, 4, 5, 6, 7, 8],
  },
  {
    device_type: "polar_h10", display_name: "Polar H10", category: "hr",
    sample_rate: 130, eeg_channels: [],
  },
];

const layout = "https://github.com/brainflow-dev/brainflow/blob/915009afb0a0ea41095dc9cf90e28a99bef8c38f/src/board_controller/brainflow_boards.cpp";
const evidence: DeviceReference = {
  schema: "fluctara.device-reference.v1",
  checked_on: "2026-12-30",
  profiles: [{
    title: "EmotiBit",
    devices: ["emotibit"],
    protocol: "The audited reader handles recordings from board 47. Live Wi-Fi input remains disabled.",
    account: "Reading a local file uses FLUCTARA consent. The reader does not request a vendor login.",
    terms: "Check the licence of the firmware and capture software separately.",
    availability: "The vendor lists the wearable. A current listing does not change the file format.",
    regions: "The manufacturer does not confirm a country list on the cited page.",
    sources: { EmotiBit: "https://www.emotibit.com/", "Recording layout": layout },
  }],
  brainflow: {
    version: "5.24.0",
    source: layout,
    boards: [
      {board_id: 0, display_name: "OpenBCI Cyton", device_type: "openbci_cyton", local_adapter: true, file_replay: true},
      {board_id: 13, display_name: "NotionOSC1", device_type: null, local_adapter: false, file_replay: false},
      {board_id: 47, display_name: "EmotiBit", device_type: "emotibit", local_adapter: false, file_replay: true},
      {board_id: 67, display_name: "MuseAthena", device_type: null, local_adapter: false, file_replay: true},
    ],
  },
};

function Catalogue({ reference, entries = devices }: {
  reference?: DeviceReference;
  entries?: DeviceCatalogEntry[];
}) {
  const [filters, setFilters] = useState({ query: "", support: "" });
  const [selected, select] = useState<string | null>(null);
  return (
    <DeviceCatalogue devices={entries} reference={reference} selected={selected}
      filters={filters} onChange={setFilters} renderCard={(entry, badge) => (
        <button type="button" onClick={() => select(entry.device_type)}>
          {entry.display_name}{badge}
        </button>
      )}>
      <p>Selected device</p>
    </DeviceCatalogue>
  );
}

it("keeps device selection usable without a guide or an active catalogue", async () => {
  const user = userEvent.setup();
  const view = render(<Catalogue entries={[]} />);
  expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  view.rerender(<Catalogue />);
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("3 of 3 devices");
  await user.type(screen.getByRole("searchbox", { name: "Search devices" }), "polar-h10");
  await user.click(screen.getByRole("button", { name: "Polar H10" }));
  expect(screen.getByText("Selected device")).toBeVisible();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

it("updates the selected controls without rebuilding every card on a reading", () => {
  const displayed: string[] = [];
  function Measurements({ rate }: { rate: number }) {
    const [filters, setFilters] = useState({ query: "", support: "" });
    return (
      <DeviceCatalogue devices={devices} reference={evidence} filters={filters}
        onChange={setFilters} selected="polar_h10" renderCard={card}>
        <label>Current rate<input value={rate} readOnly /></label>
      </DeviceCatalogue>
    );
  }
  function card(model: DeviceCatalogEntry) {
    displayed.push(model.device_type);
    return <button type="button">{model.display_name}</button>;
  }
  const view = render(<Measurements rate={71} />);
  const before = displayed.slice();
  expect(new Set(before)).toEqual(new Set(devices.map(model => model.device_type)));
  const input = screen.getByLabelText("Current rate");
  input.focus();
  expect(input).toHaveValue("71");
  view.rerender(<Measurements rate={73} />);
  expect(input).toHaveValue("73");
  expect(input).toHaveFocus();
  expect(displayed).toEqual(before);
});

it("opens the right dated evidence by board, name and transport with a keyboard", async () => {
  const user = userEvent.setup();
  render(<Catalogue reference={evidence} />);
  const search = screen.getByRole("searchbox", { name: "Search devices or board IDs" });
  const reset = screen.getByRole("button", { name: "Clear filters" });
  expect(reset).toBeDisabled();
  await user.type(search, "  ID 47 ");
  expect(screen.getByRole("status")).toHaveTextContent("1 of 3 devices");
  expect(screen.queryByText("MuseAthena")).not.toBeInTheDocument();
  const row = screen.getByRole("button", { name: /EmotiBit/ });
  expect(row).toHaveTextContent("File replay only");
  row.focus();
  await user.keyboard("{Enter}");
  const panel = screen.getByRole("region", { name: "Details for EmotiBit" });
  for (const fact of ["protocol", "account", "terms", "availability", "regions"] as const) {
    expect(panel).toHaveTextContent(evidence.profiles[0][fact]);
  }
  expect(panel).toHaveTextContent(evidence.checked_on);
  const source = within(panel).getByRole("link", { name: /Recording layout/ });
  expect(source).toHaveAttribute("href", layout);
  expect(source).toHaveAttribute("rel", "noopener noreferrer");
  await user.click(reset);
  await user.type(search, "local  installation");
  expect(row).toBeInTheDocument();
  await user.clear(search);
  await user.type(search, "local  brainflow");
  expect(row).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("1 of 3 devices");
  await user.clear(search);
  await user.type(search, "Cyton");
  await user.click(screen.getByRole("button", { name: /OpenBCI Cyton/ }));
  expect(screen.queryByText("Sources checked", { exact: false })).not.toBeInTheDocument();
  expect(screen.getByText("Selected device")).toBeVisible();
});

it("matches the words on map links without treating old model numbers as board IDs", async () => {
  const user = userEvent.setup();
  render(<Catalogue />);
  const search = screen.getByRole("searchbox");
  for (const query of ["10", "chest ECG H10", "R-R Polar", "Polar R–R", "H10 RR"]) {
    await user.clear(search);
    await user.type(search, query);
    expect(screen.getByRole("button", { name: "Polar H10" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3 devices");
  }
  await user.clear(search);
  await user.type(search, "Polar PPG");
  expect(screen.getByRole("status")).toHaveTextContent("No matches");
});

it("separates additional layouts, unavailable paths and the adapter with ID zero", async () => {
  const user = userEvent.setup();
  render(<Catalogue reference={evidence} />);
  const select = screen.getByRole("combobox", { name: "BrainFlow support" });
  const search = screen.getByRole("searchbox");
  await user.selectOptions(select, "file");
  const other = () => screen.getByRole("region", { name: "Other board layouts" });
  expect(other()).toHaveTextContent("MuseAthena");
  expect(within(other()).queryByRole("button")).not.toBeInTheDocument();
  expect(screen.queryByText("Polar H10")).not.toBeInTheDocument();
  await user.type(search, "#67");
  expect(screen.getByRole("status").textContent).toBe("0 of 3 devices · 1 additional board layout");
  expect(other()).toHaveTextContent("File replay only");
  await user.clear(search);
  await user.type(search, "#9999");
  expect(screen.getByRole("status")).toHaveTextContent("No matches");
  await user.clear(search);
  await user.selectOptions(select, "neither");
  expect(other()).toHaveTextContent("NotionOSC1");
  expect(other()).toHaveTextContent("No local adapter or file replay");
  await user.selectOptions(select, "adapter");
  await user.type(search, "0");
  expect(screen.queryByRole("region", { name: "Other board layouts" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /OpenBCI/ })).toHaveTextContent("Local adapter and file replay");
  await user.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(search).toHaveValue("");
  expect(select).toHaveValue("");
  expect(screen.getByRole("status")).toHaveTextContent("3 of 3 devices · 2 additional board layouts");
});

it("does not infer replay from a local adapter or link unsafe destinations", async () => {
  const user = userEvent.setup();
  const profile = evidence.profiles[0];
  const reference: DeviceReference = {
    ...evidence,
    profiles: [{
      ...profile,
      sources: {
        ...profile.sources,
        invalid: "not a URL",
        insecure: "http://example.org/",
        "user info": "https://name@example.org/",
        "password field": "https://:value@example.org/",
      },
    }],
    brainflow: {
      ...evidence.brainflow,
      boards: [{ ...evidence.brainflow.boards[0], file_replay: false }],
    },
  };
  render(<Catalogue reference={reference} />);
  expect(screen.getByRole("button", { name: /OpenBCI/ })).toHaveTextContent("Local adapter only");
  await user.click(screen.getByRole("button", { name: "EmotiBit" }));
  const panel = screen.getByRole("region", { name: "Details for EmotiBit" });
  expect(within(panel).getAllByRole("link").map(anchor => anchor.getAttribute("href"))).toEqual(
    Object.values(profile.sources),
  );
});
