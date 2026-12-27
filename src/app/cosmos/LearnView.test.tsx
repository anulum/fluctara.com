// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the Learn library view.

import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { learnApi, type LearnEntry } from "@/lib/learn-api";
import { runtimeFetch, startRuntime, stopRuntime, waitForRuntimeRequests } from "../../../tests/neuron-model-runtime";
import { EVIDENCE_LABELS, LearnView, isGlyph } from "./LearnView";

const paths: string[] = [];
let deliver: (path: string, response: Response) => Promise<Response> = async (_, response) => response;

beforeAll(async () => {
  await startRuntime();
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
    const path = url.pathname.slice("/api/v1/learn".length) + url.search;
    paths.push(path);
    const receive = deliver;
    return receive(path, await runtimeFetch(input, init));
  };
});
afterEach(async () => {
  cleanup();
  await waitForRuntimeRequests();
  paths.length = 0;
  deliver = async (_, response) => response;
});
afterAll(stopRuntime);

/** Keep the chosen entry the way the cosmos page does, so that a click opens it. */
function Library({ start = null }: { start?: string | null }) {
  const [entryId, setEntryId] = useState(start);
  return <LearnView entryId={entryId} onSelect={setEntryId} />;
}

describe("isGlyph", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(isGlyph("♌")).toBe(true);
    expect(isGlyph("12")).toBe(true);
    expect(isGlyph("")).toBe(false);
    expect(isGlyph("0.5–4 Hz")).toBe(false);
  });
});

describe("LearnView", () => {
  it("opens a path step and changes the entries when a topic is selected", async () => {
    const user = userEvent.setup();
    const index = await learnApi.index();
    const flower = await learnApi.entry("sacred_geometry", "flower_of_life");
    render(<Library />);
    expect(screen.getByText("Loading the library…")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "How to read the labels" })).toBeInTheDocument();
    expect(screen.getByText(index.evidence[0].description)).toBeInTheDocument();
    expect(screen.getByText(/Not written yet: .*Chiron/)).toBeInTheDocument();
    expect(screen.getByText(index.disclaimer)).toBeInTheDocument();
    const entries = within(screen.getByRole("list", { name: "Entries" }));
    expect(await entries.findByText("♌")).toBeInTheDocument();
    expect(entries.queryByText("~24 h")).toBeNull();
    expect(screen.queryByRole("button", { name: "Back to the overview" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "flower of life" }));
    expect(await screen.findByRole("heading", { name: flower.name })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to the overview" }));
    await user.click(await screen.findByRole("button", { name: "Planets" }));
    expect(screen.getByLabelText("Topic")).toHaveValue("planet");
    await waitFor(() => expect(entries.queryByText("Circadian Rhythm")).toBeNull());
    expect(entries.getByText("Sun")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Topic"), "rhythm");
    await user.click(await entries.findByText("Circadian Rhythm"));
    expect(await screen.findByRole("heading", { name: "Circadian Rhythm" })).toBeInTheDocument();
  });

  it("searches, filters and says when nothing matches", async () => {
    const user = userEvent.setup();
    render(<Library />);
    await screen.findByText("Circadian Rhythm");
    const search = screen.getByLabelText("Search the library");
    await user.type(search, "zz");
    expect(await screen.findByText("No entries match.")).toBeInTheDocument();
    expect(paths).toContain("/entries?q=zz");
    expect(paths).not.toContain("/entries?q=z");
    await user.selectOptions(screen.getByLabelText("Topic"), "rhythm");
    expect(paths).toContain("/entries?topic=rhythm&q=zz");
    await user.selectOptions(screen.getByLabelText("Topic"), "");
    expect(paths.at(-1)).toBe("/entries?q=zz");
    await user.clear(search);
    expect(await screen.findByText("Circadian Rhythm")).toBeInTheDocument();
  });

  it("shows evidence, numbered citations, related entries, sources and changes", async () => {
    const user = userEvent.setup();
    const leo = await learnApi.entry("sign", "leo");
    render(<Library start="sign:leo" />);
    expect(await screen.findByRole("heading", { name: "Leo" })).toBeInTheDocument();
    const article = within(screen.getByRole("article"));
    expect(article.getAllByText(EVIDENCE_LABELS.cultural_tradition).length).toBeGreaterThan(1);
    expect(article.getByText(/120°–150°/)).toBeInTheDocument();
    const cited = leo.sections.find((section) => section.sources.length > 1)!;
    const numbers = cited.sources.map((key) => leo.sources.findIndex((source) => source.key === key) + 1);
    expect(within(article.getByRole("region", { name: cited.heading })).getByText("[" + numbers.join(", ") + "]")).toBeInTheDocument();
    expect(article.getByText("Warm and generous")).toBeInTheDocument();
    for (const source of leo.sources) {
      expect(article.getByText(source.citation)).toBeInTheDocument();
      if (source.url) expect(article.getByRole("link", { name: source.url })).toHaveAttribute("target", "_blank");
    }
    expect(article.getByText("Changes from the ported compilation (1)")).toBeInTheDocument();
    expect(article.getByText(leo.disclaimer)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Leo/, pressed: true })).toBeInTheDocument();
    const related = screen.getByRole("navigation", { name: "Related entries" });
    await user.click(within(related).getByRole("button", { name: "Sun" }));
    expect(await screen.findByRole("heading", { name: "Sun" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to the overview" }));
    expect(await screen.findByRole("heading", { name: "Learning paths" })).toBeInTheDocument();
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("handles a partial delivery and resolves related names on the next entry", async () => {
    // Every current entry has sources. Exercise a missing section separately
    // by withholding optional fields from the actual answer.
    const next = Promise.withResolvers<void>();
    deliver = async (path, response) => {
      if (path === "/entries/sign/leo") await next.promise;
      if (path === "/entries/rhythm/circadian") {
        const entry: LearnEntry = await response.json();
        return Response.json({ ...entry, facts: [], related: [], sources: [], corrections: [] });
      }
      if (path === "/entries") {
        const list = await response.json();
        return Response.json({ ...list, entries: list.entries.filter(({ id }: { id: string }) => id !== "planet:sun") });
      }
      return response;
    };
    const user = userEvent.setup();
    render(<Library start="rhythm:circadian" />);
    expect(await screen.findByRole("heading", { name: "Circadian Rhythm" })).toBeInTheDocument();
    const article = within(screen.getByRole("article"));
    expect(article.getByText("~24 h")).toBeInTheDocument();
    expect(article.queryByRole("navigation")).toBeNull();
    expect(article.queryByText(/Changes from/)).toBeNull();
    expect(article.queryByText("Sources")).toBeNull();
    await user.click(within(screen.getByRole("list", { name: "Entries" })).getByText("Leo"));
    expect(screen.getByText("Loading the entry…")).toBeInTheDocument();
    next.resolve();
    const related = await screen.findByRole("navigation", { name: "Related entries" });
    expect(within(related).getByRole("button", { name: "planet:sun" })).toBeInTheDocument();
    expect(within(related).getByRole("button", { name: "Virgo" })).toBeInTheDocument();
  });

  it("explains gaps and invalid ids without a detail request", async () => {
    const { unmount } = render(<Library start="planet:chiron" />);
    expect(await screen.findByText(/has no entry yet/)).toHaveTextContent("Chiron has no entry yet.");
    unmount();
    render(<Library start="comet:halley" />);
    expect(await screen.findByText("“comet:halley” is not an entry of the library.")).toBeInTheDocument();
    expect(paths.some((path) => path.startsWith("/entries/"))).toBe(false);
  });

  it("reports failures and retries", async () => {
    deliver = async (path, response) => {
      if (path === "") throw new Error("Library offline");
      return response;
    };
    const user = userEvent.setup();
    render(<Library />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Library offline");
    expect(screen.queryByText("Loading the library…")).toBeNull();
    deliver = async (_, response) => response;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { name: "Learning paths" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reports list and entry failures, including non-Error reasons", async () => {
    deliver = async (path, response) => {
      if (path === "/entries/sign/leo") throw new Error("Entry down");
      if (path === "/entries?topic=sign") return Promise.reject("list down");
      return response;
    };
    const user = userEvent.setup();
    render(<Library start="sign:leo" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Entry down");
    expect(screen.queryByText("Loading the entry…")).toBeNull();
    await user.selectOptions(screen.getByLabelText("Topic"), "sign");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The library could not be read."));
    deliver = async (path, response) => path === "" ? Promise.reject(new Error("Index down")) : response;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Index down"));
  });

  it("reports the other kinds of list and entry failure", async () => {
    deliver = async (path, response) => path === "/entries/sign/leo" ? Promise.reject("entry refused") : response;
    const { unmount } = render(<Library start="sign:leo" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("The library could not be read.");
    unmount();
    deliver = async (path, response) => {
      if (path === "/entries") throw new Error("list refused");
      return response;
    };
    render(<Library />);
    expect(await screen.findByRole("alert")).toHaveTextContent("list refused");
  });

  it("ignores answers that arrive after the view has gone", async () => {
    for (const detail of [false, true]) {
      for (const fail of [false, true]) {
        const gate = Promise.withResolvers<void>();
        const pending: string[] = [];
        deliver = async (path, response) => {
          if (detail && path !== "/entries/sign/leo") return response;
          pending.push(path);
          await gate.promise;
          if (fail) throw new Error("late");
          return response;
        };
        const view = render(<Library start="sign:leo" />);
        await waitFor(() => expect(pending).toHaveLength(detail ? 1 : 3));
        view.unmount();
        await act(async () => {
          gate.resolve();
          await waitForRuntimeRequests();
        });
        expect(screen.queryByRole("alert")).toBeNull();
      }
    }
  });
});
