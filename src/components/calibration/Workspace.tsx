// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport workspace
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createToneProbe, type ToneProbe } from "@/lib/calibration-audio";
import { calibrationDisplaysApi, displayLink, type DisplayProfileOption } from "@/lib/calibration-displays";
import { resonanceTestApi } from "@/lib/calibration-resonance";
import { failureText, UNEXPLAINED_REFUSAL } from "@/lib/failure-text";
import { BiometricChoiceRequired } from "@/lib/privacy-choice";
import { calibrationPassportApi, PersonalisationChoiceRequired } from "@/lib/calibration-passport-api";
import { emptyComponents, type CalibrationPassport, type PassportComponents } from "@/lib/calibration-passport-contracts";
import type { CalibrationMessages } from "@/lib/calibration-messages";
import { DisplayLink } from "./DisplayLink";
import { browserConnect, ResonanceTest, type ResonanceDependencies } from "./ResonanceTest";
import { HeadphoneCheck } from "./HeadphoneCheck";
import { HearingTest } from "./HearingTest";
import { LoopbackTest, type LoopbackRunner } from "./LoopbackTest";
import { PassportSummary } from "./PassportSummary";
import { TinnitusMatch } from "./TinnitusMatch";

/** Server and audio dependencies, replaceable in tests. */
export interface WorkspaceDependencies {
  /** Passport API client. */ api: typeof calibrationPassportApi;
  /** Display profile client. */ displays: typeof calibrationDisplaysApi;
  /** Resonance test server, sensor and timing. */ resonance: ResonanceDependencies;
  /** Creates the tone probe on first use, or returns ``null`` without Web Audio. */ createProbe: () => ToneProbe | null;
  /** Optional guided acoustic loopback runner override for deterministic tests. */ runLoopback?: LoopbackRunner;
  /** Optional loopback capability override for deterministic tests. */ loopbackSupported?: boolean;
}

/** Milliseconds of heart beats collected before each batch is sent during the resonance test. */
const RESONANCE_BATCH_MS = 5000;

const DEFAULTS: WorkspaceDependencies = {
  api: calibrationPassportApi,
  displays: calibrationDisplaysApi,
  resonance: {
    api: resonanceTestApi,
    passports: calibrationPassportApi,
    connector: browserConnect,
    batchMs: RESONANCE_BATCH_MS,
  },
  createProbe: createToneProbe,
};

/** Loads the caller's passport, runs the listening checks and saves each result as a new revision. */
export function Workspace({ messages, dependencies = DEFAULTS }: {
  /** Interface messages. */ messages: CalibrationMessages;
  /** Server and audio dependencies. */ dependencies?: WorkspaceDependencies;
}) {
  const { api, displays, resonance, createProbe, runLoopback, loopbackSupported } = dependencies;
  const [passport, setPassport] = useState<CalibrationPassport | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "saved" | "choice" | "error"; text: string } | null>(null);
  const [probe] = useState<ToneProbe | null>(() => createProbe());
  const [displayList, setDisplayList] = useState<{ options: DisplayProfileOption[]; readAt: number } | null>(null);
  const [displaysFailed, setDisplaysFailed] = useState(false);
  const passportRef = useRef<CalibrationPassport | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.read(controller.signal)
      .then((current) => {
        passportRef.current = current;
        setPassport(current);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setNotice({ kind: "error", text: `${messages.failed} ${failureText(error, UNEXPLAINED_REFUSAL)}` });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoaded(true);
      });
    return () => controller.abort();
  }, [api, messages]);

  useEffect(() => {
    const controller = new AbortController();
    displays.list(controller.signal)
      .then((options) => setDisplayList({ options, readAt: Date.now() }))
      .catch(() => {
        if (!controller.signal.aborted) setDisplaysFailed(true);
      });
    return () => controller.abort();
  }, [displays]);

  useEffect(() => () => { void probe?.dispose(); }, [probe]);

  async function save(update: Partial<PassportComponents>) {
    const current = passportRef.current;
    const components = { ...(current?.components ?? emptyComponents()), ...update };
    setBusy(true);
    setNotice(null);
    try {
      const saved = await api.save(current, components, new AbortController().signal);
      passportRef.current = saved;
      setPassport(saved);
      setNotice({ kind: "saved", text: messages.saved });
    } catch (error) {
      if (error instanceof BiometricChoiceRequired) {
        setNotice({ kind: "choice", text: messages.iafNeedsChoice });
      } else if (error instanceof PersonalisationChoiceRequired) {
        setNotice({ kind: "choice", text: messages.needsChoice });
      } else {
        setNotice({ kind: "error", text: `${messages.failed} ${failureText(error, UNEXPLAINED_REFUSAL)}` });
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setNotice(null);
    try {
      await api.remove(new AbortController().signal);
      passportRef.current = null;
      setPassport(null);
    } catch (error) {
      setNotice({ kind: "error", text: `${messages.failed} ${failureText(error, UNEXPLAINED_REFUSAL)}` });
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return <p role="status">{messages.loading}</p>;
  return (
    <div className="space-y-5">
      {notice ? (
        <p role={notice.kind === "saved" ? "status" : "alert"} className="rounded-lg border border-border p-3 text-sm">
          {notice.kind === "choice" ? (
            <>
              <span lang="en" translate="no">{notice.text}</span>{" "}
              <Link href="/privacy" className="text-accent underline">{messages.privacyLink}</Link>
            </>
          ) : notice.text}
        </p>
      ) : null}
      {busy ? <p role="status" className="text-sm text-muted">{messages.saving}</p> : null}
      <PassportSummary passport={passport} messages={messages} busy={busy} onRemove={() => void remove()} />
      <ResonanceTest
        messages={messages}
        dependencies={resonance}
        onFinished={(measured) => {
          if (measured === null) return;
          passportRef.current = measured;
          setPassport(measured);
        }}
      />
      <HeadphoneCheck probe={probe} messages={messages} onDone={(headphones) => void save({ headphones })} />
      <LoopbackTest
        messages={messages}
        current={passport?.components.audio_loopback ?? null}
        busy={busy}
        supported={loopbackSupported}
        runLoopback={runLoopback}
        onDone={(audio_loopback) => void save({ audio_loopback })}
      />
      <HearingTest probe={probe} messages={messages} onDone={(hearing) => void save({ hearing })} />
      <TinnitusMatch probe={probe} messages={messages} onDone={(tinnitus) => void save({ tinnitus })} />
      <DisplayLink
        options={displayList?.options ?? null}
        checkedAt={displayList?.readAt ?? 0}
        failed={displaysFailed}
        linked={passport?.components.display ?? null}
        messages={messages}
        busy={busy}
        onLink={(option) => void save({ display: displayLink(option) })}
        onUnlink={() => void save({ display: null })}
      />
    </div>
  );
}
