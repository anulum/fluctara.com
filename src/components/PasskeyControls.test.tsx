// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the account portal's passkey controls
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  passkeys: vi.fn(),
  passkeyReauthenticationOptions: vi.fn(),
  passkeyRegistrationOptions: vi.fn(),
  passkeyRegistrationVerify: vi.fn(),
  passkeyDelete: vi.fn(),
}));
const webauthn = vi.hoisted(() => ({
  assertPasskey: vi.fn(),
  createPasskey: vi.fn(),
  passkeysSupported: vi.fn(() => true),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/webauthn", async () => {
  const actual = await vi.importActual<typeof import("@/lib/webauthn")>("@/lib/webauthn");
  return {
    ...actual,
    assertPasskey: webauthn.assertPasskey,
    createPasskey: webauthn.createPasskey,
    passkeysSupported: webauthn.passkeysSupported,
  };
});

import { PasskeyControls } from "./PasskeyControls";

/** One listed passkey, in the shape the server returns. */
function passkey(overrides: Record<string, unknown> = {}) {
  return {
    credential_id: "Y3JlZA",
    label: "Work laptop",
    device_type: "multiDevice",
    backed_up: true,
    transports: ["internal"],
    created_at: "2026-09-01T10:00:00Z",
    last_used_at: null,
    ...overrides,
  };
}

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset();
  webauthn.assertPasskey.mockReset();
  webauthn.createPasskey.mockReset();
  webauthn.passkeysSupported.mockReturnValue(true);
  apiMock.passkeys.mockResolvedValue({ passkeys: [] });
});

afterEach(cleanup);

describe("listing", () => {
  it("says plainly when there are none", async () => {
    render(<PasskeyControls />);
    expect(await screen.findByText("No passkeys yet.")).toBeInTheDocument();
  });

  it("shows each passkey with how it is held and when it was last used", async () => {
    apiMock.passkeys.mockResolvedValue({ passkeys: [passkey()] });
    render(<PasskeyControls />);
    expect(await screen.findByText("Work laptop")).toBeInTheDocument();
    expect(screen.getByText(/Synced · backed up/)).toBeInTheDocument();
    expect(screen.getByText(/never used/)).toBeInTheDocument();
  });

  it("distinguishes a device-bound credential from a synced one", async () => {
    apiMock.passkeys.mockResolvedValue({
      passkeys: [passkey({ device_type: "singleDevice", backed_up: false })],
    });
    render(<PasskeyControls />);
    expect(await screen.findByText(/This device only/)).toBeInTheDocument();
    expect(screen.queryByText(/backed up/)).not.toBeInTheDocument();
  });

  it("reports a listing rejection that is not an error", async () => {
    apiMock.passkeys.mockRejectedValue({ status: 502 });
    render(<PasskeyControls />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not list passkeys");
  });

  it("says a timestamp is unknown rather than printing an invalid date", async () => {
    apiMock.passkeys.mockResolvedValue({ passkeys: [passkey({ created_at: "not-a-date" })] });
    render(<PasskeyControls />);
    expect(await screen.findByText(/added unknown/)).toBeInTheDocument();
  });

  it("does not update after the component has gone", async () => {
    // The response outlives the mount. Left unguarded this warns in development
    // and, on a page that navigated away, writes to state nobody owns.
    let resolve!: (value: { passkeys: unknown[] }) => void;
    apiMock.passkeys.mockReturnValue(new Promise((done) => { resolve = done; }));
    const view = render(<PasskeyControls />);
    view.unmount();
    resolve({ passkeys: [passkey()] });
    await waitFor(() => expect(apiMock.passkeys).toHaveBeenCalled());
    expect(screen.queryByText("Work laptop")).not.toBeInTheDocument();
  });

  it("does not report a failure after the component has gone", async () => {
    let reject!: (error: Error) => void;
    apiMock.passkeys.mockReturnValue(new Promise((_, fail) => { reject = fail; }));
    const view = render(<PasskeyControls />);
    view.unmount();
    reject(new Error("Session expired"));
    await waitFor(() => expect(apiMock.passkeys).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reports a listing failure rather than showing an empty account", async () => {
    apiMock.passkeys.mockRejectedValue(new Error("Session expired"));
    render(<PasskeyControls />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Session expired");
    expect(screen.queryByText("No passkeys yet.")).not.toBeInTheDocument();
  });
});

describe("a browser without WebAuthn", () => {
  beforeEach(() => webauthn.passkeysSupported.mockReturnValue(false));

  it("offers no control it cannot honour, and says why", async () => {
    apiMock.passkeys.mockResolvedValue({ passkeys: [passkey()] });
    render(<PasskeyControls />);
    expect(await screen.findByText(/This browser cannot create passkeys/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add a passkey" })).not.toBeInTheDocument();
  });

  it("still lists the passkeys the account already has", async () => {
    apiMock.passkeys.mockResolvedValue({ passkeys: [passkey()] });
    render(<PasskeyControls />);
    expect(await screen.findByText("Work laptop")).toBeInTheDocument();
  });
});

describe("adding one", () => {
  /** Open the form and fill it in. */
  async function openForm(user: ReturnType<typeof userEvent.setup>, password = "correct-horse") {
    await user.click(await screen.findByRole("button", { name: "Add a passkey" }));
    await user.type(screen.getByLabelText("Name this passkey"), "Phone");
    await user.type(screen.getByLabelText("Confirm your password"), password);
  }

  it("proves possession, runs the ceremony, then verifies with the same token", async () => {
    const user = userEvent.setup();
    apiMock.passkeyRegistrationOptions.mockResolvedValue({
      ceremony_token: "token-1", options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockResolvedValue({ id: "new" });
    apiMock.passkeyRegistrationVerify.mockResolvedValue({ registered: true, credential_id: "x" });
    render(<PasskeyControls />);
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Create passkey" }));
    await waitFor(() => expect(apiMock.passkeyRegistrationVerify).toHaveBeenCalled());
    expect(apiMock.passkeyRegistrationOptions).toHaveBeenCalledWith("correct-horse");
    expect(webauthn.createPasskey).toHaveBeenCalledWith({ challenge: "Y2g" });
    // The token that authorised the ceremony is the token that closes it.
    expect(apiMock.passkeyRegistrationVerify).toHaveBeenCalledWith("token-1", { id: "new" }, "Phone");
  });

  it("clears the password once the ceremony is over", async () => {
    const user = userEvent.setup();
    apiMock.passkeyRegistrationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockResolvedValue({ id: "new" });
    apiMock.passkeyRegistrationVerify.mockResolvedValue({ registered: true, credential_id: "x" });
    render(<PasskeyControls />);
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Create passkey" }));
    await waitFor(() => expect(screen.queryByLabelText("Confirm your password")).toBeNull());
    // Reopening must not find the password still sitting in the field.
    await user.click(screen.getByRole("button", { name: "Add a passkey" }));
    expect(screen.getByLabelText("Confirm your password")).toHaveValue("");
  });

  it("clears the password when the ceremony fails, too", async () => {
    const user = userEvent.setup();
    apiMock.passkeyRegistrationOptions.mockRejectedValue(new Error("Password reauthentication failed"));
    render(<PasskeyControls />);
    await openForm(user, "wrong-password");
    await user.click(screen.getByRole("button", { name: "Create passkey" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Password reauthentication failed");
    expect(screen.getByLabelText("Confirm your password")).toHaveValue("");
  });

  it("clears the password when the form is cancelled", async () => {
    const user = userEvent.setup();
    render(<PasskeyControls />);
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Add a passkey" }));
    expect(screen.getByLabelText("Confirm your password")).toHaveValue("");
  });

  it("does not attempt a ceremony without a password long enough to be one", async () => {
    const user = userEvent.setup();
    render(<PasskeyControls />);
    await user.click(await screen.findByRole("button", { name: "Add a passkey" }));
    await user.type(screen.getByLabelText("Confirm your password"), "short");
    expect(screen.getByRole("button", { name: "Create passkey" })).toBeDisabled();
    expect(apiMock.passkeyRegistrationOptions).not.toHaveBeenCalled();
  });

  it("names the credential when nothing was typed", async () => {
    const user = userEvent.setup();
    apiMock.passkeyRegistrationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockResolvedValue({ id: "new" });
    apiMock.passkeyRegistrationVerify.mockResolvedValue({ registered: true, credential_id: "x" });
    render(<PasskeyControls />);
    await user.click(await screen.findByRole("button", { name: "Add a passkey" }));
    await user.type(screen.getByLabelText("Confirm your password"), "correct-horse");
    await user.click(screen.getByRole("button", { name: "Create passkey" }));
    await waitFor(() => expect(apiMock.passkeyRegistrationVerify).toHaveBeenCalled());
    expect(apiMock.passkeyRegistrationVerify.mock.calls[0][2]).toBe("Passkey");
  });

  it("does not verify a ceremony the authenticator refused", async () => {
    const user = userEvent.setup();
    apiMock.passkeyRegistrationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockRejectedValue(new Error("Passkey setup was cancelled or refused."));
    render(<PasskeyControls />);
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Create passkey" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("cancelled or refused");
    expect(apiMock.passkeyRegistrationVerify).not.toHaveBeenCalled();
  });

  it("reports a re-read that fails after the passkey was created", async () => {
    // The credential exists; only the listing failed. Saying so beats showing an
    // account that appears not to have gained anything.
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValueOnce({ passkeys: [] })
      .mockRejectedValueOnce(new Error("Session expired"));
    apiMock.passkeyRegistrationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockResolvedValue({ id: "new" });
    apiMock.passkeyRegistrationVerify.mockResolvedValue({ registered: true, credential_id: "x" });
    render(<PasskeyControls />);
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Create passkey" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Session expired");
  });

  it("reports a re-read rejection that is not an error", async () => {
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValueOnce({ passkeys: [] }).mockRejectedValueOnce("gone");
    apiMock.passkeyRegistrationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockResolvedValue({ id: "new" });
    apiMock.passkeyRegistrationVerify.mockResolvedValue({ registered: true, credential_id: "x" });
    render(<PasskeyControls />);
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Create passkey" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not list passkeys");
  });

  it("reports something that was thrown but is not an error", async () => {
    const user = userEvent.setup();
    apiMock.passkeyRegistrationOptions.mockRejectedValue("a string, not an Error");
    render(<PasskeyControls />);
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Create passkey" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not add a passkey");
  });

  it("shows the new passkey by re-reading the list, not by assuming it", async () => {
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValueOnce({ passkeys: [] })
      .mockResolvedValueOnce({ passkeys: [passkey({ label: "Phone" })] });
    apiMock.passkeyRegistrationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockResolvedValue({ id: "new" });
    apiMock.passkeyRegistrationVerify.mockResolvedValue({ registered: true, credential_id: "x" });
    render(<PasskeyControls />);
    await openForm(user);
    await user.click(screen.getByRole("button", { name: "Create passkey" }));
    expect(await screen.findByText("Phone")).toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent("Passkey added.");
  });
});

describe("removing one", () => {
  it("asks for confirmation and fresh password before removing", async () => {
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValue({ passkeys: [passkey()] });
    render(<PasskeyControls />);
    await user.click(await screen.findByRole("button", { name: "Remove Work laptop" }));
    expect(apiMock.passkeyDelete).not.toHaveBeenCalled();
    const confirmBtn = screen.getByRole("button", { name: "Confirm removal" });
    expect(confirmBtn).toBeDisabled();
    await user.type(
      screen.getByLabelText("Confirm password to remove Work laptop"),
      "short",
    );
    expect(confirmBtn).toBeDisabled();
  });

  it("keeps the passkey and clears password when the confirmation is declined", async () => {
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValue({ passkeys: [passkey()] });
    render(<PasskeyControls />);
    await user.click(await screen.findByRole("button", { name: "Remove Work laptop" }));
    await user.type(
      screen.getByLabelText("Confirm password to remove Work laptop"),
      "correct horse",
    );
    await user.click(screen.getByRole("button", { name: "Keep" }));
    expect(apiMock.passkeyDelete).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Remove Work laptop" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove Work laptop" }));
    expect(screen.getByLabelText("Confirm password to remove Work laptop")).toHaveValue("");
  });

  it("removes the credential with password proof, and re-reads the list", async () => {
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValueOnce({ passkeys: [passkey()] })
      .mockResolvedValueOnce({ passkeys: [] });
    apiMock.passkeyDelete.mockResolvedValue({ deleted: true });
    render(<PasskeyControls />);
    await user.click(await screen.findByRole("button", { name: "Remove Work laptop" }));
    await user.type(
      screen.getByLabelText("Confirm password to remove Work laptop"),
      "correct horse",
    );
    await user.click(screen.getByRole("button", { name: "Confirm removal" }));
    await waitFor(() =>
      expect(apiMock.passkeyDelete).toHaveBeenCalledWith("Y3JlZA", "correct horse"),
    );
    expect(await screen.findByText("No passkeys yet.")).toBeInTheDocument();
  });

  it("reports something thrown during removal that is not an error and clears password", async () => {
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValue({ passkeys: [passkey()] });
    apiMock.passkeyDelete.mockRejectedValue({ status: 500 });
    render(<PasskeyControls />);
    await user.click(await screen.findByRole("button", { name: "Remove Work laptop" }));
    await user.type(
      screen.getByLabelText("Confirm password to remove Work laptop"),
      "correct horse",
    );
    await user.click(screen.getByRole("button", { name: "Confirm removal" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not remove the passkey");
    expect(screen.getByLabelText("Confirm password to remove Work laptop")).toHaveValue("");
  });

  it("reports a refused removal and leaves the passkey listed", async () => {
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValue({ passkeys: [passkey()] });
    apiMock.passkeyDelete.mockRejectedValue(new Error("Password reauthentication failed"));
    render(<PasskeyControls />);
    await user.click(await screen.findByRole("button", { name: "Remove Work laptop" }));
    await user.type(
      screen.getByLabelText("Confirm password to remove Work laptop"),
      "wrong password",
    );
    await user.click(screen.getByRole("button", { name: "Confirm removal" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Password reauthentication failed");
    expect(screen.getByText("Work laptop")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirm password to remove Work laptop")).toHaveValue("");
  });
});

describe("rendering on the server", () => {
  it("offers no passkey control in markup the browser has not touched", async () => {
    // The server has no WebAuthn API, so the server snapshot must say so — and
    // must say so *whatever* the client would answer, or hydration finds two
    // different trees. Asserting it here is the only place that snapshot runs.
    webauthn.passkeysSupported.mockReturnValue(true);
    const { renderToString } = await import("react-dom/server");
    const markup = renderToString(<PasskeyControls />);
    expect(markup).toContain("This browser cannot create passkeys");
    expect(markup).not.toContain("Add a passkey");
  });

  it("surfaces a queued security-notice message when removal email delivery defers", async () => {
    const user = userEvent.setup();
    apiMock.passkeys
      .mockResolvedValueOnce({ passkeys: [passkey()] })
      .mockResolvedValueOnce({ passkeys: [] });
    apiMock.passkeyDelete.mockResolvedValue({
      deleted: true,
      notification_queued: false,
      security_notice_status: "queued",
    });
    render(<PasskeyControls />);
    await user.click(await screen.findByRole("button", { name: "Remove Work laptop" }));
    await user.type(
      screen.getByLabelText("Confirm password to remove Work laptop"),
      "correct horse",
    );
    await user.click(screen.getByRole("button", { name: "Confirm removal" }));
    expect((await screen.findByRole("status")).textContent).toMatch(/queued for retry/i);
  });
});


describe("passwordless accounts and backup passkey enrolment", () => {
  it("guards the sole passkey on a passwordless account and enrols a backup via passkey re-auth", async () => {
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValue({
      passkeys: [passkey({ attestation_verified: true })],
    });
    apiMock.passkeyReauthenticationOptions.mockResolvedValue({
      ceremony_token: "reauth-1", options: { challenge: "Y2g" },
    });
    webauthn.assertPasskey.mockResolvedValue({ id: "existing" });
    apiMock.passkeyRegistrationOptions.mockResolvedValue({
      ceremony_token: "reg-2", options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockResolvedValue({ id: "backup" });
    apiMock.passkeyRegistrationVerify.mockResolvedValue({ registered: true, credential_id: "backup" });

    render(<PasskeyControls hasPassword={false} />);
    expect(await screen.findByText(/attested/)).toBeInTheDocument();
    expect(screen.getByText("Add a backup passkey before removing your only passkey.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Work laptop" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Add a passkey" }));
    expect(screen.queryByLabelText("Confirm your password")).toBeNull();
    await user.type(screen.getByLabelText("Name this passkey"), "Backup key");
    await user.click(screen.getByRole("button", { name: "Create backup passkey" }));

    await waitFor(() => expect(apiMock.passkeyRegistrationVerify).toHaveBeenCalled());
    expect(apiMock.passkeyRegistrationOptions).toHaveBeenCalledWith({
      reauth_ceremony_token: "reauth-1",
      reauth_credential: { id: "existing" },
    });
    expect(apiMock.passkeyRegistrationVerify).toHaveBeenCalledWith("reg-2", { id: "backup" }, "Backup key");
  });

  it("reports a non-Error failure during passkey re-auth enrolment", async () => {
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValue({ passkeys: [passkey()] });
    apiMock.passkeyReauthenticationOptions.mockRejectedValue("boom");
    render(<PasskeyControls hasPassword={false} />);
    await user.click(await screen.findByRole("button", { name: "Add a passkey" }));
    await user.click(screen.getByRole("button", { name: "Create backup passkey" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not add a passkey");
  });
});

  it("allows password accounts with a passkey to confirm via existing passkey and reports Error failures", async () => {
    const user = userEvent.setup();
    apiMock.passkeys.mockResolvedValue({ passkeys: [passkey()] });
    apiMock.passkeyReauthenticationOptions.mockRejectedValue(new Error("Passkey reauthentication failed"));
    render(<PasskeyControls hasPassword={true} />);
    await user.click(await screen.findByRole("button", { name: "Add a passkey" }));
    await user.click(screen.getByRole("button", { name: "Confirm with existing passkey" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Passkey reauthentication failed");
  });
