// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Single-neuron workspace interface messages

const EN = {

  /** Single-neuron workspace title. */
  title: "Single-neuron model",
  /** Numerical-laboratory context label. */
  lab: "Numerical laboratory",

  /** Synthetic-model exploration introduction. */
  intro: "Explore a normalised leaky integrate-and-fire neuron. Change the input, replay a seeded simulation and compare synthetic phase alignment.",

  /** Limits on measurement, device and clinical claims. */
  limits: "These are synthetic model statistics in arbitrary units. No brain signal is measured, no device or audio is driven, and the results do not establish a personal or clinical benefit.",

  /** Editable single-run controls heading. */
  controls: "Single-run settings",
  /** Lossless decimal uint64 seed label. */
  seed: "Replay seed",
  /** Explanation of the exact saved/exported seed digits. */
  seedHint: "Whole number from 0 to 18446744073709551615. The exact digits are saved and exported.",

  /** Model integration-clock and diffusion-noise admission explanation. */
  clockHint: "The step must be no longer than the time constant; at most 100,000 steps per run. Noise is synthetic diffusion in model units per √ms.",

  /** Localised single-run input labels. */
  fields: {
    /** Synthetic drive frequency label in Hz. */
    entrainment_freq_hz: "Drive frequency (Hz)",
    /** Simulated duration label in seconds. */
    duration_s: "Duration (s)",
    /** Synthetic peak-drive label in model units per millisecond. */
    amplitude: "Peak drive (model units/ms)",
    /** Membrane time-constant label in milliseconds. */
    tau_mem: "Time constant (ms)",
    /** Synthetic diffusion-noise scale label. */
    noise_std: "Noise scale",
    /** Integration-step label in milliseconds. */
    dt_ms: "Step interval (ms)" },

  /** Frequency-grid controls heading. */
  sweep: "Frequency grid",
  /** First grid frequency label in Hz. */
  min: "Minimum (Hz)",
  /** Last grid frequency label in Hz. */
  max: "Maximum (Hz)",
  /** Grid point-count label. */
  samples: "Samples",

  /** Fixed-model comparison heading. */
  comparisons: "Fixed-model comparisons",
  /** Explanation of fixed comparison controls independent of the editable single run. */
  fixedHint: "The grid uses a noiseless model: 20 ms time constant, 0.5 drive, 0.1 ms steps and seed 0 for 1 second. The five band inputs use the same controls for 2 seconds. Your single-run settings do not change these comparisons.",

  /** Single-run simulation action. */
  simulate: "Run simulation",
  /** Frequency-grid comparison action. */
  runSweep: "Compare frequencies",
  /** Five fixed-input comparison action. */
  runBands: "Compare five inputs",

  /** Explicit settings-persistence action. */
  save: "Save settings",
  /** Authenticated saved-state reload action. */
  reload: "Reload saved settings",
  /** Account-owned settings-deletion action. */
  remove: "Delete saved settings",
  /** Local control-reset action without changing saved settings. */
  defaults: "Use defaults",
  /** Outstanding-request cancellation action. */
  cancel: "Cancel request",
  /** Private versioned JSON download action. */
  export: "Download JSON",

  /** Saved-settings loading status. */
  loading: "Loading saved settings…",
  /** Confirmed account-save status. */
  saved: "Settings saved to your account.",
  /** Confirmed saved-controls reload status. */
  loaded: "Saved settings loaded.",
  /** Confirmed unsaved-account status. */
  absent: "No saved settings for this account.",
  /** Unverified saved-state status. */
  unknown: "Saved settings have not been loaded.",
  /** Confirmed owner-settings deletion status. */
  deleted: "Saved settings deleted.",
  /** Unsaved-control-change explanation. */
  changed: "Settings have unsaved changes.",

  /** Cancellation status preserving uncertainty about a server-side write. */
  cancelled: "Request cancelled. A save or deletion may already have reached the server; reload to confirm the stored state.",

  /** Request-failure explanation preserving displayed settings. */
  failed: "The request could not be completed. Your displayed settings remain here; reconnect or retry.",
  /** Control-range and step-budget admission explanation. */
  invalid: "Check the ranges, ascending frequency grid, whole-number seed and step budget.",
  /** Browser download-failure explanation. */
  exportFailed: "The file could not be downloaded. Try again in this browser.",

  /** Actual synthetic model-result receipt status. */
  ready: "Model result received.",
  /** Local default-restoration status. */
  reset: "Default settings restored locally.",
  /** Empty synthetic-result explanation. */
  empty: "Run a simulation or comparison to inspect and export its result.",

  /** Pending-operation announcements. */
  activity: {
    /** Saved-control reload announcement. */
    load: "Loading settings…",
    /** Owner-settings save announcement. */
    save: "Saving settings…",
    /** Owner-settings deletion announcement. */
    delete: "Deleting settings…",
    /** Synthetic single-run computation announcement. */
    simulate: "Simulating…",
    /** Frequency-grid computation announcement. */
    sweep: "Calculating frequency grid…",
    /** Fixed-input comparison computation announcement. */
    bands: "Comparing five inputs…" },

  /** Frozen single-run result heading. */
  result: "Single-run result",
  /** Actual frequency-grid result heading. */
  gridResult: "Frequency-grid result",
  /** Fixed-input comparison result heading. */
  bandResult: "Five fixed-input results",

  /** Synthetic spike-phase alignment magnitude label. */
  plv: "Phase locking value (PLV)",
  /** Insufficient-spike alignment status. */
  unavailablePlv: "Unavailable: fewer than two spikes",
  /** Under-one-cycle alignment status. */
  unavailablePlvCycles: "Unavailable: less than one full input cycle",
  /** Synthetic threshold-crossing rate label. */
  firing: "Threshold crossings per second",
  /** Synthetic spike-count label. */
  spikes: "Spike count",
  /** Mean synthetic potential label in arbitrary model units. */
  potential: "Mean potential (model units)",
  /** Executed integration-step count label. */
  steps: "Executed steps",
  /** Actual simulated-duration label. */
  duration: "Duration",
  /** Actual integration-step label. */
  interval: "Step",
  /** Synthetic drive-frequency result label. */
  frequency: "Drive frequency",
  /** Heuristic alignment-category label without efficacy meaning. */
  qualityLabel: "Heuristic category",

  /** Localised synthetic alignment categories. */
  quality: {
    /** Weak synthetic alignment category. */
    weak: "Weak",
    /** Moderate synthetic alignment category. */
    moderate: "Moderate",
    /** Strong synthetic alignment category. */
    strong: "Strong" },

  /** First maximal sampled model-grid point label. */
  best: "First maximal point on this model grid",
  /** Synthetic fixed-input alignment-ranking heading. */
  ranking: "Model PLV order",
  /** Illustrative input label without an EEG measurement claim. */
  band: "Illustrative band input",

  /** Accessible synthetic frequency-grid chart description. */
  chart: "Synthetic phase locking across the requested frequency grid",
  /** Actual sampled frequency-grid table label. */
  table: "Actual frequency-grid points",
  /** Server computation-time label. */
  timestamp: "Calculated",
  /** Numerical model-version label. */
  version: "Model version",
  /** Actual lossless seed used by the result. */
  runSeed: "Exact seed used",
  /** Account entry action. */
  signIn: "Sign in to open your workspace",
  /** Real account-confirmation status. */
  waitAuth: "Checking account…",
  /** External integrate-and-fire definition link label. */
  source: "Integrate-and-fire definition",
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
  plv: "Hodnota fázového zosúladenia (PLV)", unavailablePlv: "Nedostupné: menej než dva impulzy", unavailablePlvCycles: "Nedostupné: menej než jeden celý cyklus vstupu", firing: "Prekročenia prahu za sekundu", spikes: "Počet impulzov", potential: "Priemerný potenciál (jednotky modelu)", steps: "Vykonané kroky", duration: "Trvanie", interval: "Krok", frequency: "Frekvencia vstupu", qualityLabel: "Heuristická kategória",
  quality: { weak: "Slabé", moderate: "Stredné", strong: "Silné" },
  best: "Prvý maximálny bod na tejto mriežke modelu", ranking: "Poradie PLV modelu", band: "Ilustračný vstup pásma",
  chart: "Syntetické fázové zosúladenie na požadovanej frekvenčnej mriežke", table: "Skutočné body frekvenčnej mriežky", timestamp: "Vypočítané", version: "Verzia modelu", runSeed: "Presné použité semienko", signIn: "Prihláste sa do pracovného prostredia", waitAuth: "Overuje sa účet…", source: "Definícia integrate-and-fire",
};

/** Use the existing interface language, falling back to English for unsupported languages. */
export function modelMessages(language: string): ModelMessages {
  return language === "sk" ? SK : EN;
}
