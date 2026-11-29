// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Client-side interface language store and shared shell strings.
"use client";

import { useSyncExternalStore } from "react";

/** Storage key for the non-private interface language preference. */
export const LANGUAGE_KEY = "fluctara_language";
/** English is the shell fallback when no usable preference is saved. */
export const DEFAULT_LANGUAGE = "en";
/** Languages with a complete current shared-shell dictionary. */
export type SupportedLanguage = "en" | "sk";
/** Retain the supplied language tag even when shell text falls back to English. */
export type InterfaceLanguage = string;

type Messages = {
  app: {
    brand: string;
    signOut: string;
    loading: string;
    scrollNavLeft: string;
    scrollNavRight: string;
    themeLight: string;
    themeDark: string;
    nav: Record<string, string>;
  };
  language: {
    title: string;
    intro: string;
    loadError: string;
    saveError: string;
    interfaceLanguage: string;
    accessibility: string;
    reduceMotion: string;
    reduceMotionHint: string;
    tactileOutput: string;
    tactileOutputHint: string;
    hapticCues: string;
    hapticCuesHint: string;
    highContrast: string;
    highContrastHint: string;
    largeText: string;
    largeTextHint: string;
    dyslexiaFont: string;
    dyslexiaFontHint: string;
    calmChrome: string;
    calmChromeHint: string;
    gentleSensoryLoad: string;
    gentleSensoryLoadHint: string;
    saving: string;
    save: string;
    saved: string;
    timeZone: string;
    timeZoneHint: string;
    timeZoneSave: string;
    timeZoneSaved: string;
    timeZoneError: string;
  };
};

const MESSAGES: Record<SupportedLanguage, Messages> = {
  en: {
    app: {
      brand: "Fluctara",
      signOut: "Sign out",
      loading: "Loading...",
      scrollNavLeft: "Scroll navigation left",
      scrollNavRight: "Scroll navigation right",
      themeLight: "Switch to light theme",
      themeDark: "Switch to dark theme",
      nav: {
        group_listen: "Listen",
        group_create: "Create & explore",
        group_practice: "Practice & lab",
        group_account: "Account",
        setup: "Setup",
        calibration: "Calibration passport",
        discover: "Discover",
        session: "Session",
        together: "Listen together",
        experiments: "Experiments",
        neuron_model: "Neuron model",
        ssgf: "Geometry lab",
        sleep: "Sleep journal",
        cymatics: "Cymatics",
        arsis: "ARSIS suggestions",
        studio: "Studio",
        mixer: "Mixer",
        plans: "Plans",
        profiles: "Sound presets",
        biofeedback: "Biofeedback",
        devices: "Devices",
        membership: "Membership",
        library: "Purchase library",
        rewards: "Rewards",
        progress: "Progress",
        findings: "Evidence findings",
        therapy: "Therapy",
        mood: "Mood",
        tracker: "Tracker",
        schedule: "Audio schedule",
        breathe: "Breathe",
        generate: "Generate",
        vagus: "Vagal rhythms",
        protocolAudio: "Protocol audio",
        gamma: "Gamma",
        space: "Space",
        cosmos: "Cosmos",
        language: "Language",
        security: "Security",
        mail: "Mail",
        privacy: "Privacy",
      },
    },
    language: {
      title: "Language & accessibility",
      intro: "Your choices apply immediately and are saved to your profile.",
      loadError: "Could not load languages",
      saveError: "Could not save preferences",
      interfaceLanguage: "Interface language",
      accessibility: "Accessibility",
      reduceMotion: "Reduce motion",
      reduceMotionHint: "Calmer transitions and pacer animation.",
      tactileOutput: "Tactile output",
      tactileOutputHint: "Lets a tactile stem you start play; reduced motion does not affect it. Stored on this device.",
      hapticCues: "Vibration cues",
      hapticCuesHint: "Lets vibration cues you ask for play; reduced motion does not affect them. Stored on this device.",
      highContrast: "High contrast",
      highContrastHint: "Stronger foreground/background separation.",
      largeText: "Larger text",
      largeTextHint: "Increase the base font size.",
      dyslexiaFont: "Dyslexia-friendly font",
      dyslexiaFontHint: "Use a more legible typeface.",
      calmChrome: "Calm Chrome",
      calmChromeHint: "Warm low-contrast palette, predictable transitions, and no surprise popups. Stored on this device.",
      gentleSensoryLoad: "Gentle sensory-load governor",
      gentleSensoryLoadHint: "Caps combined audio, visual, and haptic intensity, reduces harmonic brightness, slows ramps, and disables visual pulses live on this device. To also apply Gentle in server programme compilation, choose Gentle under Onboarding → Accessibility.",
      saving: "Saving...",
      save: "Save preferences",
      saved: "Saved",
      timeZone: "Time zone",
      timeZoneHint: "Your local time for suggestions that depend on the time of day.",
      timeZoneSave: "Apply time zone",
      timeZoneSaved: "Time zone saved",
      timeZoneError: "Could not save the time zone.",
    },
  },
  sk: {
    app: {
      brand: "Fluctara",
      signOut: "Odhlásiť",
      loading: "Načítava sa...",
      scrollNavLeft: "Posunúť navigáciu doľava",
      scrollNavRight: "Posunúť navigáciu doprava",
      themeLight: "Prepnúť na svetlý vzhľad",
      themeDark: "Prepnúť na tmavý vzhľad",
      nav: {
        group_listen: "Počúvanie",
        group_create: "Tvorba a objavovanie",
        group_practice: "Cvičenia a laboratórium",
        group_account: "Účet",
        setup: "Nastavenie",
        calibration: "Kalibračný pas",
        discover: "Prehľad",
        session: "Sedenie",
        together: "Spoločné sedenie",
        experiments: "Experimenty",
        neuron_model: "Model neurónu",
        ssgf: "Geometrické laboratórium",
        sleep: "Spánkový denník",
        cymatics: "Kymatika",
        arsis: "Návrhy ARSIS",
        studio: "Štúdio",
        mixer: "Mixér",
        plans: "Plány",
        profiles: "Zvukové predvoľby",
        biofeedback: "Biofeedback",
        devices: "Zariadenia",
        membership: "Členstvo",
        library: "Knižnica nákupov",
        rewards: "Odmeny",
        progress: "Pokrok",
        findings: "Evidencia nálezov",
        therapy: "Terapia",
        mood: "Nálada",
        tracker: "Denník",
        schedule: "Audio rozvrh",
        breathe: "Dýchanie",
        generate: "Generovať",
        vagus: "Vagové rytmy",
        protocolAudio: "Zvuk protokolov",
        gamma: "Gamma",
        space: "Vesmír",
        cosmos: "Kozmos",
        language: "Jazyk",
        security: "Bezpečnosť",
        mail: "E-mail",
        privacy: "Súkromie",
      },
    },
    language: {
      title: "Jazyk a prístupnosť",
      intro: "Voľby sa použijú okamžite a uložia sa do profilu.",
      loadError: "Jazyky sa nepodarilo načítať",
      saveError: "Nastavenia sa nepodarilo uložiť",
      interfaceLanguage: "Jazyk rozhrania",
      accessibility: "Prístupnosť",
      reduceMotion: "Obmedziť pohyb",
      reduceMotionHint: "Pokojnejšie prechody a animácia dychového rytmu.",
      tactileOutput: "Hmatový výstup",
      tactileOutputHint: "Povolí hmatovú stopu, ktorú spustíte; obmedzenie pohybu ju neovplyvní. Uložené v tomto zariadení.",
      hapticCues: "Vibračné signály",
      hapticCuesHint: "Povolí vibračné signály, o ktoré požiadate; obmedzenie pohybu ich neovplyvní. Uložené v tomto zariadení.",
      highContrast: "Vysoký kontrast",
      highContrastHint: "Výraznejšie oddelenie popredia a pozadia.",
      largeText: "Väčšie písmo",
      largeTextHint: "Zväčší základnú veľkosť písma.",
      dyslexiaFont: "Písmo vhodné pri dyslexii",
      dyslexiaFontHint: "Použije čitateľnejší typ písma.",
      calmChrome: "Pokojné rozhranie (Calm Chrome)",
      calmChromeHint: "Teplá paleta s jemným kontrastom, predvídateľné prechody a žiadne prekvapivé vyskakovacie okná. Uložené v tomto zariadení.",
      gentleSensoryLoad: "Jemný regulátor zmyslovej záťaže",
      gentleSensoryLoadHint: "Obmedzuje súčet zvukovej, vizuálnej a hmatovej intenzity, znižuje harmonický jas, spomaľuje nábehy a vypína vizuálne pulzy v tomto zariadení. Pre uloženie do serverového profilu kompilácie vyberte Jemný režim v Onboarding → Prístupnosť.",
      saving: "Ukladá sa...",
      save: "Uložiť nastavenia",
      saved: "Uložené",
      timeZone: "Časové pásmo",
      timeZoneHint: "Váš miestny čas pre odporúčania, ktoré závisia od dennej doby.",
      timeZoneSave: "Použiť časové pásmo",
      timeZoneSaved: "Časové pásmo uložené",
      timeZoneError: "Časové pásmo sa nepodarilo uložiť.",
    },
  },
};

let currentLanguage: InterfaceLanguage = DEFAULT_LANGUAGE;
const listeners = new Set<() => void>();

/** Identify language tags backed by the current shared-shell dictionaries. */
function isSupportedLanguage(language: string): language is SupportedLanguage {
  return language === "en" || language === "sk";
}

/** Preserve a nonempty supplied language tag, otherwise use the default shell language. */
export function normalizedLanguage(language: string | null | undefined): InterfaceLanguage {
  return language && language.trim().length > 0 ? language : DEFAULT_LANGUAGE;
}

/** Read the current browser preference through its actual storage owner. */
function readStoredLanguage(): InterfaceLanguage {
  return normalizedLanguage(window.localStorage.getItem(LANGUAGE_KEY));
}

/** Notify mounted language subscribers after an explicit preference change. */
function notify(): void {
  listeners.forEach((listener) => listener());
}

/** Synchronise the in-memory preference with the current browser value. */
function getSnapshot(): InterfaceLanguage {
  const stored = readStoredLanguage();
  if (stored !== currentLanguage) currentLanguage = stored;
  return currentLanguage;
}

/** Return the stable English snapshot used during static rendering. */
function getServerSnapshot(): InterfaceLanguage {
  return DEFAULT_LANGUAGE;
}

/** Register one mounted language listener and return its exact cleanup. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Persist the selected interface tag and notify current shell subscribers. */
export function setInterfaceLanguage(language: string): InterfaceLanguage {
  currentLanguage = normalizedLanguage(language);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(LANGUAGE_KEY, currentLanguage);
  }
  notify();
  return currentLanguage;
}

/** Subscribe a mounted component to the shared browser and static language snapshots. */
export function useInterfaceLanguage(): InterfaceLanguage {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Choose a complete shared-shell dictionary with English fallback for unsupported tags. */
export function messagesFor(language: string): Messages {
  return isSupportedLanguage(language) ? MESSAGES[language] : MESSAGES[DEFAULT_LANGUAGE];
}

/** Read shared-shell text for the current subscribed interface language. */
export function useMessages(): Messages {
  return messagesFor(useInterfaceLanguage());
}
