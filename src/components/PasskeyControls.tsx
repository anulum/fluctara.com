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
import { createPasskey, passkeysSupported, PasskeyError } from "@/lib/webauthn";

/** How a credential describes itself, in words rather than in the wire's terms. */
function describe(passkey: PasskeySummary): string {
  const kind = passkey.device_type === "multiDevice" ? "Synced" : "This device only";
  return passkey.backed_up ? `${kind} · backed up` : kind;
}

/** Render a timestamp as a date, or say plainly that it has not happened. */
function when(value: string | null): string {
  if (value === null) return "never used";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "unknown" : parsed.toLocaleDateString();
}

/**
 * List, add and remove the account's passkeys.
 *
 * Adding or removing one asks for the account password again. That is the
 * server's rule: account credentials may only be created or removed by someone
 * who proves possession now, so a borrowed session cannot quietly enrol or
 * strip an authenticator.
 *
 * @returns The passkey section of the security page.
 */
export function PasskeyControls(): React.JSX.Element {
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

  // Whether this browser has WebAuthn is a platform fact with a different answer
  // on the server, where the API does not exist. Reading it in an effect would
  // cascade a second render on every mount; reading it during render would
  // disagree with the server's markup and break hydration. This is the reader
  // React provides for exactly that: a client snapshot, a server snapshot, and
  // no subscription, because the answer does not change while the page is open.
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

  // The first load is written out rather than calling `refresh`, so the response
  // is bound to a mount: a list that arrives after this component has gone
  // updates nothing. User actions call `refresh` separately; leaving this page
  // during an action can also unmount the component.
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

  const add = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const ceremony = await api.passkeyRegistrationOptions(password);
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
    } catch (e) {
      setError(
        e instanceof PasskeyError || e instanceof Error ? e.message : "Could not add a passkey",
      );
    } finally {
      // The password proved possession for this one ceremony and has no further
      // use; it is cleared whether the ceremony succeeded, failed or was refused.
      setPassword("");
      setBusy(false);
    }
  };

  const remove = async (credentialId: string) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.passkeyDelete(credentialId, removePassword);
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
                {confirming === passkey.credential_id ? (
                  <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-center">
                    <input
                      type="password"
                      autoComplete="current-password"
                      placeholder="Confirm password"
                      aria-label={`Confirm password to remove ${passkey.label}`}
                      value={removePassword}
                      onChange={(e) => setRemovePassword(e.target.value)}
                      className="w-44 rounded-lg border border-border bg-surface px-3 py-1 text-xs outline-none focus:border-accent"
                    />
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => void remove(passkey.credential_id)}
                        disabled={busy || removePassword.length < 8}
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
          <label className="block text-xs uppercase tracking-wide text-muted" htmlFor="passkey-password">
            Confirm your password
          </label>
          <input
            id="passkey-password"
            type="password"
            autoComplete="current-password"
            className={fieldCls}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void add()}
              disabled={busy || password.length < 8}
              className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {busy ? "…" : "Create passkey"}
            </button>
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
