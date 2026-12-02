// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account portal controls for passkeys.
"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api, type PasskeySummary } from "@/lib/api";
import { assertPasskey, createPasskey, passkeysSupported } from "@/lib/webauthn";

/** How a credential describes itself, in words rather than in the wire's terms. */
function describe(passkey: PasskeySummary): string {
  const kind = passkey.device_type === "multiDevice" ? "Synced" : "This device only";
  const backed = passkey.backed_up ? `${kind} · backed up` : kind;
  return passkey.attestation_verified ? `${backed} · attested` : backed;
}

/** Render a timestamp as a date, or say plainly that it has not happened. */
function when(value: string | null): string {
  if (value === null) return "never used";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "unknown" : parsed.toLocaleDateString();
}

/** Props for {@link PasskeyControls}. */
export interface PasskeyControlsProps {
  /** Whether the signed-in account has a configured password (defaults to true). */
  hasPassword?: boolean;
}

/**
 * List, add and remove the account's passkeys.
 *
 * Accounts with a password prove fresh possession using their password (or an
 * existing passkey when enrolling); passwordless accounts prove fresh possession
 * via passkey re-authentication and cannot delete their sole remaining passkey.
 *
 * @param props - Component properties.
 * @returns The passkey section of the security page.
 */
export function PasskeyControls({ hasPassword = true }: PasskeyControlsProps): React.JSX.Element {
  const [passkeys, setPasskeys] = useState<PasskeySummary[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [password, setPassword] = useState("");
  const [label, setLabel] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [removePassword, setRemovePassword] = useState("");
  const fieldCls =
    "w-full rounded-lg border border-border bg-surface-2 px-4 py-3 outline-none focus:border-accent";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const supported = useSyncExternalStore(
    () => () => {},
    passkeysSupported,
    () => false,
  );

  const refresh = useCallback(async () => {
    try {
      setPasskeys((await api.passkeys()).passkeys);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not list passkeys");
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .passkeys()
      .then((result) => {
        if (active) setPasskeys(result.passkeys);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : "Could not list passkeys");
      });
    return () => {
      active = false;
    };
  }, []);

  const finishRegistration = async (
    proof: Parameters<typeof api.passkeyRegistrationOptions>[0],
  ) => {
    const ceremony = await api.passkeyRegistrationOptions(proof);
    const credential = await createPasskey(ceremony.options);
    await api.passkeyRegistrationVerify(
      ceremony.ceremony_token,
      credential,
      label.trim() === "" ? "Passkey" : label.trim(),
    );
    setAdding(false);
    setLabel("");
    setNotice("Passkey added.");
    await refresh();
  };

  const addWithPassword = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await finishRegistration(password);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not add a passkey",
      );
    } finally {
      setPassword("");
      setBusy(false);
    }
  };

  const addWithExistingPasskey = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const reauth = await api.passkeyReauthenticationOptions();
      const assertion = await assertPasskey(reauth.options);
      await finishRegistration({
        reauth_ceremony_token: reauth.ceremony_token,
        reauth_credential: assertion,
      });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not add a passkey",
      );
    } finally {
      setBusy(false);
    }
  };

  const remove = async (credentialId: string) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      let proof: Parameters<typeof api.passkeyDelete>[1];
      if (hasPassword) {
        proof = removePassword;
      } else {
        const reauth = await api.passkeyReauthenticationOptions();
        const assertion = await assertPasskey(reauth.options);
        proof = {
          reauth_ceremony_token: reauth.ceremony_token,
          reauth_credential: assertion,
        };
      }
      const res = await api.passkeyDelete(credentialId, proof);
      setConfirming(null);
      setNotice(
        res?.security_notice_status === "queued" || res?.notification_queued === false
          ? "Passkey removed. Security notice email queued for retry."
          : "Passkey removed.",
      );
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove the passkey");
    } finally {
      // Fresh password proof is single-use and cleared on every outcome.
      setRemovePassword("");
      setBusy(false);
    }
  };

  const solePasswordlessKey = !hasPassword && passkeys !== null && passkeys.length <= 1;
  const canUsePasskeyReauth = passkeys !== null && passkeys.length > 0;

  return (
    <section className="mt-4 rounded-xl border border-border bg-surface p-5">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Passkeys</h3>
        <span className="rounded-full bg-border px-2 py-0.5 text-xs text-muted">
          {passkeys === null ? "…" : `${passkeys.length}`}
        </span>
      </div>
      <p className="mt-2 text-sm text-muted">
        A passkey signs you in with your device&apos;s own unlock — face, fingerprint or
        PIN — instead of a password. It never leaves your device, and it cannot be
        phished by a site pretending to be this one.
      </p>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-400">
          {notice}
        </p>
      )}

      {passkeys !== null && passkeys.length > 0 && (
        <ul className="mt-4 space-y-2">
          {passkeys.map((passkey) => (
            <li
              key={passkey.credential_id}
              className="rounded-lg border border-border bg-surface-2 px-3 py-2"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{passkey.label}</p>
                  <p className="text-xs text-muted">
                    {describe(passkey)} · added {when(passkey.created_at)} · last used{" "}
                    {when(passkey.last_used_at)}
                  </p>
                </div>
                {solePasswordlessKey ? (
                  <span className="shrink-0 text-xs text-muted">Required</span>
                ) : confirming === passkey.credential_id ? (
                  <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-center">
                    {hasPassword && (
                      <input
                        type="password"
                        autoComplete="current-password"
                        placeholder="Confirm password"
                        aria-label={`Confirm password to remove ${passkey.label}`}
                        value={removePassword}
                        onChange={(e) => setRemovePassword(e.target.value)}
                        className="w-44 rounded-lg border border-border bg-surface px-3 py-1 text-xs outline-none focus:border-accent"
                      />
                    )}
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => void remove(passkey.credential_id)}
                        disabled={busy || (hasPassword && removePassword.length < 8)}
                        className="rounded-full border border-red-500/40 px-3 py-1 text-xs text-red-400 disabled:opacity-60"
                      >
                        {busy ? "…" : "Confirm removal"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirming(null);
                          setRemovePassword("");
                        }}
                        className="rounded-full border border-border px-3 py-1 text-xs"
                      >
                        Keep
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirming(passkey.credential_id);
                      setRemovePassword("");
                      setError(null);
                      setNotice(null);
                    }}
                    className="shrink-0 rounded-full border border-border px-3 py-1 text-xs text-muted"
                    aria-label={`Remove ${passkey.label}`}
                  >
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {solePasswordlessKey && (
        <p className="mt-2 text-xs text-muted">
          Add a backup passkey before removing your only passkey.
        </p>
      )}

      {passkeys !== null && passkeys.length === 0 && (
        <p className="mt-4 text-sm text-muted">No passkeys yet.</p>
      )}

      {!supported ? (
        <p className="mt-4 rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-muted">
          This browser cannot create passkeys. Your existing passkeys are listed above
          and still work on a browser that can.
        </p>
      ) : adding ? (
        <div className="mt-4 space-y-3">
          <label className="block text-xs uppercase tracking-wide text-muted" htmlFor="passkey-label">
            Name this passkey
          </label>
          <input
            id="passkey-label"
            className={fieldCls}
            placeholder="Work laptop"
            maxLength={64}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          {hasPassword && (
            <>
              <label className="block text-xs uppercase tracking-wide text-muted" htmlFor="passkey-password">
                Confirm your password
              </label>
              <input
                id="passkey-password"
                type="password"
                autoComplete="current-password"
                className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 outline-none focus:border-accent"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </>
          )}
          <div className="flex flex-wrap gap-2">
            {hasPassword && (
              <button
                type="button"
                onClick={() => void addWithPassword()}
                disabled={busy || password.length < 8}
                className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
              >
                {busy ? "…" : "Create passkey"}
              </button>
            )}
            {canUsePasskeyReauth && (
              <button
                type="button"
                onClick={() => void addWithExistingPasskey()}
                disabled={busy}
                className={
                  hasPassword
                    ? "rounded-full border border-border px-5 py-2 text-sm disabled:opacity-60"
                    : "rounded-full bg-gradient-to-r from-accent to-accent-2 px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
                }
              >
                {busy ? "…" : hasPassword ? "Confirm with existing passkey" : "Create backup passkey"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setPassword("");
              }}
              className="rounded-full border border-border px-5 py-2 text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setAdding(true);
            setError(null);
            setNotice(null);
          }}
          className="mt-4 rounded-full bg-gradient-to-r from-accent to-accent-2 px-5 py-2 text-sm font-medium text-white"
        >
          Add a passkey
        </button>
      )}
    </section>
  );
}
