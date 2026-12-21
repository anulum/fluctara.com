// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Personal Experiment Studio page tests

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExperimentPrerequisites, StudySnapshot } from "@/lib/experiment-studio-api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const auth = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as object | null,
  hydrated: true,
}));
const api = vi.hoisted(() => ({ prerequisites: vi.fn(), listStudies: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({ useAuth: () => auth }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => <div>Header</div> }));
vi.mock("@/lib/experiment-studio-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/experiment-studio-api")>()),
  experimentStudioApi: api,
}));
vi.mock("@/components/experiment-studio/StudyBuilder", () => ({
  StudyBuilder: ({ onCreated }: { onCreated: (study: StudySnapshot) => void }) => (
    <button onClick={() => onCreated(updatedStudy)}>Create from builder</button>
  ),
}));
vi.mock("@/components/experiment-studio/StudyWorkspace", () => ({
  StudyWorkspace: ({
    study,
    onUpdated,
    onBack,
  }: {
    study: StudySnapshot;
    onUpdated: (study: StudySnapshot) => void;
    onBack: () => void;
  }) => (
    <div>
      <p>Workspace {study.protocol.title}</p>
      <button onClick={() => onUpdated(updatedStudy)}>Update study</button>
      <button onClick={onBack}>Back to list</button>
    </div>
  ),
}));

import ExperimentsPage from "./page";

const study = {
  protocol: {
    study_id: "study-one",
    title: "First comparison",
    programme_a: { name: "Calm" },
    programme_b: { name: "Focus" },
  },
  status: "active",
  updated_at: "2026-08-27T17:00:00Z",
} as StudySnapshot;
const updatedStudy = {
  ...study,
  protocol: { ...study.protocol, study_id: "study-two", title: "New comparison" },
} as StudySnapshot;

beforeEach(() => {
  router.replace.mockReset();
  auth.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  auth.hydrated = true;
  api.prerequisites.mockResolvedValue({ programmes: [], registries: [] });
  api.listStudies.mockResolvedValue([study]);
});
afterEach(() => {
  cleanup();
  api.prerequisites.mockReset();
  api.listStudies.mockReset();
});

describe("ExperimentsPage", () => {
  it("redirects signed-out users only after hydration", () => {
    auth.user = null;
    render(<ExperimentsPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
    cleanup();
    router.replace.mockReset();
    auth.hydrated = false;
    render(<ExperimentsPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("loads studies, opens a workspace, and returns to the list", async () => {
    const user = userEvent.setup();
    render(<ExperimentsPage />);
    expect(await screen.findByRole("button", { name: /First comparison/ })).toBeInTheDocument();
    expect(screen.getByText("N-of-1 Experiment Studio")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /First comparison/ }));
    expect(screen.getByText("Workspace First comparison")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to list" }));
    expect(screen.getByText("Your studies")).toBeInTheDocument();
  });

  it("upserts newly created and updated studies", async () => {
    const user = userEvent.setup();
    render(<ExperimentsPage />);
    await screen.findByText("Create from builder");
    await user.click(screen.getByRole("button", { name: "Create from builder" }));
    expect(screen.getByText("Workspace New comparison")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Update study" }));
    await user.click(screen.getByRole("button", { name: "Back to list" }));
    expect(screen.getByRole("button", { name: /New comparison/ })).toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    api.listStudies.mockResolvedValue([]);
    render(<ExperimentsPage />);
    expect(await screen.findByText(/No studies yet/)).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
  });

  it("reports and retries Error and non-Error loading failures", async () => {
    const user = userEvent.setup();
    api.prerequisites.mockRejectedValueOnce(new Error("Registry offline"));
    render(<ExperimentsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Registry offline");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Create from builder")).toBeInTheDocument();
    cleanup();

    api.prerequisites.mockRejectedValueOnce("offline");
    api.listStudies.mockResolvedValueOnce([]);
    render(<ExperimentsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load Experiment Studio",
    );
  });

  it("keeps an open study when the same account refreshes its profile", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ExperimentsPage />);
    await user.click(await screen.findByRole("button", { name: /First comparison/ }));

    auth.user = { id: "1", email: "a@b.c", display_name: "Updated" };
    rerender(<ExperimentsPage />);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(screen.getByText("Workspace First comparison")).toBeInTheDocument();
    expect(api.listStudies).toHaveBeenCalledTimes(1);
  });

  it("clears an open study workspace and prior studies when switching accounts", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ExperimentsPage />);
    await user.click(await screen.findByRole("button", { name: /First comparison/ }));
    expect(screen.getByText("Workspace First comparison")).toBeInTheDocument();

    auth.user = { id: "2", email: "second@b.c", display_name: "Second" };
    api.listStudies.mockResolvedValueOnce([updatedStudy]);
    rerender(<ExperimentsPage />);
    expect(screen.queryByText("Workspace First comparison")).not.toBeInTheDocument();

    expect(await screen.findByRole("button", { name: /New comparison/ })).toBeInTheDocument();
    expect(screen.queryByText("Workspace First comparison")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /First comparison/ })).not.toBeInTheDocument();
  });

  it("discards a stale study load that resolves after switching accounts", async () => {
    let resolveFirst!: (value: ExperimentPrerequisites) => void;
    const firstPrereqs = new Promise<ExperimentPrerequisites>((resolve) => {
      resolveFirst = resolve;
    });
    api.prerequisites.mockReturnValueOnce(firstPrereqs);
    api.listStudies.mockResolvedValueOnce([study]);

    const { rerender } = render(<ExperimentsPage />);
    await waitFor(() => expect(api.prerequisites).toHaveBeenCalledTimes(1));

    auth.user = { id: "2", email: "second@b.c", display_name: "Second" };
    api.prerequisites.mockResolvedValueOnce({ programmes: [], registries: [] });
    api.listStudies.mockResolvedValueOnce([updatedStudy]);
    rerender(<ExperimentsPage />);
    expect(await screen.findByRole("button", { name: /New comparison/ })).toBeInTheDocument();

    await act(async () => {
      resolveFirst({ programmes: [], registries: [] } as unknown as ExperimentPrerequisites);
      await firstPrereqs;
    });

    expect(screen.getByRole("button", { name: /New comparison/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /First comparison/ })).not.toBeInTheDocument();
  });

  it("discards a stale load failure that rejects after switching accounts", async () => {
    let rejectFirst!: (reason?: unknown) => void;
    const firstPrereqs = new Promise<ExperimentPrerequisites>((_, reject) => {
      rejectFirst = reject;
    });
    api.prerequisites.mockReturnValueOnce(firstPrereqs);
    api.listStudies.mockResolvedValueOnce([study]);

    const { rerender } = render(<ExperimentsPage />);
    await waitFor(() => expect(api.prerequisites).toHaveBeenCalledTimes(1));

    auth.user = { id: "2", email: "second@b.c", display_name: "Second" };
    api.prerequisites.mockResolvedValueOnce({ programmes: [], registries: [] });
    api.listStudies.mockResolvedValueOnce([updatedStudy]);
    rerender(<ExperimentsPage />);
    expect(await screen.findByRole("button", { name: /New comparison/ })).toBeInTheDocument();

    await act(async () => {
      rejectFirst(new Error("Stale registry failure"));
      await firstPrereqs.catch(() => undefined);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /New comparison/ })).toBeInTheDocument();
  });
});
