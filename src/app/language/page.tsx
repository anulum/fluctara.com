// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Language & accessibility: choose the interface language (applied
// live to the document's lang/dir), Calm Chrome, gentle sensory-load governor,
// dichromatic colour-vision isoluminant LUTs, and accessibility preferences.
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { TimeZoneSetting } from "@/components/TimeZoneSetting";
import { api, type Language } from "@/lib/api";
import {
  applyAccessibilityPreferences,
  persistAccessibilityPreferences,
  profileSettings,
  readAccessibilityPreferences,
  type CvdPaletteMode,
} from "@/lib/accessibility";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_KEY,
  formatMessage,
  isSupportedInterfaceLanguage,
  messagesFor,
  normalizedLanguage,
  setInterfaceLanguage,
  textDirectionForLanguage,
  useInterfaceLanguage,
  useMessages,
} from "@/lib/i18n";

interface Prefs {
  language: string;
  reduce_motion: boolean;
  /** Tactile output axis; kept on this device, independent of reduced motion. */
  tactile_output: boolean;
  /** Vibration-cue axis; kept on this device, independent of reduced motion. */
  haptic_cues: boolean;
  high_contrast: boolean;
  large_text: boolean;
  dyslexia_font: boolean;
  /** Warm low-contrast palette, predictable transitions, and zero surprise popups. */
  calm_chrome: boolean;
  /** Unified gentle audio+visual+haptic sensory-load governor on this device. */
  gentle_sensory_load: boolean;
  /** Dichromatic colour-vision isoluminant LUT override kept on this device. */
  cvd_palette: CvdPaletteMode;
}

const DEFAULTS: Prefs = {
  language: DEFAULT_LANGUAGE,
  reduce_motion: false,
  tactile_output: true,
  haptic_cues: true,
  high_contrast: false,
  large_text: false,
  dyslexia_font: false,
  calm_chrome: false,
  gentle_sensory_load: false,
  cvd_palette: "none",
};

const TOGGLES: {
  key: Exclude<keyof Prefs, "language" | "cvd_palette">;
  labelKey: keyof ReturnType<typeof messagesFor>["language"];
  hintKey: keyof ReturnType<typeof messagesFor>["language"];
}[] = [
  { key: "reduce_motion", labelKey: "reduceMotion", hintKey: "reduceMotionHint" },
  { key: "tactile_output", labelKey: "tactileOutput", hintKey: "tactileOutputHint" },
  { key: "haptic_cues", labelKey: "hapticCues", hintKey: "hapticCuesHint" },
  { key: "high_contrast", labelKey: "highContrast", hintKey: "highContrastHint" },
  { key: "large_text", labelKey: "largeText", hintKey: "largeTextHint" },
  { key: "dyslexia_font", labelKey: "dyslexiaFont", hintKey: "dyslexiaFontHint" },
  { key: "calm_chrome", labelKey: "calmChrome", hintKey: "calmChromeHint" },
  { key: "gentle_sensory_load", labelKey: "gentleSensoryLoad", hintKey: "gentleSensoryLoadHint" },
];

const CVD_OPTIONS: readonly {
  value: CvdPaletteMode;
  labelKey: keyof ReturnType<typeof messagesFor>["language"];
}[] = [
  { value: "none", labelKey: "cvdPaletteNone" },
  { value: "protanopia", labelKey: "cvdPaletteProtanopia" },
  { value: "deuteranopia", labelKey: "cvdPaletteDeuteranopia" },
  { value: "tritanopia", labelKey: "cvdPaletteTritanopia" },
];

/** Authenticated language and accessibility preferences screen. */
export default function LanguagePage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const messages = useMessages();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">
        {messages.app.loading}
      </div>
    );
  }

  return <LanguageContent key={user.id} />;
}

/** Per-account language and accessibility controls with stale-response guards. */
function LanguageContent() {
  const activeLanguage = useInterfaceLanguage();
  const messages = useMessages();

  const [languages, setLanguages] = useState<Language[]>([]);
  const [prefs, setPrefs] = useState<Prefs>(() => {
    // Tactile, haptic, Calm Chrome, sensory-load, and colour-vision LUT choices live on this device only.
    const local = readAccessibilityPreferences();
    return {
      ...DEFAULTS,
      language: activeLanguage,
      tactile_output: local.tactileOutput,
      haptic_cues: local.hapticCues,
      calm_chrome: local.calmChrome,
      gentle_sensory_load: local.sensoryLoadMode === "gentle",
      cvd_palette: local.cvdPalette,
    };
  });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef(false);
  const profileEpochRef = useRef(0);

  const load = useCallback(() => {
    const profileEpoch = ++profileEpochRef.current;
    api
      .i18nLanguages()
      .then((d) => {
        if (!activeRef.current) return;
        setLanguages(d.languages.filter((item) => isSupportedInterfaceLanguage(item.code)));
      })
      .catch((e) => {
        if (!activeRef.current) return;
        setError(failureText(e, messagesFor(DEFAULT_LANGUAGE).language.loadError));
      });
    const savedLang = localStorage.getItem(LANGUAGE_KEY);
    api
      .getPreferenceProfile()
      .then((profile) => {
        if (profileEpochRef.current !== profileEpoch) return;
        const p = profileSettings(profile);
        const serverLanguage =
          typeof p.language === "string" && p.language.trim() !== "" ? p.language : null;
        const language = normalizedLanguage(serverLanguage ?? savedLang ?? DEFAULT_LANGUAGE);
        setInterfaceLanguage(language);
        setPrefs((cur) => ({
          ...cur,
          language,
          high_contrast: p.high_contrast ?? cur.high_contrast,
          reduce_motion: p.reduced_motion ?? cur.reduce_motion,
          dyslexia_font: p.dyslexia_friendly ?? cur.dyslexia_font,
          large_text: (p.font_scale ?? 1) > 1,
        }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    activeRef.current = true;
    load();
    return () => {
      activeRef.current = false;
      profileEpochRef.current += 1;
    };
  }, [load]);

  // Apply the preferences to the live document.
  useEffect(() => {
    const rendered = normalizedLanguage(prefs.language);
    const root = document.documentElement;
    root.lang = rendered;
    root.dir = textDirectionForLanguage(rendered);
    applyAccessibilityPreferences({
      reducedMotion: prefs.reduce_motion,
      tactileOutput: prefs.tactile_output,
      hapticCues: prefs.haptic_cues,
      highContrast: prefs.high_contrast,
      dyslexiaFont: prefs.dyslexia_font,
      fontScale: prefs.large_text ? 1.125 : 1,
      calmChrome: prefs.calm_chrome,
      sensoryLoadMode: prefs.gentle_sensory_load ? "gentle" : "standard",
      cvdPalette: prefs.cvd_palette,
    });
    setInterfaceLanguage(prefs.language);
  }, [prefs, languages]);

  const save = useCallback(async () => {
    profileEpochRef.current += 1;
    setError(null);
    setBusy(true);
    try {
      const savedLanguage = normalizedLanguage(prefs.language);
      await api.setPreferenceProfile({
        language: savedLanguage,
        high_contrast: prefs.high_contrast,
        reduced_motion: prefs.reduce_motion,
        dyslexia_friendly: prefs.dyslexia_font,
        font_scale: prefs.large_text ? 1.125 : 1.0,
      });
      if (!activeRef.current) return;
      localStorage.setItem(LANGUAGE_KEY, savedLanguage);
      persistAccessibilityPreferences({
        reducedMotion: prefs.reduce_motion,
        tactileOutput: prefs.tactile_output,
        hapticCues: prefs.haptic_cues,
        highContrast: prefs.high_contrast,
        dyslexiaFont: prefs.dyslexia_font,
        fontScale: prefs.large_text ? 1.125 : 1,
        calmChrome: prefs.calm_chrome,
        sensoryLoadMode: prefs.gentle_sensory_load ? "gentle" : "standard",
        cvdPalette: prefs.cvd_palette,
      });
      setSaved(true);
    } catch (e) {
      if (!activeRef.current) return;
      setError(failureText(e, messages.language.saveError));
    } finally {
      if (activeRef.current) setBusy(false);
    }
  }, [messages.language.saveError, prefs]);

  const update = useCallback(<K extends keyof Prefs>(key: K, value: Prefs[K]) => {
    profileEpochRef.current += 1;
    setPrefs((p) => ({ ...p, [key]: value }));
    setSaved(false);
  }, []);

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto min-w-0 max-w-2xl px-6 py-8">
        <h1 className="text-xl font-semibold">{messages.language.title}</h1>
        <p className="mt-1 text-sm text-muted">
          {messages.language.intro}
        </p>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400"
          >
            {error}
          </p>
        )}

        <label className="mt-6 block text-sm text-muted">
          {messages.language.interfaceLanguage}
          <select
            value={prefs.language}
            onChange={(e) => update("language", e.target.value)}
            aria-label={messages.language.interfaceLanguage}
            aria-describedby="language-notice"
            className="mt-1 min-h-11 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
          >
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.native} ({l.name})
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-muted">
            {formatMessage(messages.language.languagesAvailable, { count: languages.length }, prefs.language)}
          </span>
        </label>

        <p id="language-notice" className="mt-2 text-sm text-muted">
          {messages.language.languageNotice}
        </p>

        <TimeZoneSetting />

        <fieldset className="mt-6 min-w-0 space-y-3">
          <legend className="text-sm font-medium text-muted">
            {messages.language.accessibility}
          </legend>
          {TOGGLES.map((t) => (
            <label
              key={t.key}
              className="flex min-w-0 items-start justify-between gap-4 rounded-xl border border-border bg-surface p-4"
            >
              <span className="min-w-0">
                <span className="text-sm font-medium">
                  {messages.language[t.labelKey]}
                </span>
                <span className="mt-0.5 block text-xs text-muted">
                  {messages.language[t.hintKey]}
                </span>
              </span>
              <input
                type="checkbox"
                checked={prefs[t.key]}
                onChange={(e) => update(t.key, e.target.checked)}
                aria-label={messages.language[t.labelKey]}
                className="mt-1 h-11 w-11 shrink-0 accent-accent"
              />
            </label>
          ))}

          <label className="block rounded-xl border border-border bg-surface p-4 text-sm">
            <span className="font-medium">{messages.language.cvdPalette}</span>
            <span className="mt-0.5 block text-xs text-muted">
              {messages.language.cvdPaletteHint}
            </span>
            <select
              value={prefs.cvd_palette}
              onChange={(e) => update("cvd_palette", e.target.value as CvdPaletteMode)}
              aria-label={messages.language.cvdPalette}
              className="mt-2 min-h-11 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
            >
              {CVD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {messages.language[opt.labelKey]}
                </option>
              ))}
            </select>
          </label>
        </fieldset>

        <div className="mt-6 flex items-center gap-3">
          <button
            onClick={() => void save()}
            disabled={busy}
            className="min-h-11 rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {busy ? messages.language.saving : messages.language.save}
          </button>
          {saved && (
            <span role="status" className="text-sm text-accent">
              {messages.language.saved}
            </span>
          )}
        </div>
      </main>
    </div>
  );
}
