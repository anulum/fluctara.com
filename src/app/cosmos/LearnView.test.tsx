// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the Learn library view.

import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LearnEntry, LearnEntryList, LearnIndex } from "@/lib/learn-api";

const learn = vi.hoisted(() => ({ index: vi.fn(), entries: vi.fn(), entry: vi.fn() }));
vi.mock("@/lib/learn-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/learn-api")>()),
  learnApi: learn,
}));

import { EVIDENCE_LABELS, LearnView, isGlyph } from "./LearnView";

const INDEX: LearnIndex = {
  topics: [
    { topic: "sign", count: 12 },
    { topic: "planet", count: 10 },
  ],
  evidence: [
    { evidence: "astronomy", description: "Computed from the ephemeris." },
    { evidence: "cultural_tradition", description: "What astrology holds." },
  ],
  paths: [
    {
      key: "astrology_fundamentals",
      name: "Astrology fundamentals",
      description: "The parts of a chart.",
      steps: [
        { topic: "planet", key: null },
        { topic: "sign", key: "leo" },
      ],
    },
  ],
  gaps: [{ topic: "planet", key: "chiron", name: "Chiron" }],
  disclaimer: "Library disclaimer.",
};

const LIST: LearnEntryList = {
  topic: null,
  query: null,
  entries: [
    {
      id: "sign:leo",
      topic: "sign",
      key: "leo",
      name: "Leo",
      symbol: "♌",
      summary: "The performer.",
      keywords: ["Creativity"],
      evidence: ["astronomy", "cultural_tradition"],
    },
    {
      id: "rhythm:circadian",
      topic: "rhythm",
      key: "circadian",
      name: "Circadian Rhythm",
      symbol: "~24 h",
      summary: "The body clock.",
      keywords: ["Light"],
      evidence: ["established_science"],
    },
  ],
  disclaimer: "Library disclaimer.",
};

const LEO: LearnEntry = {
  ...LIST.entries[0],
  summary_evidence: "cultural_tradition",
  keywords: ["Creativity", "Leadership"],
  sections: [
    {
      heading: "Leo traits",
      evidence: "cultural_tradition",
      text: "",
      items: ["Warm and generous"],
      sources: ["ccw"],
    },
    {
      heading: "What controlled tests found",
      evidence: "established_science",
      text: "Astrologers matched charts at chance level.",
      items: [],
      sources: ["carlson", "ccw"],
    },
  ],
  facts: [
    { label: "Sun enters (UTC)", value: "between 22 July and 23 July", evidence: "astronomy", sources: [] },
    { label: "Ruler", value: "Sun", evidence: "cultural_tradition", sources: ["ccw"] },
  ],
  related: ["planet:sun", "sign:virgo"],
  corrections: ["Dates replaced by computed windows."],
  sources: [
    { key: "ccw", citation: "CCW compilation.", url: "" },
    { key: "carlson", citation: "Carlson 1985.", url: "https://doi.org/10.1038/318419a0" },
  ],
  disclaimer: "Entry disclaimer.",
};

const BARE: LearnEntry = {
  ...LIST.entries[1],
  summary_evidence: "established_science",
  sections: [{ heading: "Key aspects", evidence: "history", text: "Only text.", items: [], sources: [] }],
  facts: [],
  related: [],
  corrections: [],
  sources: [],
  disclaimer: "Entry disclaimer.",
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  learn.index.mockReset().mockResolvedValue(INDEX);
  learn.entries.mockReset().mockResolvedValue(LIST);
  learn.entry.mockReset().mockResolvedValue(LEO);
});

afterEach(() => cleanup());

describe("isGlyph", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(isGlyph("♌")).toBe(true);
    expect(isGlyph("12")).toBe(true);
    expect(isGlyph("")).toBe(false);
    expect(isGlyph("0.5–4 Hz")).toBe(false);
  });
});

describe("LearnView", () => {
  it("shows the overview with labels, paths and gaps, and follows path steps", async () => {
    const select = vi.fn();
    const user = userEvent.setup();
    render(<LearnView entryId={null} onSelect={select} />);
    expect(screen.getByText("Loading the library…")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "How to read the labels" })).toBeInTheDocument();
    expect(screen.getByText("What astrology holds.")).toBeInTheDocument();
    expect(screen.getByText(/Not written yet: Chiron/)).toBeInTheDocument();
    expect(screen.getByText("Library disclaimer.")).toBeInTheDocument();
    const entries = screen.getByRole("list", { name: "Entries" });
    expect(within(entries).getByText("♌")).toBeInTheDocument();
    expect(within(entries).queryByText("~24 h")).toBeNull();
    await user.click(screen.getByRole("button", { name: "leo" }));
    expect(select).toHaveBeenCalledWith("sign:leo");
    await user.click(screen.getByRole("button", { name: "Planets" }));
    expect(screen.getByLabelText("Topic")).toHaveValue("planet");
    await waitFor(() => expect(learn.entries).toHaveBeenLastCalledWith("planet", ""));
    await user.click(within(entries).getByRole("button", { name: /Circadian Rhythm/ }));
    expect(select).toHaveBeenCalledWith("rhythm:circadian");
    expect(screen.queryByRole("button", { name: "Back to the overview" })).toBeNull();
  });

  it("searches, filters and says when nothing matches", async () => {
    const user = userEvent.setup();
    render(<LearnView entryId={null} onSelect={vi.fn()} />);
    await screen.findByRole("heading", { name: "Learning paths" });
    learn.entries.mockResolvedValue({ ...LIST, entries: [] });
    await user.type(screen.getByLabelText("Search the library"), "zz");
    await waitFor(() => expect(learn.entries).toHaveBeenLastCalledWith(null, "zz"));
    expect(await screen.findByText("No entries match.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Topic"), "rhythm");
    await waitFor(() => expect(learn.entries).toHaveBeenLastCalledWith("rhythm", "zz"));
    await user.selectOptions(screen.getByLabelText("Topic"), "");
    await waitFor(() => expect(learn.entries).toHaveBeenLastCalledWith(null, "zz"));
  });

  it("shows an entry with evidence labels, citations, related entries, sources and changes", async () => {
    const select = vi.fn();
    const user = userEvent.setup();
    render(<LearnView entryId="sign:leo" onSelect={select} />);
    expect(await screen.findByRole("heading", { name: "Leo" })).toBeInTheDocument();
    expect(learn.entry).toHaveBeenCalledWith("sign", "leo");
    const article = screen.getByRole("article");
    expect(within(article).getAllByText(EVIDENCE_LABELS.cultural_tradition).length).toBeGreaterThan(1);
    expect(within(article).getByText("between 22 July and 23 July")).toBeInTheDocument();
    expect(within(article).getByText("[2, 1]")).toBeInTheDocument();
    expect(within(article).getByText("Warm and generous")).toBeInTheDocument();
    expect(within(article).getByText("Astrologers matched charts at chance level.")).toBeInTheDocument();
    expect(within(article).getByRole("link", { name: "https://doi.org/10.1038/318419a0" })).toHaveAttribute(
      "target",
      "_blank",
    );
    expect(within(article).getByText("CCW compilation.")).toBeInTheDocument();
    expect(within(article).getByText("Changes from the ported compilation (1)")).toBeInTheDocument();
    expect(within(article).getByText("Entry disclaimer.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Leo/, pressed: true })).toBeInTheDocument();
    const related = screen.getByRole("navigation", { name: "Related entries" });
    await user.click(within(related).getByRole("button", { name: "planet:sun" }));
    expect(select).toHaveBeenCalledWith("planet:sun");
    await user.click(screen.getByRole("button", { name: "Back to the overview" }));
    expect(select).toHaveBeenCalledWith(null);
  });

  it("names related entries it knows and renders an entry without optional parts", async () => {
    learn.entry.mockResolvedValue(BARE);
    const { rerender } = render(<LearnView entryId="rhythm:circadian" onSelect={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "Circadian Rhythm" })).toBeInTheDocument();
    const article = screen.getByRole("article");
    expect(within(article).getByText("~24 h")).toBeInTheDocument();
    expect(within(article).getByText("Only text.")).toBeInTheDocument();
    expect(within(article).queryByRole("navigation")).toBeNull();
    expect(within(article).queryByText(/Changes from/)).toBeNull();
    learn.entry.mockResolvedValue({ ...LEO, symbol: "", related: ["rhythm:circadian"] });
    rerender(<LearnView entryId="sign:leo" onSelect={vi.fn()} />);
    expect(screen.getByText("Loading the entry…")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Leo" })).toBeInTheDocument();
    const related = screen.getByRole("navigation", { name: "Related entries" });
    expect(within(related).getByRole("button", { name: "Circadian Rhythm" })).toBeInTheDocument();
  });

  it("explains gaps and ids that are not entries without asking the backend", async () => {
    const { rerender } = render(<LearnView entryId="planet:chiron" onSelect={vi.fn()} />);
    expect(await screen.findByText(/has no entry yet/)).toHaveTextContent("Chiron has no entry yet.");
    rerender(<LearnView entryId="comet:halley" onSelect={vi.fn()} />);
    expect(screen.getByText("“comet:halley” is not an entry of the library.")).toBeInTheDocument();
    expect(learn.entry).not.toHaveBeenCalled();
  });

  it("reports failures and retries", async () => {
    learn.index.mockRejectedValueOnce(new Error("Library offline"));
    const user = userEvent.setup();
    render(<LearnView entryId={null} onSelect={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Library offline");
    expect(screen.queryByText("Loading the library…")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { name: "Learning paths" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports list and entry failures, including non-Error reasons", async () => {
    learn.entries.mockImplementation((topic: string | null) =>
      topic === "sign" ? Promise.reject("list down") : Promise.resolve(LIST),
    );
    learn.entry.mockRejectedValue(new Error("Entry down"));
    const user = userEvent.setup();
    render(<LearnView entryId="sign:leo" onSelect={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Entry down");
    expect(screen.queryByText("Loading the entry…")).toBeNull();
    await user.selectOptions(screen.getByLabelText("Topic"), "sign");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("list down"));
    learn.entries.mockResolvedValue(LIST);
    learn.entry.mockResolvedValue(LEO);
    learn.index.mockRejectedValueOnce("index down");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("index down"));
  });

  it("reports the other kinds of list and entry failure", async () => {
    learn.entry.mockRejectedValue("entry refused");
    const { unmount } = render(<LearnView entryId="sign:leo" onSelect={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("entry refused");
    unmount();
    learn.entries.mockRejectedValue(new Error("list refused"));
    render(<LearnView entryId={null} onSelect={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("list refused");
  });

  it("ignores answers that arrive after the view has gone", async () => {
    const index = deferred<LearnIndex>();
    const list = deferred<LearnEntryList>();
    const entry = deferred<LearnEntry>();
    learn.index.mockReturnValue(index.promise);
    learn.entries.mockReturnValue(list.promise);
    learn.entry.mockReturnValue(entry.promise);
    const first = render(<LearnView entryId="sign:leo" onSelect={vi.fn()} />);
    first.unmount();
    await act(async () => {
      index.resolve(INDEX);
      list.resolve(LIST);
    });
    const failing = { index: deferred<LearnIndex>(), list: deferred<LearnEntryList>() };
    learn.index.mockReturnValue(failing.index.promise);
    learn.entries.mockReturnValue(failing.list.promise);
    const second = render(<LearnView entryId={null} onSelect={vi.fn()} />);
    second.unmount();
    await act(async () => {
      failing.index.reject(new Error("late"));
      failing.list.reject(new Error("late"));
    });
    learn.index.mockResolvedValue(INDEX);
    learn.entries.mockResolvedValue(LIST);
    const third = render(<LearnView entryId="sign:leo" onSelect={vi.fn()} />);
    await waitFor(() => expect(learn.entry).toHaveBeenCalled());
    third.unmount();
    await act(async () => {
      entry.resolve(LEO);
    });
    const late = deferred<LearnEntry>();
    learn.entry.mockReturnValue(late.promise);
    const fourth = render(<LearnView entryId="sign:leo" onSelect={vi.fn()} />);
    await waitFor(() => expect(learn.entry).toHaveBeenCalledTimes(2));
    fourth.unmount();
    await act(async () => {
      late.reject(new Error("late"));
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
