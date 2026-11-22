// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Editorial listening interface languages
const EN = {
  title: "ARSIS listening suggestions", intro: "Choose your own aim, compare declared sound controls and keep your preferences and personal feedback together.",
  limits: "Suggestions use editorial rules. Their rank does not predict benefit. Supplied context is not a verified device measurement, and reported completion does not establish a physiological outcome.",
  signIn: "Sign in", loading: "Loading your workspace…", failed: "This operation could not be confirmed. Your previously displayed data stays available.",
  invalid: "Check the entered settings and their ranges.", refresh: "Read current saved data", refreshed: "Current saved data loaded.", busy: "Please wait…", cancel: "Stop waiting",
  uncertain: "The last write may already be saved. Read the current counts before deciding to add another entry; another submission could create a duplicate.",
  acknowledge: "I have reviewed the current data and understand that the earlier entry may already exist.", refreshFailed: "The entry was confirmed, but current statistics could not be loaded. Read saved data again.",
  needsChoice: "The context values you supplied are body readings, so they need the biometric choice. Turn it on under Privacy and data, or leave the values blank.", privacyLink: "Open Privacy and data",
  preferences: "Your preferences", preferred: "Preferred aims, in priority order", save: "Save preferences", saved: "Preferences saved.", up: "Move earlier", schedule: "Preferred aims by UTC time of day", automatic: "Use the editorial default",
  scalars: "Other stored numerical settings", scalarNote: "These values are retained with your profile. They do not change the playback level or qualify a physiological measurement.", key: "Setting name", value: "Value", add: "Add setting", remove: "Remove",
  choose: "Request suggestions", goal: "Aim", count: "Number of suggestions", context: "Optional context supplied by you", contextNote: "Leave unknown values blank. Zero is retained as zero. These inputs have no verified device provenance. Any value you supply is a body reading and needs the biometric choice.",
  suggestions: "Suggestions", none: "Request suggestions to compare their declared controls.", rank: "Editorial rank", reasons: "Selection reasons supplied by the server", select: "Choose this sound", catalogue: "All declared sound options", declared: "Declared controls",
  playback: "Play the selected tone", toneNote: "This is a raw tone interpretation of the selected frequency, on a 200 Hz carrier. It is not the internal preset or an ambient programme. Binaural playback uses separate stereo channels. Begin at a low volume.",
  method: "Tone type", binaural: "Binaural", isochronic: "Isochronic", minutes: "Duration (minutes)", play: "Play", pause: "Pause", resume: "Resume", stop: "Stop", seek: "Playback position", volume: "Volume", balance: "Balance", complete: "Playback completed", stopped: "Playback stopped", paused: "Playback paused", playing: "Playing", ready: "Ready to play", playbackFailed: "Playback could not be confirmed. Check listening access and try again.",
  report: "Your session report", reportNote: "Save a report only when you choose. The duration, frequency and completion are your declarations; they do not certify playback or a health effect.", reportedComplete: "I report that my session was completed", record: "Save my session report", recorded: "Your session report was saved.", rating: "Your subjective rating", ratingNote: "Choose a value yourself. A rating is personal feedback, not an effectiveness measurement.", chooseRating: "Choose a rating", rate: "Save my rating", rated: "Your subjective rating was saved.",
  statistics: "Your recorded history", sessions: "Reported sessions", completion: "Reported completion rate", last: "Last report", observations: "Observations", unknown: "Unknown / not supplied", mean: "Mean", samples: "Samples", user_rating: "Subjective user ratings", session_evs: "Supplied session EVS scores", legacy_unknown: "Legacy scores with unknown origin", legacyOutcomes: "Unverified legacy outcomes", sourceNote: "The three series remain separate. Session EVS is supplied session data, without independent device qualification. Legacy data has unknown origin.", goals: "Reported aims", protocols: "Reported protocols",
  relaxation: "Relaxation", focus: "Focus", sleep: "Sleep preparation", meditation: "Meditation", creativity: "Creativity", energy: "Alertness", stress_relief: "Stress relief", cognitive_enhancement: "Cognitive enhancement (legacy name)", gamma_stimulation: "Declared gamma stimulation",
  hrv_rmssd: "Supplied RMSSD", hrv_sdnn: "Supplied SDNN", heart_rate: "Supplied heart rate", stress_level: "Supplied stress context", recovery_score: "Supplied recovery context", sleep_quality: "Supplied sleep context", body_battery: "Supplied battery context",
  early_morning_goal: "Early morning · 05–08 UTC", morning_goal: "Morning · 08–12 UTC", afternoon_goal: "Afternoon · 12–17 UTC", evening_goal: "Evening · 17–21 UTC", night_goal: "Night · 21–24 UTC", late_night_goal: "Late night · 00–05 UTC",
};

/** Every visible workspace label is available in both current interface languages. */
export type Messages = { [Key in keyof typeof EN]: string };

const SK: Messages = {
  title: "Návrhy počúvania ARSIS", intro: "Zvoľ si vlastný zámer, porovnaj deklarované parametre zvuku a uchovaj svoje preferencie aj osobnú spätnú väzbu.",
  limits: "Návrhy používajú redakčné pravidlá. Ich poradie nepredpovedá účinok. Zadaný kontext nie je overené meranie zariadenia a nahlásené dokončenie nepotvrdzuje fyziologický výsledok.",
  signIn: "Prihlásiť sa", loading: "Načítavam tvoje údaje…", failed: "Operáciu sa nepodarilo potvrdiť. Predtým zobrazené údaje zostávajú dostupné.",
  invalid: "Skontroluj zadané nastavenia a ich rozsahy.", refresh: "Načítať aktuálne uložené údaje", refreshed: "Aktuálne uložené údaje sú načítané.", busy: "Prosím, počkaj…", cancel: "Prestať čakať",
  uncertain: "Posledný zápis už môže byť uložený. Pred pridaním ďalšieho záznamu načítaj aktuálne počty; opakované odoslanie môže vytvoriť duplikát.",
  acknowledge: "Skontroloval som aktuálne údaje a rozumiem, že predchádzajúci záznam už môže existovať.", refreshFailed: "Zápis bol potvrdený, ale aktuálne štatistiky sa nepodarilo načítať. Znova načítaj uložené údaje.",
  needsChoice: "Zadané hodnoty kontextu sú telesné údaje, preto vyžadujú biometrický súhlas. Zapni ho v časti Súkromie a údaje alebo nechaj hodnoty prázdne.", privacyLink: "Otvoriť Súkromie a údaje",
  preferences: "Tvoje preferencie", preferred: "Preferované zámery v poradí priority", save: "Uložiť preferencie", saved: "Preferencie sú uložené.", up: "Posunúť dopredu", schedule: "Preferované zámery podľa časti dňa v UTC", automatic: "Použiť redakčný predvolený zámer",
  scalars: "Ďalšie uložené číselné nastavenia", scalarNote: "Tieto hodnoty sa uchovávajú pri tvojom profile. Nemenia hlasitosť prehrávania a nepotvrdzujú fyziologické meranie.", key: "Názov nastavenia", value: "Hodnota", add: "Pridať nastavenie", remove: "Odstrániť",
  choose: "Vyžiadať návrhy", goal: "Zámer", count: "Počet návrhov", context: "Voliteľný kontext zadaný tebou", contextNote: "Neznáme hodnoty nechaj prázdne. Nula zostane nulou. Tieto vstupy nemajú overený pôvod zo zariadenia. Každá zadaná hodnota je telesný údaj a vyžaduje biometrický súhlas.",
  suggestions: "Návrhy", none: "Vyžiadaj návrhy a porovnaj ich deklarované parametre.", rank: "Redakčné poradie", reasons: "Dôvody výberu dodané serverom", select: "Vybrať tento zvuk", catalogue: "Všetky deklarované možnosti zvuku", declared: "Deklarované parametre",
  playback: "Prehrať vybraný tón", toneNote: "Ide o surový tón s vybranou frekvenciou a nosnou 200 Hz. Nie je to interný preset ani ambientný program. Binaurálne prehrávanie používa oddelené stereo kanály. Začni s nízkou hlasitosťou.",
  method: "Typ tónu", binaural: "Binaurálny", isochronic: "Izochrónny", minutes: "Dĺžka (minúty)", play: "Prehrať", pause: "Pozastaviť", resume: "Pokračovať", stop: "Zastaviť", seek: "Pozícia prehrávania", volume: "Hlasitosť", balance: "Vyváženie", complete: "Prehrávanie dokončené", stopped: "Prehrávanie zastavené", paused: "Prehrávanie pozastavené", playing: "Prehráva sa", ready: "Pripravené na prehrávanie", playbackFailed: "Prehrávanie sa nepodarilo potvrdiť. Skontroluj prístup k počúvaniu a skús znova.",
  report: "Tvoj záznam počúvania", reportNote: "Záznam ulož iba podľa vlastného rozhodnutia. Dĺžka, frekvencia aj dokončenie sú tvoje vyjadrenia; nepotvrdzujú prehrávanie ani zdravotný účinok.", reportedComplete: "Uvádzam, že moje počúvanie bolo dokončené", record: "Uložiť môj záznam", recorded: "Tvoj záznam bol uložený.", rating: "Tvoje subjektívne hodnotenie", ratingNote: "Hodnotu si zvoľ sám. Hodnotenie je osobná spätná väzba, nie meranie účinnosti.", chooseRating: "Vybrať hodnotenie", rate: "Uložiť moje hodnotenie", rated: "Tvoje subjektívne hodnotenie je uložené.",
  statistics: "Tvoje uložené záznamy", sessions: "Nahlásené počúvania", completion: "Nahlásený podiel dokončení", last: "Posledný záznam", observations: "Pozorovania", unknown: "Neznáme / nezadané", mean: "Priemer", samples: "Počet hodnôt", user_rating: "Subjektívne hodnotenia používateľa", session_evs: "Dodané skóre EVS relácií", legacy_unknown: "Staršie skóre s neznámym pôvodom", legacyOutcomes: "Neoverené staršie výsledky", sourceNote: "Tieto tri rady zostávajú oddelené. EVS sú dodané údaje relácie bez nezávislého overenia zariadenia. Staršie údaje majú neznámy pôvod.", goals: "Nahlásené zámery", protocols: "Nahlásené protokoly",
  relaxation: "Uvoľnenie", focus: "Sústredenie", sleep: "Príprava na spánok", meditation: "Meditácia", creativity: "Tvorivosť", energy: "Bdelosť", stress_relief: "Uvoľnenie stresu", cognitive_enhancement: "Kognitívne zlepšenie (starší názov)", gamma_stimulation: "Deklarovaná gama stimulácia",
  hrv_rmssd: "Zadané RMSSD", hrv_sdnn: "Zadané SDNN", heart_rate: "Zadaný srdcový tep", stress_level: "Zadaný kontext stresu", recovery_score: "Zadaný kontext regenerácie", sleep_quality: "Zadaný kontext spánku", body_battery: "Zadaný kontext energie",
  early_morning_goal: "Skoré ráno · 05–08 UTC", morning_goal: "Ráno · 08–12 UTC", afternoon_goal: "Popoludnie · 12–17 UTC", evening_goal: "Večer · 17–21 UTC", night_goal: "Noc · 21–24 UTC", late_night_goal: "Neskorá noc · 00–05 UTC",
};

/** Resolve current interface language with an English fallback. */
export function arsisMessages(language: string): Messages { return language === "sk" ? SK : EN; }

/** Translate known catalogue/context keys; preserve a future supplied key as readable text. */
export function label(m: Messages, key: string): string { return Object.hasOwn(m, key) ? m[key as keyof Messages] : key.replaceAll("_", " "); }
