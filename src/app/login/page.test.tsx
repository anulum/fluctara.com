// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the login / register screen
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authApi = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
  registerWithPasskey: vi.fn(),
  verifyMfa: vi.fn(),
  signInWithPasskey: vi.fn(),
  cancelPendingConditionalSignIn: vi.fn(),
}));
const webauthn = vi.hoisted(() => ({ passkeysSupported: vi.fn(() => true), conditionalMediationSupported: vi.fn(async () => false) }));

vi.mock("@/lib/webauthn", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/webauthn")>();
  return { ...actual, passkeysSupported: webauthn.passkeysSupported, conditionalMediationSupported: webauthn.conditionalMediationSupported };
});

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  cancelPendingConditionalSignIn: authApi.cancelPendingConditionalSignIn,
  useAuth: () => ({
    user: null,
    login: authApi.login,
    register: authApi.register,
    registerWithPasskey: authApi.registerWithPasskey,
    verifyMfa: authApi.verifyMfa,
    signInWithPasskey: authApi.signInWithPasskey,
    logout: vi.fn(),
  }),
}));

import LoginPage from "./page";
import { rememberIncompleteCleanup } from "@/lib/privacy-controls";

const CLEANUP_NOTICE =
  "You are signed out. This browser still holds Fluctara data that could not be cleared: offline cache. Remove this site's data in your browser settings.";

beforeEach(() => {
  router.replace.mockReset();
  authApi.login.mockReset();
  authApi.register.mockReset();
  authApi.registerWithPasskey.mockReset();
  authApi.verifyMfa.mockReset();
  authApi.signInWithPasskey.mockReset();
  authApi.cancelPendingConditionalSignIn.mockReset();
  webauthn.passkeysSupported.mockReturnValue(true);
  webauthn.conditionalMediationSupported.mockResolvedValue(false);
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockReturnValue({
      matches: true,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    beginPath: vi.fn(),
    clearRect: vi.fn(),
    lineTo: vi.fn(),
    moveTo: vi.fn(),
    setTransform: vi.fn(),
    stroke: vi.fn(),
    lineWidth: 1,
    strokeStyle: "",
  } as unknown as CanvasRenderingContext2D);
});
afterEach(() => {
  history.replaceState(history.state, "", "/");
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("LoginPage", () => {
  it("renders public navigation, legal links, and granted-access guidance", () => {
    render(<LoginPage />);

    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "https://fluctara.com/",
    );
    expect(screen.getByRole("link", { name: "Pricing" })).toHaveAttribute(
      "href",
      "https://fluctara.com/#license",
    );
    expect(screen.getByRole("link", { name: "Safety" })).toHaveAttribute(
      "href",
      "https://fluctara.com/#science",
    );
    expect(screen.getByRole("link", { name: "Back to fluctara.com" })).toHaveAttribute(
      "href",
      "https://fluctara.com/",
    );
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute(
      "href",
      "https://fluctara.com/privacy-policy.html",
    );
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute(
      "href",
      "https://fluctara.com/terms.html",
    );
    expect(screen.getAllByText(/granted access/i)).toHaveLength(2);
    expect(screen.getByPlaceholderText("Email")).toHaveAttribute("autocomplete", "username webauthn");
    expect(screen.getByPlaceholderText("Password (min 8 characters)")).toHaveAttribute(
      "autocomplete",
      "current-password",
    );
  });

  it("signs in and redirects to /session", async () => {
    authApi.login.mockResolvedValue({ mfaRequired: false });
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.type(screen.getByPlaceholderText("Email"), "a@b.c");
    await user.type(screen.getByPlaceholderText("Password (min 8 characters)"), "password1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(authApi.login).toHaveBeenCalledWith("a@b.c", "password1");
    expect(router.replace).toHaveBeenCalledWith("/session");
  });

  it("shows the code step and verifies when MFA is required", async () => {
    authApi.login.mockResolvedValue({ mfaRequired: true });
    authApi.verifyMfa.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.type(screen.getByPlaceholderText("Email"), "a@b.c");
    await user.type(screen.getByPlaceholderText("Password (min 8 characters)"), "password1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    // The form switches to the code step instead of redirecting.
    const codeField = await screen.findByPlaceholderText("123456");
    expect(router.replace).not.toHaveBeenCalled();
    await user.type(codeField, "654321");
    await user.click(screen.getByRole("button", { name: "Verify" }));
    expect(authApi.verifyMfa).toHaveBeenCalledWith("654321");
    expect(router.replace).toHaveBeenCalledWith("/session");
  });

  it("switches to register mode and queues email verification", async () => {
    authApi.register.mockResolvedValue({ verificationRequired: true });
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.click(screen.getByRole("button", { name: "Create one" }));
    expect(screen.getByPlaceholderText("Display name")).toHaveAttribute("autocomplete", "name");
    expect(screen.getByPlaceholderText("Password (min 8 characters)")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
    await user.type(screen.getByPlaceholderText("Display name"), "Tester");
    await user.type(screen.getByPlaceholderText("Email"), "r@b.c");
    await user.type(screen.getByPlaceholderText("Password (min 8 characters)"), "password1");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(authApi.register).toHaveBeenCalledWith("r@b.c", "password1", "Tester");
    expect(await screen.findByText("Check your email to verify this account, then sign in."))
      .toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("surfaces the backend error message", async () => {
    authApi.login.mockRejectedValue(new Error("Invalid credentials"));
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.type(screen.getByPlaceholderText("Email"), "a@b.c");
    await user.type(screen.getByPlaceholderText("Password (min 8 characters)"), "password1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Invalid credentials")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("toggles from register back to sign in", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.click(screen.getByRole("button", { name: "Create one" }));
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("button", { name: "Create one" })).toBeInTheDocument();
  });

  it("falls back to a generic message for a non-Error rejection", async () => {
    authApi.login.mockRejectedValue("string failure");
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.type(screen.getByPlaceholderText("Email"), "a@b.c");
    await user.type(screen.getByPlaceholderText("Password (min 8 characters)"), "password1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
  });
});

describe("signing in with a passkey", () => {
  it("offers the control where the browser supports it", async () => {
    render(<LoginPage />);
    expect(await screen.findByRole("button", { name: "Sign in with a passkey" }))
      .toBeInTheDocument();
  });

  it("offers nothing where the browser does not", () => {
    webauthn.passkeysSupported.mockReturnValue(false);
    render(<LoginPage />);
    expect(screen.queryByRole("button", { name: "Sign in with a passkey" })).toBeNull();
  });

  it("passes the typed email as a hint and continues to the session", async () => {
    const user = userEvent.setup();
    authApi.signInWithPasskey.mockResolvedValue(undefined);
    render(<LoginPage />);
    await user.type(screen.getByPlaceholderText("Email"), "a@b.c");
    await user.click(screen.getByRole("button", { name: "Sign in with a passkey" }));
    expect(authApi.signInWithPasskey).toHaveBeenCalledWith("a@b.c");
    expect(router.replace).toHaveBeenCalledWith("/session");
  });

  it.each([
    ["", "/session"],
    ["#structure/female/brain", "/devices#structure/female/brain"],
  ])("signs in discoverably without requiring an email %s", async (fragment, target) => {
    history.replaceState(history.state, "", "/login" + fragment);
    const user = userEvent.setup();
    authApi.signInWithPasskey.mockResolvedValue(undefined);
    render(<LoginPage />);
    await user.click(screen.getByRole("button", { name: "Sign in with a passkey" }));
    expect(authApi.signInWithPasskey).toHaveBeenCalledWith(undefined);
    expect(router.replace).toHaveBeenCalledWith(target);
  });

  it.each([
    ["", "/session"],
    ["#structure/female/brain", "/devices#structure/female/brain"],
  ])("starts conditional mediation when available and ignores abort errors %s", async (fragment, target) => {
    history.replaceState(history.state, "", "/login" + fragment);
    webauthn.conditionalMediationSupported.mockResolvedValue(true);
    authApi.signInWithPasskey.mockResolvedValue(undefined);
    render(<LoginPage />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(authApi.signInWithPasskey).toHaveBeenCalledWith(
      undefined,
      expect.objectContaining({ mediation: "conditional" }),
    );
    expect(router.replace).toHaveBeenCalledWith(target);
  });

  it("supports passwordless signup with a passkey in register mode", async () => {
    const user = userEvent.setup();
    authApi.registerWithPasskey.mockResolvedValue({ verificationRequired: true });
    render(<LoginPage />);
    expect(screen.getByRole("link", { name: "Recover passkey" })).toHaveAttribute(
      "href",
      "/reset-password?mode=passkey",
    );
    await user.click(screen.getByRole("button", { name: "Create one" }));
    await user.type(screen.getByPlaceholderText("Display name"), "Nova");
    await user.type(screen.getByPlaceholderText("Email"), "nova@example.test");
    await user.click(screen.getByRole("button", { name: "Create account with a passkey" }));
    expect(authApi.registerWithPasskey).toHaveBeenCalledWith("nova@example.test", "Nova");
    expect(
      await screen.findByText("Check your email to verify this account, then sign in with your passkey."),
    ).toBeInTheDocument();
  });

  it("ignores PasskeyAbortError from conditional mediation and reports real failures", async () => {
    const { PasskeyAbortError } = await import("@/lib/webauthn");
    webauthn.conditionalMediationSupported.mockResolvedValue(true);
    authApi.signInWithPasskey.mockRejectedValueOnce(new PasskeyAbortError("aborted"));
    render(<LoginPage />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.queryByText("aborted")).toBeNull();
    cleanup();

    authApi.signInWithPasskey.mockRejectedValueOnce(new Error("Conditional failed"));
    render(<LoginPage />);
    expect(await screen.findByText("Conditional failed")).toBeInTheDocument();
    cleanup();

    authApi.signInWithPasskey.mockRejectedValueOnce("non-error-cond");
    render(<LoginPage />);
    expect(await screen.findByText("Passkey sign-in failed")).toBeInTheDocument();
  });

  it("reports Error passkey signup rejection and non-verification return", async () => {
    const user = userEvent.setup();
    authApi.registerWithPasskey.mockRejectedValueOnce(new Error("Email already registered"));
    render(<LoginPage />);
    await user.click(screen.getByRole("button", { name: "Create one" }));
    await user.click(screen.getByRole("button", { name: "Create account with a passkey" }));
    expect(await screen.findByText("Email already registered")).toBeInTheDocument();

    authApi.registerWithPasskey.mockResolvedValueOnce({ verificationRequired: false });
    await user.click(screen.getByRole("button", { name: "Create account with a passkey" }));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("reports passkey signup failure", async () => {
    const user = userEvent.setup();
    authApi.registerWithPasskey.mockRejectedValue("bad");
    render(<LoginPage />);
    await user.click(screen.getByRole("button", { name: "Create one" }));
    await user.click(screen.getByRole("button", { name: "Create account with a passkey" }));
    expect(await screen.findByText("Passkey signup failed")).toBeInTheDocument();
  });

  it("stays on the page and reports a refusal", async () => {
    const user = userEvent.setup();
    authApi.signInWithPasskey.mockRejectedValue(new Error("Passkey sign-in was cancelled or refused."));
    render(<LoginPage />);
    await user.click(screen.getByRole("button", { name: "Sign in with a passkey" }));
    expect(await screen.findByText("Passkey sign-in was cancelled or refused.")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("reports something thrown that is not an error", async () => {
    const user = userEvent.setup();
    authApi.signInWithPasskey.mockRejectedValue("nope");
    render(<LoginPage />);
    await user.click(screen.getByRole("button", { name: "Sign in with a passkey" }));
    expect(await screen.findByText("Passkey sign-in failed")).toBeInTheDocument();
  });

  it("cancels conditional mediation on password submit and ignores a late conditional resolution", async () => {
    webauthn.conditionalMediationSupported.mockResolvedValue(true);
    let resolveConditional!: () => void;
    let conditionalSignal: AbortSignal | undefined;
    authApi.signInWithPasskey.mockImplementationOnce(
      (_email?: string, opts?: { mediation?: string; signal?: AbortSignal }) => {
        conditionalSignal = opts?.signal;
        return new Promise<void>((resolve) => {
          resolveConditional = resolve;
        });
      },
    );
    authApi.login.mockResolvedValueOnce({ mfaRequired: true });
    const user = userEvent.setup();
    render(<LoginPage />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(conditionalSignal).toBeDefined();
    expect(conditionalSignal?.aborted).toBe(false);
    await user.type(screen.getByPlaceholderText("Email"), "a@b.c");
    await user.type(screen.getByPlaceholderText("Password (min 8 characters)"), "password1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(authApi.cancelPendingConditionalSignIn).toHaveBeenCalled();
    expect(conditionalSignal?.aborted).toBe(true);
    await act(async () => {
      resolveConditional();
      await Promise.resolve();
    });
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe("a sign-out that could not clear this browser", () => {
  it("names the stores still holding data and lets the person dismiss the notice", async () => {
    rememberIncompleteCleanup(["offline cache"]);
    const user = userEvent.setup();
    render(<LoginPage />);
    expect(screen.getByRole("status")).toHaveTextContent(CLEANUP_NOTICE);
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(CLEANUP_NOTICE)).not.toBeInTheDocument();
    expect(sessionStorage.getItem("fluctara_cleanup_notice_v1")).toBeNull();
  });

  it("shows a notice kept after the page opened, as when cleanup finishes after the redirect", () => {
    render(<LoginPage />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    act(() => rememberIncompleteCleanup(["offline cache"]));
    expect(screen.getByRole("status")).toHaveTextContent(CLEANUP_NOTICE);
  });

  it.each(["password", "passkey"] as const)("forgets the notice once a %s sign-in succeeds", async (method) => {
    rememberIncompleteCleanup(["offline cache"]);
    authApi.login.mockResolvedValue({ mfaRequired: false });
    authApi.signInWithPasskey.mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.type(screen.getByPlaceholderText("Email"), "a@b.c");
    if (method === "password") {
      await user.type(screen.getByPlaceholderText("Password (min 8 characters)"), "password1");
      await user.click(screen.getByRole("button", { name: "Sign in" }));
    } else {
      await user.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
    }
    expect(router.replace).toHaveBeenCalledWith("/session");
    expect(sessionStorage.getItem("fluctara_cleanup_notice_v1")).toBeNull();
  });

  it("keeps the notice while a sign-in fails", async () => {
    rememberIncompleteCleanup(["offline cache"]);
    authApi.login.mockRejectedValue(new Error("Invalid credentials"));
    const user = userEvent.setup();
    render(<LoginPage />);
    await user.type(screen.getByPlaceholderText("Email"), "a@b.c");
    await user.type(screen.getByPlaceholderText("Password (min 8 characters)"), "password1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Invalid credentials")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(CLEANUP_NOTICE);
  });
});

describe("rendering on the server", () => {
  it("offers no passkey control in markup the browser has not touched", async () => {
    // The server has no WebAuthn API. Its snapshot must say so whatever the
    // client would answer, or hydration finds two different trees — and this is
    // the only place that snapshot runs.
    webauthn.passkeysSupported.mockReturnValue(true);
    const { renderToString } = await import("react-dom/server");
    const markup = renderToString(<LoginPage />);
    expect(markup).toContain("Sign in");
    expect(markup).not.toContain("Sign in with a passkey");
  });

  it("renders no cleanup notice in server markup", async () => {
    rememberIncompleteCleanup(["offline cache"]);
    const { renderToString } = await import("react-dom/server");
    expect(renderToString(<LoginPage />)).not.toContain("could not be cleared");
  });
});
