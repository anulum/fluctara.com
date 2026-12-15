// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Progressive, skippable calibration-first onboarding
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { AppHeader } from "@/components/AppHeader";
import {
  persistAccessibilityPreferences,
  readAccessibilityPreferences,
} from "@/lib/accessibility";
import { api, type SovereigntyProfileField } from "@/lib/api";
import { noticeVersionFor } from "@/lib/privacy-choice";
import { useAuth } from "@/lib/auth";
import {
  ONBOARDING_STEPS,
  buildProfileRevision,
  clearOnboardingDraft,
  loadOnboardingDraft,
  newOnboardingDraft,
  profileDiff,
  recommendPreset,
  saveOnboardingDraft,
  toggleGoal,
  type OnboardingDraft,
  type ProfileDiffEntry,
} from "@/lib/onboarding";

interface Completion {
  recommendation: string;
  digest: string;
  revision: number;
  fieldIds: string[];
  diff: ProfileDiffEntry[];
}

interface Choice {
  value: string;
  label: string;
  detail?: string;
}

const TITLES = [
  "Your setup, at your pace",
  "Audio channel and comfort",
  "Visual comfort",
  "Tactile output",
  "Available devices",
  "Accessibility",
  "Your goals",
  "Review before saving",
] as const;

const PREFER_NOT = { value: "prefer_not_to_say", label: "Prefer not to answer" };

function humanize(key: string): string {
  const value = key.replace(/_/g, " ");
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function ChoiceGroup({
  name,
  legend,
  value,
  choices,
  onChange,
}: {
  name: string;
  legend: string;
  value: string;
  choices: readonly Choice[];
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">{legend}</legend>
      {choices.map((choice) => (
        <label
          key={choice.value}
          className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface-2 px-4 py-3"
        >
          <input
            type="radio"
            name={name}
            value={choice.value}
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
            className="mt-1 accent-accent"
          />
          <span>
            <span className="block text-sm font-medium">{choice.label}</span>
            {choice.detail && <span className="mt-1 block text-xs text-muted">{choice.detail}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function SelectField({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: readonly Choice[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 min-h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-foreground"
      >
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value}>
            {choice.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function StepContent({
  draft,
  goals,
  update,
}: {
  draft: OnboardingDraft;
  goals: Record<string, string>;
  update: <K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) => void;
}) {
  const step = ONBOARDING_STEPS[draft.step];
  if (step === "welcome") {
    return (
      <div className="space-y-4 text-sm text-muted">
        <p>
          This optional setup records only the choices you approve. It is a comfort and
          accessibility calibration, not a hearing, vision, neurological, or medical test.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>You can skip any answer or the entire onboarding.</li>
          <li>Your draft stays in this browser until you explicitly save it.</li>
          <li>You can inspect, export, correct, revoke, or delete saved fields later.</li>
        </ul>
      </div>
    );
  }
  if (step === "audio") {
    return (
      <ChoiceGroup
        name="audioComfort"
        legend="Choose a conservative starting level for binaural presentation"
        value={draft.audioComfort}
        onChange={(value) => update("audioComfort", value as OnboardingDraft["audioComfort"])}
        choices={[
          { value: "avoid", label: "Avoid binaural presentation" },
          { value: "low", label: "Low" },
          { value: "medium", label: "Medium" },
          { value: "high", label: "High" },
          { value: "unknown", label: "I do not know — start conservatively" },
          PREFER_NOT,
        ]}
      />
    );
  }
  if (step === "visual") {
    return (
      <ChoiceGroup
        name="visualMotion"
        legend="How should animated visual material behave?"
        value={draft.visualMotion}
        onChange={(value) => update("visualMotion", value as OnboardingDraft["visualMotion"])}
        choices={[
          { value: "system", label: "Follow my system setting" },
          { value: "reduce", label: "Reduce motion" },
          { value: "standard", label: "Standard motion" },
          PREFER_NOT,
        ]}
      />
    );
  }
  if (step === "tactile") {
    return (
      <ChoiceGroup
        name="tactile"
        legend="Is supported tactile output available and wanted?"
        value={draft.tactile}
        onChange={(value) => update("tactile", value as OnboardingDraft["tactile"])}
        choices={[
          {
            value: "unsupported",
            label: "No supported tactile device",
            detail: "No tactile preference will be stored.",
          },
          { value: "enabled", label: "Available — enable when supported" },
          { value: "disabled", label: "Available — keep it disabled" },
          PREFER_NOT,
        ]}
      />
    );
  }
  if (step === "devices") {
    return (
      <ChoiceGroup
        name="audioDevice"
        legend="What audio output is available now?"
        value={draft.audioDevice}
        onChange={(value) => update("audioDevice", value as OnboardingDraft["audioDevice"])}
        choices={[
          {
            value: "none",
            label: "No audio device",
            detail: "You can finish setup and use non-audio alternatives.",
          },
          { value: "headphones", label: "Headphones" },
          { value: "speakers", label: "Speakers" },
          PREFER_NOT,
        ]}
      />
    );
  }
  if (step === "accessibility") {
    return (
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          label="Screen reader"
          value={draft.screenReader}
          choices={[
            { value: "system", label: "Follow my system" },
            { value: "enabled", label: "Enabled" },
            { value: "disabled", label: "Disabled" },
            PREFER_NOT,
          ]}
          onChange={(value) => update("screenReader", value as OnboardingDraft["screenReader"])}
        />
        <SelectField
          label="Keyboard navigation"
          value={draft.keyboard}
          choices={[
            { value: "enabled", label: "Enabled" },
            { value: "disabled", label: "Disabled" },
            PREFER_NOT,
          ]}
          onChange={(value) => update("keyboard", value as OnboardingDraft["keyboard"])}
        />
        <SelectField
          label="Captions and text equivalents"
          value={draft.captions}
          choices={[
            { value: "always", label: "Always" },
            { value: "when_available", label: "When available" },
            { value: "off", label: "Off" },
            PREFER_NOT,
          ]}
          onChange={(value) => update("captions", value as OnboardingDraft["captions"])}
        />
        <SelectField
          label="Touch target size"
          value={draft.touchTargets}
          choices={[
            { value: "standard", label: "Standard" },
            { value: "enlarged", label: "Enlarged" },
            PREFER_NOT,
          ]}
          onChange={(value) => update("touchTargets", value as OnboardingDraft["touchTargets"])}
        />
        <SelectField
          label="Sensory alternative"
          value={draft.alternative}
          choices={[
            { value: "none", label: "No preference" },
            { value: "gentle", label: "Gentle (reduced sensory load)" },
            { value: "monaural", label: "Monaural audio (no binaural beats)" },
            { value: "bone_conduction", label: "Bone conduction audio" },
            { value: "audio", label: "Audio alternative" },
            { value: "visual", label: "Visual" },
            { value: "tactile", label: "Tactile" },
            { value: "text", label: "Text" },
            PREFER_NOT,
          ]}
          onChange={(value) => update("alternative", value as OnboardingDraft["alternative"])}
        />
      </div>
    );
  }
  if (step === "goals") {
    return (
      <div className="space-y-5">
        <fieldset>
          <legend className="text-sm font-medium">Choose zero or more goals</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.keys(goals).map((goal) => {
              const selected = draft.goals.includes(goal);
              return (
                <button
                  key={goal}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => update("goals", toggleGoal(draft.goals, goal))}
                  className={`min-h-11 rounded-full px-4 py-2 text-sm ${
                    selected ? "bg-accent text-white" : "border border-border text-muted"
                  }`}
                >
                  {humanize(goal)}
                </button>
              );
            })}
          </div>
        </fieldset>
        <SelectField
          label="Experience with sensory wellness tools"
          value={draft.experience}
          choices={[
            { value: "new", label: "New" },
            { value: "familiar", label: "Familiar" },
            { value: "experienced", label: "Experienced" },
            PREFER_NOT,
          ]}
          onChange={(value) => update("experience", value as OnboardingDraft["experience"])}
        />
      </div>
    );
  }
  return (
    <div className="space-y-5 text-sm">
      <div className="rounded-xl border border-border bg-surface-2 p-4">
        <h2 className="font-medium">What will be saved</h2>
        <ul className="mt-2 space-y-1 text-muted">
          <li>Audio comfort: {humanize(draft.audioComfort)}</li>
          <li>Motion: {humanize(draft.visualMotion)}</li>
          <li>Tactile: {humanize(draft.tactile)}</li>
          <li>Accessibility preferences and experience state</li>
          <li>
            Goals: {draft.goals.length ? draft.goals.map(humanize).join(", ") : "None"}
            {" "}(used for this recommendation, not stored)
          </li>
        </ul>
        <p className="mt-3 text-xs text-muted">
          The current device answer is used only for this journey and is not added to your
          personal profile.
        </p>
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4">
        <input
          aria-label="Save personalisation choices"
          type="checkbox"
          checked={draft.consent}
          onChange={(event) => update("consent", event.target.checked)}
          className="mt-1 accent-accent"
        />
        <span>
          <span className="block font-medium">Save these optional personalisation choices</span>
          <span className="mt-1 block text-xs text-muted">
            I can withdraw permission and delete or export the fields later. Skipping remains
            available without penalty.
          </span>
        </span>
      </label>
    </div>
  );
}

function OnboardingContent({
  userId,
  currentUserIdRef,
}: {
  userId: string;
  currentUserIdRef: RefObject<string | null>;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<OnboardingDraft | null>(null);
  const [goals, setGoals] = useState<Record<string, string>>({});
  const [previousFields, setPreviousFields] = useState<SovereigntyProfileField[]>([]);
  const [previousRevision, setPreviousRevision] = useState(0);
  const [noticeVersion, setNoticeVersion] = useState("");
  const [completion, setCompletion] = useState<Completion | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef(true);

  useEffect(() => {
    activeRef.current = true;
    const restored = loadOnboardingDraft(window.localStorage, userId);
    const initialDraft = restored ?? newOnboardingDraft(window.crypto.randomUUID());
    Promise.all([api.onboardingGoals(), api.privacyRegistry(), api.privacySovereignty()])
      .then(([goalResult, registry, sovereignty]) => {
        if (!activeRef.current) return;
        setDraft(initialDraft);
        setGoals(goalResult.goals);
        setNoticeVersion(noticeVersionFor(registry, "PUR-PERSONALISE"));
        const profile = sovereignty.body_and_sensory_profile;
        if (profile) {
          setPreviousRevision(profile.current_revision);
          const latest = profile.revisions[profile.revisions.length - 1];
          if (latest) setPreviousFields(latest.fields);
        }
      })
      .catch((reason: unknown) => {
        if (!activeRef.current) return;
        setDraft(initialDraft);
        setError(reason instanceof Error ? reason.message : "Could not load onboarding");
      });
    return () => {
      activeRef.current = false;
    };
  }, [userId]);

  const update = useCallback(
    <K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) => {
      setDraft((current) => {
        const next = { ...(current as OnboardingDraft), [key]: value };
        saveOnboardingDraft(window.localStorage, userId, next);
        return next;
      });
    },
    [userId],
  );

  const currentTitle = useMemo(() => (draft ? TITLES[draft.step] : "Loading"), [draft]);

  const move = useCallback(
    (direction: -1 | 1) => {
      const activeDraft = draft as OnboardingDraft;
      update(
        "step",
        Math.max(0, Math.min(ONBOARDING_STEPS.length - 1, activeDraft.step + direction)),
      );
      document.getElementById("onboarding-heading")?.focus();
    },
    [draft, update],
  );

  const skip = useCallback(() => {
    clearOnboardingDraft(window.localStorage, userId);
    router.push("/session");
  }, [router, userId]);

  const startOver = useCallback(() => {
    const replacement = newOnboardingDraft(window.crypto.randomUUID());
    saveOnboardingDraft(window.localStorage, userId, replacement);
    setDraft(replacement);
    setCompletion(null);
    setRevoked(false);
    setError(null);
  }, [userId]);

  const submit = useCallback(async () => {
    const approvedDraft = draft as OnboardingDraft;
    setError(null);
    setSubmitting(true);
    try {
      await api.recordPrivacyConsent({
        purpose: "PUR-PERSONALISE",
        granted: true,
        notice_version: noticeVersion,
        policy_region: "unknown",
      });
      if (!activeRef.current) return;
      const request = buildProfileRevision(
        approvedDraft,
        previousFields,
        previousRevision,
        noticeVersion,
        new Date().toISOString(),
      );
      const revision = await api.appendBodyProfileRevision(request);
      clearOnboardingDraft(window.localStorage, userId);
      if (
        currentUserIdRef.current === userId &&
        approvedDraft.visualMotion !== "prefer_not_to_say"
      ) {
        const systemReduced =
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const reducedMotion =
          approvedDraft.visualMotion === "reduce"
            ? true
            : approvedDraft.visualMotion === "standard"
              ? false
              : systemReduced;
        persistAccessibilityPreferences({
          ...readAccessibilityPreferences(),
          reducedMotion,
        });
      }
      if (!activeRef.current) return;
      setCompletion({
        recommendation: recommendPreset(goals, approvedDraft.goals),
        digest: revision.digest,
        revision: revision.revision,
        fieldIds: request.fields.map((field) => field.field_id),
        diff: profileDiff(previousFields, revision.fields),
      });
      setPreviousRevision(revision.revision);
      setPreviousFields(revision.fields);
    } catch (reason: unknown) {
      if (!activeRef.current) return;
      setError(reason instanceof Error ? reason.message : "Could not save calibration");
    } finally {
      if (activeRef.current) {
        setSubmitting(false);
      }
    }
  }, [currentUserIdRef, draft, goals, noticeVersion, previousFields, previousRevision, userId]);

  const revoke = useCallback(async () => {
    const saved = completion as Completion;
    setError(null);
    setRevoking(true);
    try {
      await api.withdrawPrivacyConsent("PUR-PERSONALISE");
      if (currentUserIdRef.current !== userId) return;
      try {
        const deleted = await api.deletePrivacyFields({
          domain: "body_profile",
          idempotency_key: `onboarding-revoke-${saved.revision}`,
          expected_revision: saved.revision,
          field_ids: saved.fieldIds,
        });
        if (activeRef.current) {
          const removed = new Set(saved.fieldIds);
          setPreviousRevision(deleted.deletion.revision);
          setPreviousFields((fields) => fields.filter((field) => !removed.has(field.field_id)));
        }
      } catch (reason: unknown) {
        if (activeRef.current) {
          const detail = reason instanceof Error ? reason.message : "deletion failed";
          setError(
            `Personalisation permission was withdrawn, but the saved fields still need deletion: ${detail}. Open Privacy to retry against current data.`,
          );
        }
        return;
      }
      if (currentUserIdRef.current === userId && saved.fieldIds.includes("FLD-VIS-MOTION")) {
        const systemReduced =
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        persistAccessibilityPreferences({
          ...readAccessibilityPreferences(),
          reducedMotion: systemReduced,
        });
      }
      if (activeRef.current) {
        setRevoked(true);
      }
    } catch (reason: unknown) {
      if (!activeRef.current) return;
      setError(reason instanceof Error ? reason.message : "Could not revoke calibration");
    } finally {
      if (activeRef.current) {
        setRevoking(false);
      }
    }
  }, [completion, currentUserIdRef, userId]);

  if (!draft) {
    return <div className="flex flex-1 items-center justify-center text-muted">Loading…</div>;
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6" aria-busy={submitting || revoking}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            Step {draft.step + 1} of {ONBOARDING_STEPS.length}
          </p>
          <button type="button" onClick={skip} className="min-h-11 px-3 text-sm text-muted underline">
            Skip onboarding
          </button>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-label="Onboarding progress"
          aria-valuemin={1}
          aria-valuemax={ONBOARDING_STEPS.length}
          aria-valuenow={draft.step + 1}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-accent to-accent-2"
            style={{ width: `${((draft.step + 1) / ONBOARDING_STEPS.length) * 100}%` }}
          />
        </div>
        <h1 id="onboarding-heading" tabIndex={-1} className="mt-6 text-2xl font-semibold">
          {currentTitle}
        </h1>
        <p className="mt-2 text-sm text-muted">
          Every answer is optional. “Prefer not to answer” is a first-class choice.
        </p>
        {error && (
          <p role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400">
            {error}
          </p>
        )}

        {completion ? (
          <section className="mt-6 space-y-5 rounded-2xl border border-border bg-surface p-5 sm:p-6">
            <div aria-live="polite">
              <p className="text-sm font-medium text-emerald-400">
                {revoked ? "Calibration revoked and saved fields deleted" : "Calibration saved"}
              </p>
              <h2 className="mt-2 text-xl font-semibold">
                {humanize(completion.recommendation)}
              </h2>
            </div>
            {!revoked && (
              <>
                <div>
                  <h3 className="text-sm font-medium">Profile changes</h3>
                  {completion.diff.length ? (
                    <dl className="mt-2 divide-y divide-border text-sm">
                      {completion.diff.map((entry) => (
                        <div key={entry.fieldId} className="grid gap-1 py-3 sm:grid-cols-3">
                          <dt className="font-medium">{entry.label}</dt>
                          <dd className="text-muted">{entry.before}</dd>
                          <dd>{entry.after}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="mt-2 text-sm text-muted">No profile values changed.</p>
                  )}
                </div>
                <div className="rounded-xl bg-surface-2 p-4 text-xs text-muted">
                  <p>Calibration receipt · revision {completion.revision}</p>
                  <p className="mt-1 break-all font-mono">{completion.digest}</p>
                </div>
              </>
            )}
            <div className="flex flex-wrap gap-3">
              <Link href="/session" className="min-h-11 rounded-full bg-accent px-5 py-3 text-sm font-medium text-white">
                Continue to session
              </Link>
              <Link href="/privacy" className="min-h-11 rounded-full border border-border px-5 py-3 text-sm">
                Inspect, correct, delete or export
              </Link>
              <Link href="/calibration" className="min-h-11 rounded-full border border-border px-5 py-3 text-sm">
                Check headphones and measure hearing
              </Link>
              {!revoked && (
                <button
                  type="button"
                  onClick={() => void revoke()}
                  disabled={revoking}
                  className="min-h-11 rounded-full border border-red-500/40 px-5 py-3 text-sm text-red-400 disabled:opacity-50"
                >
                  {revoking ? "Revoking…" : "Revoke & delete this calibration"}
                </button>
              )}
              <button type="button" onClick={startOver} className="min-h-11 px-3 text-sm text-muted underline">
                Start over
              </button>
            </div>
          </section>
        ) : (
          <section className="mt-6 rounded-2xl border border-border bg-surface p-5 sm:p-6">
            <StepContent draft={draft} goals={goals} update={update} />
            <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-border pt-5">
              {draft.step > 0 && (
                <button type="button" onClick={() => move(-1)} className="min-h-11 rounded-full border border-border px-5 py-2.5 text-sm">
                  Back
                </button>
              )}
              {draft.step < ONBOARDING_STEPS.length - 1 ? (
                <button type="button" onClick={() => move(1)} className="min-h-11 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white">
                  Continue
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={!draft.consent || !noticeVersion || submitting}
                  className="min-h-11 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                >
                  {submitting ? "Saving…" : "Save calibration"}
                </button>
              )}
              <button type="button" onClick={startOver} className="min-h-11 px-3 text-sm text-muted underline">
                Start over
              </button>
              <p className="basis-full text-xs text-muted" aria-live="polite">
                Progress is saved only in this browser until you choose Save calibration.
              </p>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

/**
 * Render the skippable calibration-first onboarding journey isolated per authenticated account.
 *
 * @returns The user-keyed onboarding flow, or a loading placeholder while auth hydrates or redirects.
 */
export default function OnboardingPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const currentUserIdRef = useRef<string | null>(user?.id ?? null);

  useEffect(() => {
    currentUserIdRef.current = user?.id ?? null;
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return <div className="flex flex-1 items-center justify-center text-muted">Loading…</div>;
  }

  return (
    <OnboardingContent
      key={user.id}
      userId={user.id}
      currentUserIdRef={currentUserIdRef}
    />
  );
}
