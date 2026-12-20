// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Purchase library page tests

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PurchaseLibraryPage from "./page";
import {
  DownloadInterruptedError,
  downloadVerifiedAsset,
  issueDeliveryTicket,
  listEntitledAssets,
  listOrders,
  purchaseExport,
} from "@/lib/commerce";
import { openOfflineAsset } from "@/lib/offline-vault";

const { authState, replace, sealOfflineAsset, vault } = vi.hoisted(() => ({
  authState: {
    user: { id: "alice", display_name: "Alice" } as {
      id: string;
      display_name: string;
    } | null,
    hydrated: true,
  },
  replace: vi.fn(),
  sealOfflineAsset: vi.fn(),
  vault: {
    put: vi.fn(),
    get: vi.fn(),
    list: vi.fn(),
    remove: vi.fn(),
    clear: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => <div>Header</div> }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));
vi.mock("@/lib/commerce", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/commerce")>();
  return {
    ...actual,
    listOrders: vi.fn(),
    listEntitledAssets: vi.fn(),
    issueDeliveryTicket: vi.fn(),
    downloadVerifiedAsset: vi.fn(),
    purchaseExport: vi.fn(),
  };
});
vi.mock("@/lib/offline-vault", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/offline-vault")>();
  return {
    ...actual,
    BrowserOfflineVault: class {
      put = vault.put;
      get = vault.get;
      list = vault.list;
      remove = vault.remove;
      clear = vault.clear;
    },
    sealOfflineAsset,
    openOfflineAsset: vi.fn(),
  };
});

const listOrdersMock = vi.mocked(listOrders);
const listAssetsMock = vi.mocked(listEntitledAssets);
const issueMock = vi.mocked(issueDeliveryTicket);
const downloadMock = vi.mocked(downloadVerifiedAsset);
const exportMock = vi.mocked(purchaseExport);
const openMock = vi.mocked(openOfflineAsset);

const entitlement = {
  entitlement_id: "entitlement-one",
  order_id: "order-one",
  programme_id: "programme-one",
  programme_version: "1.0.0",
  state: "active" as const,
  updated_at: "2026-08-09T02:00:00Z",
};
const asset = {
  asset_id: "asset-one",
  programme_id: "programme-one",
  programme_version: "1.0.0",
  role: "source_master",
  artifact_sha256: "a".repeat(64),
  media_type: "audio/flac",
  byte_length: 24,
  codec: null,
  locale: null,
};
const issued = {
  ticket: {
    delivery_id: "delivery-one",
    entitlement_id: entitlement.entitlement_id,
    asset,
    state: "active" as const,
    request_count: 0,
    served_ranges: [],
    expires_at: "2026-08-09T02:15:00Z",
    created_at: "2026-08-09T02:00:00Z",
    updated_at: "2026-08-09T02:00:00Z",
    completed_at: null,
  },
  token: "ticket-token-material",
  download_path: "/api/v1/order-delivery/delivery-one",
};
const record = {
  schema: "fluctara.offline-vault.v1" as const,
  entitlement_id: entitlement.entitlement_id,
  entitlement_last_verified_at: "2026-08-09T02:00:00Z",
  offline_notice:
    "Offline access is a last-verified purchase snapshot, not proof of current entitlement. Reconnect to refresh refunds, revocations, migrations, and safety notices." as const,
  asset,
  kdf: {
    name: "PBKDF2" as const,
    hash: "SHA-256" as const,
    iterations: 250_000,
    salt_base64: "salt",
  },
  cipher: { name: "AES-GCM" as const, iv_base64: "iv" },
  ciphertext_base64: "ciphertext",
};

beforeEach(() => {
  vi.resetAllMocks();
  authState.user = { id: "alice", display_name: "Alice" };
  authState.hydrated = true;
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    value: () => "uuid-one",
    configurable: true,
  });
  HTMLAnchorElement.prototype.click = vi.fn();
  listOrdersMock.mockResolvedValue([
    {
      order: {
        order_id: "order-one",
        sku_id: "sku-one",
        programme_id: "programme-one",
        programme_version: "1.0.0",
        currency: "CHF",
        unit_amount_minor: 4900,
        state: "fulfilled",
        updated_at: "2026-08-09T02:00:00Z",
      },
      entitlements: [entitlement],
      payment_attempts: [],
      grants: [],
      events: [],
    },
  ]);
  listAssetsMock.mockResolvedValue([asset]);
  vault.list.mockResolvedValue([]);
  vault.put.mockResolvedValue(undefined);
  vault.remove.mockResolvedValue(undefined);
  issueMock.mockResolvedValue(issued);
  downloadMock.mockResolvedValue({
    asset,
    bytes: new Uint8Array(24),
    verified_at: "2026-08-09T02:00:00Z",
  });
  sealOfflineAsset.mockResolvedValue(record);
  exportMock.mockResolvedValue({
    export: {
      schema_name: "fluctara.purchase-export.v1",
      subject_user_id: "alice",
      exported_at: "2026-08-09T02:00:00Z",
      orders: [],
      assets: [],
    },
    export_sha256: "b".repeat(64),
  });
  openMock.mockResolvedValue({
    asset,
    bytes: new Uint8Array(24),
    verified_at: "2026-08-09T02:00:00Z",
  });
  URL.createObjectURL = vi.fn(() => "blob:asset");
  URL.revokeObjectURL = vi.fn();
});

describe("PurchaseLibraryPage", () => {
  it("loads real entitlements and encrypts a verified download", async () => {
    vault.list.mockImplementation(async () => (vault.put.mock.calls.length ? [record] : []));
    downloadMock.mockImplementation(async (_issued, _checkpoint, onProgress) => {
      onProgress?.(12, 24);
      return {
        asset,
        bytes: new Uint8Array(24),
        verified_at: "2026-08-09T02:00:00Z",
      };
    });
    render(<PurchaseLibraryPage />);
    expect(await screen.findByText("asset-one")).toBeInTheDocument();
    await userEvent.type(
      screen.getByLabelText("Offline vault passphrase", { selector: "input" }),
      "correct horse battery staple",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save encrypted offline" }));
    await waitFor(() => expect(issueMock).toHaveBeenCalledWith("entitlement-one", "asset-one", "library.uuid-one"));
    expect(downloadMock).toHaveBeenCalledWith(issued, undefined, expect.any(Function));
    expect(sealOfflineAsset).toHaveBeenCalledWith(
      "correct horse battery staple",
      "entitlement-one",
      expect.objectContaining({ asset }),
    );
    expect(vault.put).toHaveBeenCalledWith(record);
    expect(await screen.findByText(/verified and encrypted/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveValue(50);
  });

  // C4 holds real ticket and file responses across login. A network gate cannot
  // interleave React teardown between an already fulfilled promise and its next
  // microtask. Check those exact local handoffs here as well. In particular the
  // final IndexedDB guard can hide an unnecessary call to WebCrypto in C4.
  it.each(["ticket", "verified bytes"])("stops before consuming already resolved %s", async (stage) => {
    const view = render(<PurchaseLibraryPage />);
    const save = await screen.findByRole("button", { name: "Save encrypted offline" });
    fireEvent.change(screen.getByLabelText("Offline vault passphrase", { selector: "input" }), {
      target: { value: "correct horse battery staple" },
    });
    fireEvent.click(save);
    expect(issueMock).toHaveBeenCalledOnce();
    if (stage === "verified bytes") await issueMock.mock.results[0].value;
    const resolved = stage === "ticket" ? issueMock : downloadMock;
    expect(resolved).toHaveBeenCalledOnce();
    view.unmount();
    await resolved.mock.results[0].value;
    expect(downloadMock).toHaveBeenCalledTimes(stage === "ticket" ? 0 : 1);
    expect(sealOfflineAsset).not.toHaveBeenCalled();
  });

  // C4's held download covers the last network boundary. After those bytes arrive,
  // WebCrypto has no external pause point between sealing and the IndexedDB write.
  // Use the existing scheduler here to switch owners at exactly that local handoff.
  it("discards encryption finishing after the verified account changes", async () => {
    const view = render(<PurchaseLibraryPage />);
    const save = await screen.findByRole("button", { name: "Save encrypted offline" });
    const phrase = () => screen.getByLabelText("Offline vault passphrase", { selector: "input" });
    fireEvent.change(phrase(), { target: { value: "correct horse battery staple" } });
    fireEvent.click(save);
    await issueMock.mock.results[0].value;
    await downloadMock.mock.results[0].value;
    expect(sealOfflineAsset).toHaveBeenCalledOnce();
    authState.user = { id: "bob", display_name: "Bob" };
    view.rerender(<PurchaseLibraryPage />);
    await screen.findByRole("button", { name: "Save encrypted offline" });
    expect(phrase()).toHaveValue("");
    expect(vault.put).not.toHaveBeenCalled();
  });

  // C4 holds the actual recovery export and detects browser saves. HTTP cannot
  // pause after local digest verification but before the continuation that
  // allocates the blob URL. Check this narrower teardown window separately.
  it("never allocates a URL for a verified export after synchronous unmount", async () => {
    const view = render(<PurchaseLibraryPage />);
    await screen.findByText("asset-one");
    fireEvent.click(screen.getByRole("button", { name: "Export purchase record" }));
    expect(exportMock).toHaveBeenCalledOnce();
    view.unmount();
    await exportMock.mock.results[0].value;
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  // C4's held download and real decrypt cover acquisition and normal playback file
  // recovery. Local WebCrypto decryption makes no request that the browser test
  // can hold to place unmount precisely between decryption and the browser save.
  it("does not save a decrypted file after leaving the library", async () => {
    vault.list.mockResolvedValue([record]);
    const view = render(<PurchaseLibraryPage />);
    const decrypt = await screen.findByRole("button", { name: "Decrypt and save" });
    fireEvent.change(screen.getByLabelText("Offline vault passphrase", { selector: "input" }), {
      target: { value: "correct horse battery staple" },
    });
    fireEvent.click(decrypt);
    view.unmount();
    expect(openMock).toHaveBeenCalledOnce();
    await openMock.mock.results[0].value;
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
  });

  it("retains an exact checkpoint and offers secure resume", async () => {
    downloadMock.mockRejectedValueOnce(
      new DownloadInterruptedError("offline", {
        bytes: new Uint8Array([1, 2, 3]),
        next_offset: 3,
      }),
    );
    render(<PurchaseLibraryPage />);
    expect((await screen.findAllByText("asset-one")).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Offline vault passphrase", { selector: "input" }), {
      target: { value: "correct horse battery staple" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Save encrypted offline" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Download interrupted");
    downloadMock.mockResolvedValueOnce({
      asset,
      bytes: new Uint8Array(24),
      verified_at: "2026-08-09T02:00:00Z",
    });
    await userEvent.click(screen.getByRole("button", { name: "Resume securely" }));
    await waitFor(() =>
      expect(downloadMock).toHaveBeenLastCalledWith(
        issued,
        expect.objectContaining({ next_offset: 3 }),
        expect.any(Function),
      ),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("verified and encrypted");
  });

  it("shows an honest empty state and verifies purchase export", async () => {
    listOrdersMock.mockResolvedValueOnce([]);
    URL.createObjectURL = vi.fn(() => "blob:export");
    URL.revokeObjectURL = vi.fn();
    render(<PurchaseLibraryPage />);
    expect(await screen.findByText(/No active one-time purchase assets/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Export purchase record" }));
    expect(exportMock).toHaveBeenCalledOnce();
    expect(await screen.findByRole("status")).toHaveTextContent("verified and saved");
  });

  it("redirects unauthenticated users after hydration", async () => {
    authState.user = null;
    render(<PurchaseLibraryPage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  });

  it("keeps the loading shell while authentication is hydrating", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<PurchaseLibraryPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("filters inactive entitlements and reports catalogue load failures", async () => {
    listOrdersMock.mockResolvedValueOnce([
      {
        order: {
          order_id: "order-one",
          sku_id: "sku-one",
          programme_id: "programme-one",
          programme_version: "1.0.0",
          currency: "CHF",
          unit_amount_minor: 4900,
          state: "fulfilled",
          updated_at: "2026-08-09T02:00:00Z",
        },
        entitlements: [{ ...entitlement, state: "suspended" }],
        payment_attempts: [],
        grants: [],
        events: [],
      },
    ]);
    render(<PurchaseLibraryPage />);
    expect(await screen.findByText(/No active one-time purchase assets/)).toBeInTheDocument();
    expect(listAssetsMock).not.toHaveBeenCalled();
  });

  it("renders load errors and normalises non-Error failures", async () => {
    listOrdersMock.mockRejectedValueOnce("catalogue offline");
    render(<PurchaseLibraryPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The purchase library request failed",
    );
    expect(screen.getByText(/No active one-time purchase assets/)).toBeInTheDocument();
  });

  it("reports offline vault refresh failures", async () => {
    vault.list.mockRejectedValue(new Error("vault unavailable"));
    render(<PurchaseLibraryPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("vault unavailable");
  });

  it("reports ticket failures without retaining busy state", async () => {
    issueMock.mockRejectedValueOnce(new Error("ticket denied"));
    render(<PurchaseLibraryPage />);
    expect(await screen.findByText("asset-one")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Offline vault passphrase", { selector: "input" }), {
      target: { value: "correct horse battery staple" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Save encrypted offline" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ticket denied");
    expect(screen.getByRole("button", { name: "Save encrypted offline" })).toBeEnabled();
  });

  it("decrypts, verifies, and removes an encrypted local record", async () => {
    vault.list.mockImplementation(async () => (vault.remove.mock.calls.length ? [] : [record]));
    render(<PurchaseLibraryPage />);
    expect((await screen.findAllByText("asset-one")).length).toBeGreaterThan(1);
    fireEvent.change(screen.getByLabelText("Offline vault passphrase", { selector: "input" }), {
      target: { value: "correct horse battery staple" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Decrypt and save" }));
    expect(openMock).toHaveBeenCalledWith("correct horse battery staple", record);
    expect(await screen.findByRole("status")).toHaveTextContent("decrypted and verified");
    expect(URL.createObjectURL).toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Remove local copy" }));
    expect(vault.remove).toHaveBeenCalledWith(asset.artifact_sha256);
    expect(await screen.findByRole("status")).toHaveTextContent("removed from this browser");
  });

  it("reports decrypt and export failures", async () => {
    vault.list.mockResolvedValue([record]);
    openMock.mockRejectedValueOnce(new Error("wrong passphrase"));
    exportMock.mockRejectedValueOnce(new Error("export unavailable"));
    render(<PurchaseLibraryPage />);
    expect((await screen.findAllByText("asset-one")).length).toBeGreaterThan(1);
    fireEvent.change(screen.getByLabelText("Offline vault passphrase", { selector: "input" }), {
      target: { value: "correct horse battery staple" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Decrypt and save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("wrong passphrase");
    await userEvent.click(screen.getByRole("button", { name: "Export purchase record" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("export unavailable");
  });

  it("formats KiB and MiB asset sizes", async () => {
    listAssetsMock.mockResolvedValueOnce([
      { ...asset, asset_id: "asset-kib", byte_length: 2048 },
      { ...asset, asset_id: "asset-mib", byte_length: 2 * 1024 * 1024 },
    ]);
    render(<PurchaseLibraryPage />);
    expect(await screen.findByText(/2.0 KiB/)).toBeInTheDocument();
    expect(screen.getByText(/2.0 MiB/)).toBeInTheDocument();
  });
});
