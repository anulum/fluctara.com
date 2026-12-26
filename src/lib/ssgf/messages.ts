// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Geometry workbench interface language

const en = {
  /** Badge identifying experimental numerical tools. */
  lab: "Experimental lab",
  /** Page title shown before account admission. */
  title: "SSGF geometry workbench",
  /** Account-entry link used when the visitor is signed out. */
  signIn: "Sign in to open the workbench",
  /** Status while the actual account snapshot is being verified. */
  waitAuth: "Checking your account…",
  /** Description of seeded native geometry and its observables. */
  intro: "Explore a seeded sixteen-layer geometry simulation. Compare native coherence, spectral and cost observations, and inspect its audio intent.",
  /** Displayed measurement, sound-output and persistence boundaries. */
  limits: "Numerical simulation: these results are not physiological measurements or clinical outcomes. Audio intent does not produce sound. Geometry is transient; only settings are saved.",
  /** Heading for complete native initialisation controls. */
  controls: "Geometry controls",
  /** Fixed canonical layer count displayed alongside the inputs. */
  layers: "Layers: 16",
  /** Learning-scale input label and admitted range. */
  learning: "Learning scale (0–1)",
  /** Native micro-iteration input label and admitted range. */
  micro: "Micro iterations (1–100)",
  /** Diffusion-scale input label and admitted range. */
  noise: "Noise scale (0–1)",
  /** Label for exact unsigned64-bit decimal seed input. */
  seed: "Unsigned 64-bit seed",
  /** Canonical digit format and native maximum shown as input guidance. */
  seedHint: "Whole decimal digits, 0 through 18446744073709551615. No leading zeros.",
  /** Checkbox enabling the native phase-geometry bridge. */
  pgbo: "Enable phase-geometry bridge",
  /** Outer-cycle batch input label and admitted range. */
  outer: "Outer cycles per action (1–100)",
  /** Account-owned geometry section and export-scope option. */
  rest: "Account geometry",
  /** Explains REST ownership, lazy default construction and unknown prior controls. */
  restHint: "REST operations use your account's transient geometry. Reading state or intent starts default geometry when none exists. Prior settings remain unknown until you initialise here.",
  /** Connection-owned geometry section and export-scope option. */
  stream: "Connection geometry",
  /** Explains independent socket ownership and explicit initialisation. */
  streamHint: "This connection owns a separate geometry. Disconnecting discards it. Connect and initialise explicitly; it never shares the account geometry.",
  /** Action replacing geometry with the admitted input controls. */
  initialise: "Initialise geometry",
  /** Action advancing a bounded batch of native outer cycles. */
  step: "Advance geometry",
  /** Action reading the account's atomic native snapshot. */
  state: "Read state",
  /** Action reading native intent without producing sound. */
  audio: "Read audio intent",
  /** Action discarding the selected transport's geometry. */
  reset: "Discard geometry",
  /** Action establishing a new independent stream connection. */
  connect: "Connect stream",
  /** Action closing only the workbench's owned stream. */
  disconnect: "Disconnect stream",
  /** Current open-connection status. */
  connected: "Connected",
  /** Ended-connection status identifying any retained historical receipts. */
  disconnected: "Disconnected; any displayed receipts belong to the ended connection.",
  /** Heading for explicitly persisted account controls. */
  settings: "Saved settings",
  /** Action committing complete admitted preference controls. */
  save: "Save settings",
  /** Action replacing the draft with the current saved controls. */
  load: "Reload settings",
  /** Action deleting preferences without resetting geometry. */
  remove: "Remove saved settings",
  /** Action selecting a local default draft without applying it. */
  defaults: "Use default controls",
  /** Action cancelling acceptance of a pending operation. */
  cancel: "Cancel operation",
  /** Action downloading the explicitly selected observed receipts. */
  export: "Export observed JSON",
  /** Accessible label selecting the export's lifetime owner. */
  exportScope: "Export geometry scope",
  /** Heading for observed native values. */
  results: "Observed results",
  /** Status when no native snapshot, log or intent has been observed. */
  empty: "No native result has been observed.",
  /** Identifies initialisation settings recorded by this workbench. */
  known: "Initialisation settings recorded in this workbench.",
  /** Identifies prior geometry controls unavailable from native snapshots. */
  unknown: "Prior geometry settings are unknown.",
  /** Completed-cycle counter accompanying actual native state. */
  cycles: "Completed cycles",
  /** Explains the canonical 200-cycle geometry lifetime cap. */
  lifetime: "Limit: 200 cycles per geometry lifetime.",
  /** Heading distinguishing native intent from emitted audio. */
  nativeIntent: "Audio intent — no sound emitted",
  /** Accessible name for the complete native log table. */
  history: "Native cycle log",
  /** Caption describing plotted model observations. */
  chart: "Observed model history",
  /** Accessible label choosing the plotted native observable. */
  metric: "Chart metric",
  /** Native observable units and frequency and angle exceptions. */
  units: "Dimensionless model units; frequencies in Hz and spatial angles in degrees.",
  /** Localised affirmative display for actual model flags. */
  yes: "Yes",
  /** Localised negative display for actual model flags. */
  no: "No",
  /** Status when the draft exactly matches committed settings. */
  saved: "Settings match the saved document.",
  /** Status when the draft differs from its saved baseline. */
  unsaved: "Controls have unsaved changes.",
  /** Status for a verified genuinely absent preference document. */
  absent: "No saved settings.",
  /** Status when the saved document has not been verified. */
  unverified: "Saved settings have not been verified.",
  /** Operation notices separate from geometry and preference provenance. */
  notices: {
    /** Status awaiting an explicit user operation. */
    ready: "Ready for an explicit operation.",
    /** Status awaiting a complete operation receipt. */
    busy: "Waiting for the complete response…",
    /** Confirms only that the saved control document was read. */
    loaded: "Saved settings loaded; geometry is unchanged.",
    /** Confirms an exact validated persistence echo. */
    saved: "Settings saved.",
    /** Confirms preference deletion without implying geometry reset. */
    removed: "Saved settings removed; geometry is unchanged.",
    /** Explains that selecting defaults requires explicit initialisation. */
    defaults: "Default controls selected; initialise to apply them.",
    /** Names the plan that includes the operation; nothing was changed. */
    planRequired: "This operation is part of the Pro plan. Your saved settings stay readable and removable.",
    /** Prompts correction of inadmissible finite controls or seed text. */
    invalid: "Check the finite control ranges and the exact decimal seed.",
    /** Describes an unverified operation and explicit retry path. */
    failed: "The operation could not be verified. Check your connection and account, then retry explicitly.",
    /** Identifies missing compiled geometry without conflating saved-control availability. */
    nativeUnavailable: "The compiled geometry engine is unavailable. Saved settings remain separate.",
    /** Requires explicit initialisation of the current connection. */
    needsInit: "Initialise this connection's geometry first.",
    /** Identifies cancellation and the possible uncertainty of a completed REST mutation. */
    cancelled: "Operation cancelled. A REST mutation may already have completed; read state or initialise before continuing.",
    /** Requires native snapshot recovery or reinitialisation before further REST work. */
    ambiguous: "The REST outcome is unknown. Read state or initialise before another advancement.",
    /** Confirms that the selected geometry was discarded. */
    reset: "Geometry discarded.",
    /** Confirms connection establishment without claiming geometry initialisation. */
    connected: "Stream connected; initialise its separate geometry.",
    /** Confirms that disconnect discarded the connection-owned geometry. */
    disconnected: "Stream disconnected; its geometry is discarded.",
    /** Confirms acceptance of complete native observations. */
    result: "Complete native observations received.",
    /** Identifies failure to download the user-requested private export. */
    exportFailed: "The private export could not be downloaded.",
  },
};

/** Complete strings consumed by the controls, results and account-lifetime workspace. */
export type SsgfMessages = typeof en;

const sk: SsgfMessages = {
  lab: "Experimentálne laboratórium", title: "SSGF geometrické laboratórium", signIn: "Prihlásiť sa do laboratória", waitAuth: "Overuje sa účet…",
  intro: "Preskúmajte simuláciu geometrie so šestnástimi vrstvami a presným seedom. Porovnajte vypočítanú koherenciu, spektrálne údaje a náklady modelu a prezrite zvukový zámer.",
  limits: "Numerická simulácia: výsledky nie sú fyziologické merania ani klinické účinky. Zvukový zámer nevytvára zvuk. Geometria je dočasná; ukladajú sa iba nastavenia.",
  controls: "Ovládanie geometrie", layers: "Vrstvy: 16", learning: "Miera učenia (0–1)", micro: "Mikroiterácie (1–100)", noise: "Miera šumu (0–1)",
  seed: "Nezáporný 64-bitový seed", seedHint: "Celé desiatkové číslo od 0 do 18446744073709551615, bez úvodných núl.",
  pgbo: "Zapnúť operátor fázovo-geometrického mosta", outer: "Vonkajšie cykly na operáciu (1–100)",
  rest: "Geometria účtu", restHint: "REST operácie používajú dočasnú geometriu vášho účtu. Čítanie stavu alebo zámeru vytvorí predvolenú geometriu, ak žiadna neexistuje. Pôvodné nastavenia sú neznáme, kým tu geometriu neinicializujete.",
  stream: "Geometria spojenia", streamHint: "Toto spojenie má samostatnú geometriu. Odpojenie ju zruší. Pripojte sa a inicializujte ju výslovne; nezdieľa geometriu účtu.",
  initialise: "Inicializovať geometriu", step: "Posunúť geometriu", state: "Načítať stav", audio: "Načítať zvukový zámer", reset: "Zrušiť geometriu",
  connect: "Pripojiť stream", disconnect: "Odpojiť stream", connected: "Pripojené", disconnected: "Odpojené; zobrazené výsledky patria ukončenému spojeniu.",
  settings: "Uložené nastavenia", save: "Uložiť nastavenia", load: "Znova načítať nastavenia", remove: "Odstrániť uložené nastavenia", defaults: "Použiť predvolené hodnoty", cancel: "Zrušiť operáciu",
  export: "Exportovať pozorované JSON", exportScope: "Zdroj exportovanej geometrie", results: "Pozorované výsledky", empty: "Zatiaľ nebol pozorovaný výsledok výpočtu.",
  known: "Inicializačné nastavenia boli zaznamenané v tomto laboratóriu.", unknown: "Pôvodné nastavenia geometrie sú neznáme.", cycles: "Dokončené cykly", lifetime: "Limit: 200 cyklov počas životnosti geometrie.",
  nativeIntent: "Zvukový zámer — bez vytvoreného zvuku", history: "Záznam vypočítaných cyklov", chart: "Pozorovaný priebeh modelu", metric: "Metrika grafu", units: "Bezrozmerné jednotky modelu; frekvencie v Hz a priestorové uhly v stupňoch.",
  yes: "Áno", no: "Nie", saved: "Nastavenia zodpovedajú uloženému dokumentu.", unsaved: "Ovládanie obsahuje neuložené zmeny.", absent: "Žiadne uložené nastavenia.", unverified: "Uložené nastavenia neboli overené.",
  notices: {
    ready: "Pripravené na výslovnú operáciu.", busy: "Čaká sa na úplnú odpoveď…", loaded: "Uložené nastavenia načítané; geometria sa nemení.", saved: "Nastavenia uložené.",
    removed: "Uložené nastavenia odstránené; geometria sa nemení.", defaults: "Predvolené hodnoty vybrané; použite ich inicializáciou.",
    planRequired: "Táto operácia je súčasťou plánu Pro. Uložené nastavenia môžete naďalej čítať aj odstrániť.",
    invalid: "Skontrolujte konečné rozsahy ovládania a presný desiatkový seed.", failed: "Operáciu sa nepodarilo overiť. Skontrolujte spojenie a účet a skúste ju znova výslovne.",
    nativeUnavailable: "Kompilovaný geometrický engine nie je dostupný. Uložené nastavenia zostávajú samostatné.", needsInit: "Najprv inicializujte geometriu tohto spojenia.",
    cancelled: "Operácia zrušená. REST zmena už mohla byť dokončená; pred pokračovaním načítajte stav alebo inicializujte geometriu.",
    ambiguous: "Výsledok REST operácie je neznámy. Pred ďalším posunom načítajte stav alebo inicializujte geometriu.", reset: "Geometria zrušená.", connected: "Stream pripojený; inicializujte jeho samostatnú geometriu.",
    disconnected: "Stream odpojený; jeho geometria je zrušená.", result: "Úplné výsledky výpočtu prijaté.", exportFailed: "Súkromný export sa nepodarilo stiahnuť.",
  },
};

/** Select Slovak explicitly; all other interface languages use the English first edition. */
export function ssgfMessages(language: string): SsgfMessages {
  return language === "sk" ? sk : en;
}
