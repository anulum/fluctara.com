// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reported journal

const EN = {
  title: "Sleep and dream journal", intro: "Keep your own reported stages, dream notes and preferred times together.",
  limits: "These are your declarations. No sleep detector, validated quality score or cue output is attached. Tone choices and clock segments are unvalidated editorial suggestions.",
  signIn: "Sign in", checking: "Checking your account…", loading: "Reading saved journal…", busy: "Please wait…",
  refresh: "Read saved data", cancel: "Stop waiting", cancelled: "Stopped waiting. A sent write may already have been saved.",
  failed: "This operation could not be confirmed. Previously displayed data may be stale; read saved data again.",
  refreshFailed: "Your write was confirmed, but the saved lists could not be refreshed.",
  uncertain: "The last write may already be saved. Read the current records before submitting again.",
  acknowledge: "I checked the saved records and understand that the previous write may already exist.",
  saved: "Your write was confirmed.", refreshed: "Current saved data loaded.", invalid: "Check the values and their allowed ranges.",
  sleep: "Reported sleep records", emptySleep: "No reported sleep records in the loaded list.", target: "Target stage label",
  startSleep: "Create sleep record", chooseSleep: "Select a sleep record", select: "Select", stage: "Reported stage",
  minutes: "Reported minutes (0–1440)", append: "Add stage report", finishSleep: "Finish sleep record",
  started: "Recording started", ended: "Recording ended", open: "Open record", history: "All recorded stage reports",
  deep: "Reported N3 minutes", remMinutes: "Reported REM minutes", score: "Validated sleep score", unavailable: "Unavailable",
  user_report: "Reported by you", legacy_unknown: "Legacy data with unknown origin", source: "Record source",
  catalogue: "Declared tone catalogue (Hz)", catalogueNote: "These values are editorial tone ranges, not measured EEG or treatment targets.",
  dreams: "Dream journal", emptyDreams: "No dream records in the loaded list.", intent: "Journal intent (legacy names)",
  startDream: "Create dream record", chooseDream: "Select a dream record", cue: "Record cue intent", cueNote: "This records a request only. No audio, light or haptic cue is emitted.",
  requested: "Recorded intentions", emitted: "Emitted cues", narrative: "Your dream narrative", narrativeLimit: "At most 8000 Unicode characters. Finishing freezes this narrative.",
  finishDream: "Save and finish dream record", frequency: "Declared tone (Hz)", noOutput: "No output emitted", rem: "Detected REM",
  lucid_induction: "Lucid dream reflection (legacy intent)", dream_recall: "Dream recall notes",
  nightmare_relief: "Nightmare reflection (legacy intent)", creative_incubation: "Creative dream notes",
  awake: "Awake (reported)", n1: "N1 (reported)", n2: "N2 (reported)", n3: "N3 (reported)", remStage: "REM (reported)",
  clock: "Your civil-clock preferences", unsaved: "No clock preferences are saved. The form defaults below are not your saved profile.",
  chronotype: "Your self-description", wake: "Preferred wake time (HH:MM)", bedtime: "Preferred sleep time (HH:MM)", saveClock: "Save clock preferences",
  clockNote: "Choose two different civil times. These are self-descriptions, not a questionnaire result or hormone measurement.",
  early: "Early", morning: "Morning", intermediate: "Intermediate", late: "Late", evening: "Evening",
  hour: "Civil-clock hour (0–23)", recommend: "Inspect clock rule", clockResult: "Clock rule result", phase: "Editorial segment",
  elapsed: "Minutes since declared wake time", span: "Declared awake interval (minutes)", rule: "Rule",
  editorial_catalogue: "Editorial tone catalogue", editorial_default: "Unsaved editorial defaults",
  hormones: "Measured hormone/light values", export: "Download loaded journal JSON", exportNote: "The download contains only the loaded newest 100 sleep and 100 dream records, saved preferences and declared catalogue. It is private data.",
  exportFailed: "The private download could not be created. Try again.", limit: "Lists show at most the newest 100 records of each kind.",
  privacy: "Privacy & data", privacyNote: "Use account data rights for an account-wide export or erasure.",
};
/** Complete current journal labels in the two supported shell languages. */
export type Messages = { [K in keyof typeof EN]: string };
const SK: Messages = {
  title: "Spánkový a snový denník", intro: "Uchovaj vlastné nahlásené fázy, snové poznámky a preferované časy.",
  limits: "Ide o tvoje vyjadrenia. Nie je pripojená detekcia spánku, overené skóre kvality ani výstup podnetov. Tóny a časové úseky sú neoverené redakčné návrhy.",
  signIn: "Prihlásiť sa", checking: "Overujem tvoj účet…", loading: "Načítavam uložený denník…", busy: "Prosím, počkaj…",
  refresh: "Načítať uložené údaje", cancel: "Prestať čakať", cancelled: "Čakanie skončilo. Odoslaný zápis už môže byť uložený.",
  failed: "Operáciu sa nepodarilo potvrdiť. Zobrazené údaje môžu byť neaktuálne; načítaj uložené údaje znova.",
  refreshFailed: "Zápis bol potvrdený, ale zoznamy sa nepodarilo obnoviť.",
  uncertain: "Posledný zápis už môže byť uložený. Pred opakovaním načítaj aktuálne záznamy.",
  acknowledge: "Skontroloval som uložené záznamy a rozumiem, že predchádzajúci zápis už môže existovať.",
  saved: "Tvoj zápis bol potvrdený.", refreshed: "Aktuálne uložené údaje sú načítané.", invalid: "Skontroluj hodnoty a ich povolené rozsahy.",
  sleep: "Nahlásené spánkové záznamy", emptySleep: "V načítanom zozname nie sú spánkové záznamy.", target: "Cieľové označenie fázy",
  startSleep: "Vytvoriť spánkový záznam", chooseSleep: "Vybrať spánkový záznam", select: "Vybrať", stage: "Nahlásená fáza",
  minutes: "Nahlásené minúty (0–1440)", append: "Pridať nahlásenú fázu", finishSleep: "Dokončiť spánkový záznam",
  started: "Začiatok záznamu", ended: "Dokončenie záznamu", open: "Otvorený záznam", history: "Všetky nahlásené fázy",
  deep: "Nahlásené minúty N3", remMinutes: "Nahlásené minúty REM", score: "Overené skóre spánku", unavailable: "Nedostupné",
  user_report: "Nahlásené tebou", legacy_unknown: "Staršie údaje s neznámym pôvodom", source: "Pôvod záznamu",
  catalogue: "Deklarovaný katalóg tónov (Hz)", catalogueNote: "Ide o redakčné rozsahy tónov, nie merané EEG alebo liečebné ciele.",
  dreams: "Snový denník", emptyDreams: "V načítanom zozname nie sú snové záznamy.", intent: "Zámer denníka (staršie názvy)",
  startDream: "Vytvoriť snový záznam", chooseDream: "Vybrať snový záznam", cue: "Zaznamenať zámer podnetu", cueNote: "Zaznamená sa iba požiadavka. Nevydáva sa zvukový, svetelný ani haptický podnet.",
  requested: "Zaznamenané zámery", emitted: "Vydané podnety", narrative: "Tvoj opis sna", narrativeLimit: "Najviac 8000 znakov Unicode. Dokončenie opis uzamkne.",
  finishDream: "Uložiť a dokončiť snový záznam", frequency: "Deklarovaný tón (Hz)", noOutput: "Žiadny výstup nebol vydaný", rem: "Detegovaný REM",
  lucid_induction: "Reflexia vedomého sna (starší zámer)", dream_recall: "Poznámky k vybaveniu sna",
  nightmare_relief: "Reflexia nočnej mory (starší zámer)", creative_incubation: "Tvorivé snové poznámky",
  awake: "Bdenie (nahlásené)", n1: "N1 (nahlásené)", n2: "N2 (nahlásené)", n3: "N3 (nahlásené)", remStage: "REM (nahlásené)",
  clock: "Tvoje preferované časy", unsaved: "Časové preferencie nie sú uložené. Predvolené hodnoty formulára nie sú tvoj uložený profil.",
  chronotype: "Tvoj vlastný opis", wake: "Preferovaný čas vstávania (HH:MM)", bedtime: "Preferovaný čas spánku (HH:MM)", saveClock: "Uložiť časové preferencie",
  clockNote: "Zvoľ dva rôzne občianske časy. Ide o vlastný opis, nie výsledok dotazníka alebo meranie hormónov.",
  early: "Skorý", morning: "Ranný", intermediate: "Stredný", late: "Neskorý", evening: "Večerný",
  hour: "Hodina občianskeho času (0–23)", recommend: "Zobraziť časové pravidlo", clockResult: "Výsledok časového pravidla", phase: "Redakčný úsek",
  elapsed: "Minúty od zadaného vstávania", span: "Zadaný interval bdenia (minúty)", rule: "Pravidlo",
  editorial_catalogue: "Redakčný katalóg tónov", editorial_default: "Neuložené redakčné predvolené časy",
  hormones: "Merané hormóny a svetlo", export: "Stiahnuť načítaný denník JSON", exportNote: "Súbor obsahuje iba načítaných najnovších 100 spánkových a 100 snových záznamov, uložené preferencie a katalóg. Sú to súkromné údaje.",
  exportFailed: "Súkromný súbor sa nepodarilo vytvoriť. Skús znova.", limit: "Zoznamy ukazujú najviac 100 najnovších záznamov každého druhu.",
  privacy: "Súkromie a údaje", privacyNote: "Export celého účtu alebo vymazanie vybavíš cez práva k údajom účtu.",
};
/** Select Slovak only for the supported key, otherwise the initial English language. */
export function sleepMessages(language: string): Messages { return language === "sk" ? SK : EN; }
/** Translate a stage label without confusing REM records with detected REM. */
export function stageLabel(stage: string, m: Messages): string { return stage === "rem" ? m.remStage : m[stage as "awake" | "n1" | "n2" | "n3"]; }
