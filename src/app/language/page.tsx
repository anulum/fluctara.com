// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Language & accessibility: choose the interface language (applied
// live to the document's lang/dir, so right-to-left scripts render correctly)
// and toggle accessibility preferences, persisted to the i18n profile.
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { api, type Language } from "@/lib/api";

interface Prefs {
  language: string;
  reduce_motion: boolean;
  high_contrast: boolean;
  large_text: boolean;
  dyslexia_font: boolean;
}

const DEFAULTS: Prefs = {
  language: "en",
  reduce_motion: false,
  high_contrast: false,
  large_text: false,
  dyslexia_font: false,
};

const TOGGLES: { key: keyof Prefs; label: string; hint: string }[] = [
  { key: "reduce_motion", label: "Reduce motion", hint: "Calmer transitions and pacer animation." },
  { key: "high_contrast", label: "High contrast", hint: "Stronger foreground/background separation." },
  { key: "large_text", label: "Larger text", hint: "Increase the base font size." },
  { key: "dyslexia_font", label: "Dyslexia-friendly font", hint: "Use a more legible typeface." },
];

export default function LanguagePage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [languages, setLanguages] = useState<Language[]>([]);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const load = useCallback(() => {
    api
      .i18nLanguages()
      .then((d) => setLanguages(d.languages))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load languages"));
    // The language has no field on the accessibility profile, so it lives in
    // local storage; the accessibility toggles come from the saved profile.
    const savedLang = localStorage.getItem("fluctara_language");
    api
      .getPreferenceProfile()
      .then((p) =>
        setPrefs((cur) => ({
          ...cur,
          language: savedLang ?? cur.language,
          high_contrast: p.high_contrast ?? cur.high_contrast,
          reduce_motion: p.reduced_motion ?? cur.reduce_motion,
          dyslexia_font: p.dyslexia_friendly ?? cur.dyslexia_font,
          large_text: (p.font_scale ?? 1) > 1,
        })),
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  // Apply the preferences to the live document.
  useEffect(() => {
    const lang = languages.find((l) => l.code === prefs.language);
    const root = document.documentElement;
    root.lang = prefs.language;
    root.dir = lang?.dir ?? "ltr";
    root.style.fontSize = prefs.large_text ? "112.5%" : "";
    root.dataset.reduceMotion = prefs.reduce_motion ? "true" : "";
    root.dataset.highContrast = prefs.high_contrast ? "true" : "";
    root.dataset.dyslexiaFont = prefs.dyslexia_font ? "true" : "";
  }, [prefs, languages]);

  const save = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      localStorage.setItem("fluctara_language", prefs.language);
      await api.setPreferenceProfile({
        high_contrast: prefs.high_contrast,
        reduced_motion: prefs.reduce_motion,
        dyslexia_friendly: prefs.dyslexia_font,
        font_scale: prefs.large_text ? 1.125 : 1.0,
      });
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save preferences");
    } finally {
      setBusy(false);
    }
  }, [prefs]);

  const update = useCallback(<K extends keyof Prefs>(key: K, value: Prefs[K]) => {
    setPrefs((p) => ({ ...p, [key]: value }));
    setSaved(false);
  }, []);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-2xl px-6 py-8">
        <h2 className="text-xl font-semibold">Language &amp; accessibility</h2>
        <p className="mt-1 text-sm text-muted">
          Your choices apply immediately and are saved to your profile.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <label className="mt-6 block text-sm text-muted">
          Interface language
          <select
            value={prefs.language}
            onChange={(e) => update("language", e.target.value)}
            aria-label="Interface language"
            className="mt-1 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
          >
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.native} ({l.name})
              </option>
            ))}
          </select>
        </label>

        <fieldset className="mt-6 space-y-3">
          <legend className="text-sm font-medium text-muted">Accessibility</legend>
          {TOGGLES.map((t) => (
            <label
              key={t.key}
              className="flex items-start justify-between gap-4 rounded-xl border border-border bg-surface p-4"
            >
              <span>
                <span className="text-sm font-medium">{t.label}</span>
                <span className="mt-0.5 block text-xs text-muted">{t.hint}</span>
              </span>
              <input
                type="checkbox"
                checked={prefs[t.key] as boolean}
                onChange={(e) => update(t.key, e.target.checked)}
                aria-label={t.label}
                className="mt-1 accent-accent"
              />
            </label>
          ))}
        </fieldset>

        <div className="mt-6 flex items-center gap-3">
          <button
            onClick={() => void save()}
            disabled={busy}
            className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save preferences"}
          </button>
          {saved && <span className="text-sm text-accent">Saved</span>}
        </div>
      </main>
    </div>
  );
}
