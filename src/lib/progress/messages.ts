// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Progress interface language messages
/** Complete translated interface vocabulary; source catalogue text retains its own language. */
export interface ProgressMessages {
  /** Heading of the account progress overview. */
  title: string;
  /** Short description of the three read projections. */
  intro: string;
  /** Activity provenance and health-measurement boundary. */
  limits: string;
  /** Sign-in destination when no authenticated account is observed. */
  signIn: string;
  /** Authentication hydration status. */
  checking: string;
  /** Status while current projections are read. */
  loading: string;
  /** Explicit retry or refresh action; no automatic retries. */
  refresh: string;
  /** Recoverable network or admission error after old results are cleared. */
  failed: string;
  /** Region heading for the independent server-timed reward source. */
  rewards: string;
  /** How rewards differ from reported analytics. */
  rewardBasis: string;
  /** Current server-defined level label. */
  level: string;
  /** Cumulative reward XP label. */
  xp: string;
  /** XP remaining to the next level. */
  next: string;
  /** Maximum-level state when no XP remains. */
  max: string;
  /** Stored reward balance label. */
  coins: string;
  /** Current run of active UTC days. */
  streak: string;
  /** Longest server-recorded run of UTC days. */
  best: string;
  /** Region heading for caller-reported sessions. */
  reports: string;
  /** Explicit newest-record window and creation-order semantics. */
  reportBasis: string;
  /** Number of reports inside the bounded overview. */
  records: string;
  /** Count of every saved report for this account. */
  allRecords: string;
  /** Total reported duration in minutes. */
  minutes: string;
  /** Number of reported completed sessions. */
  completed: string;
  /** Average duration in reported minutes. */
  average: string;
  /** Empty session-report state. */
  empty: string;
  /** Region heading for retained reported goals. */
  goals: string;
  /** Goal read bounds and caller-reported attainment. */
  goalBasis: string;
  /** Empty stored-goal state. */
  noGoals: string;
  /** Reported target attainment label. */
  achieved: string;
  /** Reported target still pending label. */
  pending: string;
  /** Region heading for the source catalogue and known earned entries. */
  achievements: string;
  /** Known earned catalogue-entry state. */
  earned: string;
  /** A criterion the server evaluates but this account has not earned. */
  available: string;
  /** A criterion the server does not implement. */
  unavailable: string;
  /** No known earned catalogue entries. */
  noEarned: string;
  /** Source-language notice for catalogue names and descriptions. */
  catalogue: string;
  /** Destination label for existing Rewards controls. */
  rewardsLink: string;
  /** Destination label for existing Analytics controls. */
  analyticsLink: string;
}
const en: ProgressMessages = {
  title: "Your progress", intro: "Review your practice records, level and achievements.",
  limits: "Practice records and rewards describe your activity. They do not measure health benefits.",
  signIn: "Sign in to view your progress", checking: "Checking account…", loading: "Reading your progress…",
  refresh: "Refresh progress", failed: "Progress could not be loaded. Please try again.",
  rewards: "Server-timed rewards", rewardBasis: "XP, coins and streaks come from the server's recorded session timing. Reported analytics do not award rewards.",
  level: "Level", xp: "XP", next: "XP to next level", max: "Maximum level", coins: "Coins", streak: "Current UTC streak (days)", best: "Best UTC streak (days)",
  reports: "Reported sessions", reportBasis: "Totals cover up to the newest 100 saved analytics records, ordered by when they were stored, without a calendar filter.",
  records: "Records in this overview", allRecords: "Total saved records", minutes: "Reported minutes", completed: "Reported completed sessions", average: "Average reported minutes", empty: "No session reports yet.",
  goals: "Reported goals", goalBasis: "Up to 100 newest saved goals. Progress is caller-reported and is not automatically measured from listening.",
  noGoals: "No saved goals yet.", achieved: "Reported target reached", pending: "Reported target not reached",
  achievements: "Achievements", earned: "Earned", available: "Server criterion available", unavailable: "Criterion not implemented", noEarned: "No earned catalogue achievements yet.",
  catalogue: "Catalogue names and descriptions are supplied by the server.", rewardsLink: "Open Rewards", analyticsLink: "Open Analytics",
};
const sk: ProgressMessages = {
  title: "Tvoj pokrok", intro: "Prezri si záznamy praxe, úroveň a úspechy.",
  limits: "Záznamy a odmeny opisujú tvoju aktivitu. Nemerajú zdravotné prínosy.",
  signIn: "Prihlás sa a zobraz svoj pokrok", checking: "Overujem účet…", loading: "Načítavam tvoj pokrok…",
  refresh: "Obnoviť pokrok", failed: "Pokrok sa nepodarilo načítať. Skús to znova.",
  rewards: "Odmeny podľa času na serveri", rewardBasis: "XP, mince a série dní vychádzajú z času relácií zaznamenaného serverom. Hlásené analytické záznamy nepridávajú odmeny.",
  level: "Úroveň", xp: "XP", next: "XP do ďalšej úrovne", max: "Najvyššia úroveň", coins: "Mince", streak: "Aktuálna séria dní UTC", best: "Najdlhšia séria dní UTC",
  reports: "Hlásené relácie", reportBasis: "Súčty zahŕňajú najviac 100 najnovších uložených analytických záznamov podľa času uloženia, bez kalendárneho filtra.",
  records: "Záznamy v tomto prehľade", allRecords: "Všetky uložené záznamy", minutes: "Hlásené minúty", completed: "Hlásené dokončené relácie", average: "Priemer hlásených minút", empty: "Zatiaľ nemáš hlásené relácie.",
  goals: "Hlásené ciele", goalBasis: "Najviac 100 najnovších uložených cieľov. Pokrok zadáva používateľ a nemeria sa automaticky z počúvania.",
  noGoals: "Zatiaľ nemáš uložené ciele.", achieved: "Hlásený cieľ dosiahnutý", pending: "Hlásený cieľ nedosiahnutý",
  achievements: "Úspechy", earned: "Získané", available: "Kritérium na serveri dostupné", unavailable: "Kritérium zatiaľ neexistuje", noEarned: "Zatiaľ nemáš získané katalógové úspechy.",
  catalogue: "Názvy a opisy katalógu dodáva server.", rewardsLink: "Otvoriť odmeny", analyticsLink: "Otvoriť analytiku",
};
/** Return Slovak for sk; otherwise use the application's English fallback. */
export function progressMessages(language: string): ProgressMessages { return language === "sk" ? sk : en; }
