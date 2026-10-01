// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Single-neuron workspace interface messages

const EN = {
  title: "Single-neuron model", lab: "Numerical laboratory",
  intro: "Explore a normalised leaky integrate-and-fire neuron. Change the input, replay a seeded simulation and compare synthetic phase alignment.",
  limits: "These are synthetic model statistics in arbitrary units. No brain signal is measured, no device or audio is driven, and the results do not establish a personal or clinical benefit.",
  controls: "Single-run settings", seed: "Replay seed", seedHint: "Whole number from 0 to 18446744073709551615. The exact digits are saved and exported.",
  clockHint: "The step must be no longer than the time constant; at most 100,000 steps per run. Noise is synthetic diffusion in model units per √ms.",
  fields: { entrainment_freq_hz: "Drive frequency (Hz)", duration_s: "Duration (s)", amplitude: "Peak drive (model units/ms)", tau_mem: "Time constant (ms)", noise_std: "Noise scale", dt_ms: "Step interval (ms)" },
  sweep: "Frequency grid", min: "Minimum (Hz)", max: "Maximum (Hz)", samples: "Samples",
  comparisons: "Fixed-model comparisons", fixedHint: "The grid uses a noiseless model: 20 ms time constant, 0.5 drive, 0.1 ms steps and seed 0 for 1 second. The five band inputs use the same controls for 2 seconds. Your single-run settings do not change these comparisons.",
  simulate: "Run simulation", runSweep: "Compare frequencies", runBands: "Compare five inputs",
  save: "Save settings", reload: "Reload saved settings", remove: "Delete saved settings", defaults: "Use defaults", cancel: "Cancel request", export: "Download JSON",
  loading: "Loading saved settings…", saved: "Settings saved to your account.", loaded: "Saved settings loaded.", absent: "No saved settings for this account.", unknown: "Saved settings have not been loaded.", deleted: "Saved settings deleted.", changed: "Settings have unsaved changes.",
  cancelled: "Request cancelled. A save or deletion may already have reached the server; reload to confirm the stored state.",
  failed: "The request could not be completed. Your displayed settings remain here; reconnect or retry.", invalid: "Check the ranges, ascending frequency grid, whole-number seed and step budget.", exportFailed: "The file could not be downloaded. Try again in this browser.",
  ready: "Model result received.", reset: "Default settings restored locally.", empty: "Run a simulation or comparison to inspect and export its result.",
  activity: { load: "Loading settings…", save: "Saving settings…", delete: "Deleting settings…", simulate: "Simulating…", sweep: "Calculating frequency grid…", bands: "Comparing five inputs…" },
  result: "Single-run result", gridResult: "Frequency-grid result", bandResult: "Five fixed-input results",
  plv: "Phase locking value (PLV)", unavailablePlv: "Unavailable: fewer than two spikes", firing: "Threshold crossings per second", spikes: "Spike count", potential: "Mean potential (model units)", steps: "Executed steps", duration: "Duration", interval: "Step", frequency: "Drive frequency", qualityLabel: "Heuristic category",
  quality: { weak: "Weak", moderate: "Moderate", strong: "Strong" },
  best: "First maximal point on this model grid", ranking: "Model PLV order", band: "Illustrative band input",
  chart: "Synthetic phase locking across the requested frequency grid", table: "Actual frequency-grid points", timestamp: "Calculated", version: "Model version", runSeed: "Exact seed used", signIn: "Sign in to open your workspace", waitAuth: "Checking account…", source: "Integrate-and-fire definition",
};

/** Complete localised vocabulary shared by the page, form and real result views. */
export type ModelMessages = typeof EN;

const SK: ModelMessages = {
  title: "Model jedného neurónu", lab: "Numerické laboratórium",
  intro: "Preskúmajte normalizovaný model neurónu typu leaky integrate-and-fire. Zmeňte vstup, zopakujte simuláciu s rovnakým semienkom a porovnajte syntetické fázové zosúladenie.",
  limits: "Ide o syntetické štatistiky modelu v ľubovoľných jednotkách. Nemeria sa mozgový signál, nespúšťa sa zariadenie ani zvuk a výsledky nepreukazujú osobný alebo klinický prínos.",
  controls: "Nastavenia jednej simulácie", seed: "Semienko pre opakovanie", seedHint: "Celé číslo od 0 do 18446744073709551615. Uloží a exportuje sa presný zápis.",
  clockHint: "Krok nesmie byť dlhší než časová konštanta; najviac 100 000 krokov na simuláciu. Šum predstavuje syntetickú difúziu v jednotkách modelu na √ms.",
  fields: { entrainment_freq_hz: "Frekvencia vstupu (Hz)", duration_s: "Trvanie (s)", amplitude: "Maximum vstupu (jednotky modelu/ms)", tau_mem: "Časová konštanta (ms)", noise_std: "Miera šumu", dt_ms: "Časový krok (ms)" },
  sweep: "Frekvenčná mriežka", min: "Minimum (Hz)", max: "Maximum (Hz)", samples: "Počet vzoriek",
  comparisons: "Porovnania pevného modelu", fixedHint: "Mriežka používa model bez šumu: konštantu 20 ms, vstup 0,5, krok 0,1 ms a semienko 0 počas 1 sekundy. Päť vstupov pásiem používa tie isté parametre počas 2 sekúnd. Nastavenia jednej simulácie tieto porovnania nemenia.",
  simulate: "Spustiť simuláciu", runSweep: "Porovnať frekvencie", runBands: "Porovnať päť vstupov",
  save: "Uložiť nastavenia", reload: "Načítať uložené nastavenia", remove: "Vymazať uložené nastavenia", defaults: "Použiť predvolené", cancel: "Zrušiť požiadavku", export: "Stiahnuť JSON",
  loading: "Načítavajú sa uložené nastavenia…", saved: "Nastavenia sa uložili do vášho účtu.", loaded: "Uložené nastavenia sa načítali.", absent: "Tento účet nemá uložené nastavenia.", unknown: "Uložené nastavenia zatiaľ neboli načítané.", deleted: "Uložené nastavenia sa vymazali.", changed: "Nastavenia obsahujú neuložené zmeny.",
  cancelled: "Požiadavka bola zrušená. Uloženie alebo vymazanie už mohlo doraziť na server; načítajte nastavenia na overenie uloženého stavu.",
  failed: "Požiadavku sa nepodarilo dokončiť. Zobrazené nastavenia zostávajú tu; obnovte pripojenie alebo skúste znova.", invalid: "Skontrolujte rozsahy, vzostupnú frekvenčnú mriežku, celočíselné semienko a počet krokov.", exportFailed: "Súbor sa nepodarilo stiahnuť. Skúste znova v tomto prehliadači.",
  ready: "Výsledok modelu sa načítal.", reset: "Predvolené nastavenia sa obnovili lokálne.", empty: "Spustite simuláciu alebo porovnanie, potom si môžete výsledok prezrieť a exportovať.",
  activity: { load: "Načítavajú sa nastavenia…", save: "Ukladajú sa nastavenia…", delete: "Vymazávajú sa nastavenia…", simulate: "Prebieha simulácia…", sweep: "Vypočítava sa frekvenčná mriežka…", bands: "Porovnáva sa päť vstupov…" },
  result: "Výsledok jednej simulácie", gridResult: "Výsledok frekvenčnej mriežky", bandResult: "Výsledky piatich pevných vstupov",
  plv: "Hodnota fázového zosúladenia (PLV)", unavailablePlv: "Nedostupné: menej než dva impulzy", firing: "Prekročenia prahu za sekundu", spikes: "Počet impulzov", potential: "Priemerný potenciál (jednotky modelu)", steps: "Vykonané kroky", duration: "Trvanie", interval: "Krok", frequency: "Frekvencia vstupu", qualityLabel: "Heuristická kategória",
  quality: { weak: "Slabé", moderate: "Stredné", strong: "Silné" },
  best: "Prvý maximálny bod na tejto mriežke modelu", ranking: "Poradie PLV modelu", band: "Ilustračný vstup pásma",
  chart: "Syntetické fázové zosúladenie na požadovanej frekvenčnej mriežke", table: "Skutočné body frekvenčnej mriežky", timestamp: "Vypočítané", version: "Verzia modelu", runSeed: "Presné použité semienko", signIn: "Prihláste sa do pracovného prostredia", waitAuth: "Overuje sa účet…", source: "Definícia integrate-and-fire",
};

/** Use the existing interface language, falling back to English for unsupported languages. */
export function modelMessages(language: string): ModelMessages {
  return language === "sk" ? SK : EN;
}
