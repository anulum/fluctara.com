// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Experimental Lab public-surface tests
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LabExploration } from "@/lib/cosmic-lab-api";
import { buildLabContent, EMPTY_LAB_DRAFT, type LabDraft } from "./lab-form";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "owner", email: "owner@example.test", display_name: "Owner" } as object | null,
  hydrated: true,
}));
const labApi = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  revise: vi.fn(),
  delete: vi.fn(),
  audition: vi.fn(),
  bundle: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => <div>Application header</div> }));
vi.mock("@/lib/cosmic-lab-api", () => ({ cosmicLabApi: labApi }));

import CosmicLabPage from "./page";

const DRAFT: LabDraft = {
  ...EMPTY_LAB_DRAFT,
  title: "First exploration",
  question: "Is order audible?",
  rationale: "Monotonic mapping.",
  falsification: "Order cannot be identified.",
  limitations: "Representation only.",
  datasetId: "dataset.first",
  sourceRecordId: "record.first",
  sourceId: "owner.first",
  provenanceNote: "Owner supplied values.",
};

function exploration(id: string, title: string, revision = 1): LabExploration {
  return {
    exploration_id: id,
    revision,
    revision_count: revision,
    snapshot: {
      schema_id: "fluctara.cosmic-lab-exploration.v1",
      evidence_label: "exploratory_not_validated",
      content: buildLabContent({ ...DRAFT, title }, "2026-08-26T12:00:00.000Z"),
    },
    content_sha256: "a".repeat(64),
    created_at: "2026-08-26T12:00:00Z",
    updated_at: "2026-08-26T12:00:00Z",
    promotion_allowed: false,
    public_sharing_allowed: false,
    authority: "private exploration only",
  };
}

const FIRST = exploration("lab.first", "First exploration");
const SECOND = exploration("lab.second", "Second exploration");
const REVISED = exploration("lab.first", "First exploration revised", 2);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

async function fillRequiredForm(user: ReturnType<typeof userEvent.setup>) {
  const values: Array<[string, string]> = [
    ["Exploration title", DRAFT.title],
    ["Falsifiable question", DRAFT.question],
    ["Rationale", DRAFT.rationale],
    ["What would falsify it?", DRAFT.falsification],
    ["Known limitations", DRAFT.limitations],
    ["Dataset ID", DRAFT.datasetId],
    ["Source record ID", DRAFT.sourceRecordId],
    ["Source ID", DRAFT.sourceId],
    ["Provenance note", DRAFT.provenanceNote],
  ];
  for (const [label, value] of values) {
    const control = screen.getByLabelText(label);
    await user.clear(control);
    await user.paste(value);
    expect(control).toHaveValue(value);
  }
}

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "owner", email: "owner@example.test", display_name: "Owner" };
  authState.hydrated = true;
  labApi.list.mockReset().mockResolvedValue({ items: [], count: 0 });
  labApi.create.mockReset().mockResolvedValue(FIRST);
  labApi.revise.mockReset().mockResolvedValue(REVISED);
  labApi.delete.mockReset().mockResolvedValue({ deleted: true });
  labApi.audition.mockReset().mockResolvedValue(new Blob(["audition"]));
  labApi.bundle.mockReset().mockResolvedValue(new Blob(["bundle"]));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:lab");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CosmicLabPage", () => {
  it("waits for hydration and redirects a confirmed anonymous user", () => {
    authState.user = null;
    authState.hydrated = false;
    const { rerender } = render(<CosmicLabPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
    authState.hydrated = true;
    rerender(<CosmicLabPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("shows the private boundary, empty state, load errors, and ignores a late unmounted load", async () => {
    const { unmount } = render(<CosmicLabPage />);
    expect(screen.getByRole("heading", { name: "Build a traceable question, not a claim" })).toBeInTheDocument();
    expect(await screen.findByText("No private explorations yet.")).toBeInTheDocument();
    expect(screen.getByText(/Public\/community sharing is disabled/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read the separate claim-review boundary" })).toHaveAttribute(
      "href",
      "/evidence/claims",
    );
    unmount();

    labApi.list.mockRejectedValueOnce("offline");
    render(<CosmicLabPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Experimental Lab is unavailable");
    cleanup();

    const late = deferred<{ items: LabExploration[]; count: number }>();
    labApi.list.mockReturnValueOnce(late.promise);
    const pending = render(<CosmicLabPage />);
    pending.unmount();
    await act(async () => late.resolve({ items: [FIRST], count: 1 }));

    const lateFailure = deferred<{ items: LabExploration[]; count: number }>();
    labApi.list.mockReturnValueOnce(lateFailure.promise);
    const failing = render(<CosmicLabPage />);
    failing.unmount();
    await act(async () => lateFailure.reject(new Error("late failure")));
  });

  it("creates a private exploration and reports client and service failures", async () => {
    const user = userEvent.setup();
    const save = deferred<LabExploration>();
    labApi.create.mockReturnValueOnce(save.promise);
    render(<CosmicLabPage />);
    await fillRequiredForm(user);
    await user.click(screen.getByRole("button", { name: "Save private exploration" }));
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await act(async () => save.resolve(FIRST));
    expect(await screen.findByText("Private exploration saved")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "First exploration" })).toBeInTheDocument();
    expect(labApi.create).toHaveBeenCalledWith(
      expect.stringMatching(/^lab-create-/),
      expect.objectContaining({ title: "First exploration" }),
    );

    await fillRequiredForm(user);
    await user.clear(screen.getByLabelText("Exploration title"));
    await user.type(screen.getByLabelText("Exploration title"), "Invalid numbers");
    await user.clear(screen.getByLabelText("Start value"));
    await user.type(screen.getByLabelText("Start value"), "1");
    await user.clear(screen.getByLabelText("End value"));
    await user.type(screen.getByLabelText("End value"), "1");
    await user.click(screen.getByRole("button", { name: "Save private exploration" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Start and end values must differ");

    await user.clear(screen.getByLabelText("End value"));
    await user.type(screen.getByLabelText("End value"), "2");
    labApi.create.mockRejectedValueOnce("service offline");
    await user.click(screen.getByRole("button", { name: "Save private exploration" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Experimental Lab is unavailable");
  });

  it("loads, cancels, and saves an immutable revision without replacing siblings", async () => {
    const user = userEvent.setup();
    labApi.list.mockResolvedValueOnce({ items: [FIRST, SECOND], count: 2 });
    render(<CosmicLabPage />);
    const firstArticle = (await screen.findByRole("heading", { name: "First exploration" })).closest("article")!;
    await user.click(within(firstArticle).getByRole("button", { name: "Revise" }));
    expect(screen.getByText("Editing revision 1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel edit" }));
    expect(screen.getByRole("button", { name: "Save private exploration" })).toBeInTheDocument();

    await user.click(within(firstArticle).getByRole("button", { name: "Revise" }));
    const title = screen.getByLabelText("Exploration title");
    await user.clear(title);
    await user.type(title, "First exploration revised");
    await user.click(screen.getByRole("button", { name: "Save immutable revision" }));
    expect(await screen.findByText("Exploration revision saved")).toBeInTheDocument();
    expect(labApi.revise).toHaveBeenCalledWith(
      "lab.first",
      1,
      expect.stringMatching(/^lab-revise-/),
      expect.objectContaining({ title: "First exploration revised" }),
    );
    expect(screen.getByRole("heading", { name: "First exploration revised" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Second exploration" })).toBeInTheDocument();

    const revisedArticle = screen.getByRole("heading", { name: "First exploration revised" }).closest("article")!;
    await user.click(within(revisedArticle).getByRole("button", { name: "Revise" }));
    labApi.revise.mockRejectedValueOnce(new Error("Revision conflict"));
    await user.click(screen.getByRole("button", { name: "Save immutable revision" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Revision conflict");
  });

  it("confirms deletion, handles a failed deletion, and removes only its target", async () => {
    const user = userEvent.setup();
    labApi.list.mockResolvedValueOnce({ items: [FIRST, SECOND], count: 2 });
    render(<CosmicLabPage />);
    const firstArticle = (await screen.findByRole("heading", { name: "First exploration" })).closest("article")!;
    await user.click(within(firstArticle).getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep exploration" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(within(firstArticle).getByRole("button", { name: "Delete" }));
    const deletion = deferred<object>();
    labApi.delete.mockReturnValueOnce(deletion.promise);
    await user.click(screen.getByRole("button", { name: "Delete permanently" }));
    expect(screen.getByRole("button", { name: "Delete permanently" })).toBeDisabled();
    await act(async () => deletion.resolve({ deleted: true }));
    expect(await screen.findByText(/only value-free deletion evidence remains/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "First exploration" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Second exploration" })).toBeInTheDocument();

    const secondArticle = screen.getByRole("heading", { name: "Second exploration" }).closest("article")!;
    await user.click(within(secondArticle).getByRole("button", { name: "Delete" }));
    labApi.delete.mockRejectedValueOnce(new Error("Delete conflict"));
    await user.click(screen.getByRole("button", { name: "Delete permanently" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Delete conflict");
  });

  it("downloads both non-autoplay artefacts and reports download errors", async () => {
    const user = userEvent.setup();
    labApi.list.mockResolvedValueOnce({ items: [FIRST], count: 1 });
    render(<CosmicLabPage />);
    const article = (await screen.findByRole("heading", { name: "First exploration" })).closest("article")!;
    await user.click(within(article).getByRole("button", { name: "Download audition" }));
    expect(await screen.findByText("Audition downloaded")).toBeInTheDocument();
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:lab");

    await user.click(within(article).getByRole("button", { name: "Export bundle" }));
    expect(await screen.findByText("Reproducibility bundle downloaded")).toBeInTheDocument();
    expect(labApi.bundle).toHaveBeenCalledWith("lab.first");

    labApi.audition.mockRejectedValueOnce(new Error("Renderer unavailable"));
    await user.click(within(article).getByRole("button", { name: "Download audition" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Renderer unavailable");
  });

  it("isolates explorations, editor drafts, delete modal, and pending downloads across account switches", async () => {
    const user = userEvent.setup();
    const bobList = deferred<{ items: LabExploration[]; count: number }>();
    const aliceBundle = deferred<Blob>();
    labApi.list
      .mockResolvedValueOnce({ items: [FIRST], count: 1 })
      .mockImplementationOnce(() => bobList.promise);
    labApi.bundle.mockImplementationOnce(() => aliceBundle.promise);

    const { rerender } = render(<CosmicLabPage />);
    const article = (await screen.findByRole("heading", { name: "First exploration" })).closest("article")!;
    await user.click(within(article).getByRole("button", { name: "Revise" }));
    await user.click(within(article).getByRole("button", { name: "Export bundle" }));
    await user.click(within(article).getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Revise First exploration" })).toBeInTheDocument();

    authState.user = { id: "other-owner", email: "other@example.test", display_name: "Other" };
    rerender(<CosmicLabPage />);

    expect(screen.queryByRole("heading", { name: "First exploration" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Revise First exploration" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "New exploration" })).toBeInTheDocument();

    await act(async () => aliceBundle.resolve(new Blob(["alice-private-bundle"])));
    expect(URL.createObjectURL).not.toHaveBeenCalled();

    await act(async () => bobList.resolve({ items: [SECOND], count: 1 }));
    expect(await screen.findByRole("heading", { name: "Second exploration" })).toBeInTheDocument();
  });

  it("resets the revision editor when deleting the exploration currently being edited", async () => {
    const user = userEvent.setup();
    labApi.list.mockResolvedValueOnce({ items: [FIRST, SECOND], count: 2 });
    render(<CosmicLabPage />);
    const firstArticle = (await screen.findByRole("heading", { name: "First exploration" })).closest("article")!;
    await user.click(within(firstArticle).getByRole("button", { name: "Revise" }));
    expect(screen.getByRole("heading", { name: "Revise First exploration" })).toBeInTheDocument();

    await user.click(within(firstArticle).getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete permanently" }));
    expect(await screen.findByText(/only value-free deletion evidence remains/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "New exploration" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save private exploration" })).toBeInTheDocument();
    expect(screen.getByLabelText("Exploration title")).toHaveValue("");
  });

  it("suppresses late settlements across submit, delete, and download on unmount", async () => {
    const user = userEvent.setup();

    const pendingCreate = deferred<LabExploration>();
    labApi.create.mockImplementationOnce(() => pendingCreate.promise);
    const viewCreate = render(<CosmicLabPage />);
    await fillRequiredForm(user);
    await user.click(screen.getByRole("button", { name: "Save private exploration" }));
    viewCreate.unmount();
    await act(async () => pendingCreate.resolve(FIRST));

    const failingCreate = deferred<LabExploration>();
    labApi.create.mockImplementationOnce(() => failingCreate.promise);
    const viewCreateFail = render(<CosmicLabPage />);
    await fillRequiredForm(user);
    await user.click(screen.getByRole("button", { name: "Save private exploration" }));
    viewCreateFail.unmount();
    await act(async () => failingCreate.reject(new Error("late save error")));

    const pendingDelete = deferred<object>();
    labApi.list.mockResolvedValueOnce({ items: [FIRST], count: 1 });
    labApi.delete.mockImplementationOnce(() => pendingDelete.promise);
    const viewDelete = render(<CosmicLabPage />);
    const articleDel = (await screen.findByRole("heading", { name: "First exploration" })).closest("article")!;
    await user.click(within(articleDel).getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete permanently" }));
    viewDelete.unmount();
    await act(async () => pendingDelete.resolve({ deleted: true }));

    const failingDelete = deferred<object>();
    labApi.list.mockResolvedValueOnce({ items: [FIRST], count: 1 });
    labApi.delete.mockImplementationOnce(() => failingDelete.promise);
    const viewDeleteFail = render(<CosmicLabPage />);
    const articleDelFail = (await screen.findByRole("heading", { name: "First exploration" })).closest("article")!;
    await user.click(within(articleDelFail).getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete permanently" }));
    viewDeleteFail.unmount();
    await act(async () => failingDelete.reject(new Error("late delete error")));

    const failingDownload = deferred<Blob>();
    labApi.list.mockResolvedValueOnce({ items: [FIRST], count: 1 });
    labApi.audition.mockImplementationOnce(() => failingDownload.promise);
    const viewDownloadFail = render(<CosmicLabPage />);
    const articleDl = (await screen.findByRole("heading", { name: "First exploration" })).closest("article")!;
    await user.click(within(articleDl).getByRole("button", { name: "Download audition" }));
    viewDownloadFail.unmount();
    await act(async () => failingDownload.reject(new Error("late download error")));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
