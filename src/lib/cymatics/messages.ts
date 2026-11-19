// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — English and Slovak cymatics workspace copy
import type { Kind, Palette } from "./contracts";
import type { PRESETS } from "./catalogue";

/** All customer-facing study, account, export and audio source explanations. */
export interface Messages {
  /** Workspace title. */
  title: string;
  /** Introduction to creating a mathematical still study. */
  intro: string;
  /** Limits of mathematical, traditional and visual-output claims. */
  limits: string;
  /** Account entry action. */
  signIn: string;
  /** Account-confirmation loading status. */
  loading: string;
  /** Study selector label. */
  kind: string;
  /** Display palette selector label. */
  palette: string;
  /** Output width label in pixels. */
  width: string;
  /** Output height label in pixels. */
  height: string;
  /** Numerical grid-width label. */
  resolution: string;
  /** Frequency annotation or artistic-driver label in Hz. */
  frequency: string;
  /** Phase label in radians. */
  phase: string;
  /** Field multiplier label. */
  amplitude: string;
  /** Dimensionless damping label. */
  viscosity: string;
  /** Inclusive curve-point count label. */
  points: string;
  /** X cycles-per-turn label. */
  freqX: string;
  /** Y cycles-per-turn label. */
  freqY: string;
  /** Static SCPN layer label. */
  layer: string;
  /** Declared frequency-list label. */
  tones: string;
  /** Optional signed tone-weight list label. */
  weights: string;
  /** Generated-trace duration label in milliseconds. */
  duration: string;
  /** Sample-rate label in Hz. */
  rate: string;
  /** Spectrum source selector label. */
  source: string;
  /** Declared-tone source option. */
  generated: string;
  /** Supplied numeric PCM source option. */
  supplied: string;
  /** Explicit sample-list editor label. */
  pcm: string;
  /** Retained frequency-selection label. */
  preset: string;
  /** Custom-control selection label. */
  custom: string;
  /** Explicit still-render action. */
  render: string;
  /** Outstanding-operation cancellation action. */
  cancel: string;
  /** Pending-operation status. */
  busy: string;
  /** Fixed user-facing operation-failure message. */
  failed: string;
  /** Empty result explanation. */
  noResult: string;
  /** Frozen result heading and region label. */
  displayed: string;
  /** Explanation that form edits do not replace displayed-result downloads. */
  edited: string;
  /** Action retaining the displayed study's controls. */
  save: string;
  /** Action verifying and reloading account settings. */
  load: string;
  /** Action deleting account-owned settings. */
  remove: string;
  /** Confirmed persistence status. */
  saved: string;
  /** Confirmed unsaved status. */
  absent: string;
  /** Uncertain persistence status requiring reload. */
  unknown: string;
  /** Confirmed deletion status. */
  removed: string;
  /** Exact PNG download action. */
  png: string;
  /** Versioned private replay download action. */
  json: string;
  /** Private replay-file selection label. */
  import: string;
  /** Imported-control status without automatic rendering. */
  imported: string;
  /** Truthful medium catalogue heading. */
  media: string;
  /** Action opening the separate visual gallery. */
  gallery: string;
  /** Translated retained medium names. */
  medium: Record<"chladni" | "water" | "membrane" | "sand" | "3d", string>;
  /** Translated actual medium-availability states. */
  availability: Record<"mathematical_study" | "gallery_only" | "unavailable", string>;
  /** Limitations of each retained medium. */
  mediumNote: Record<"chladni" | "water" | "membrane" | "sand" | "3d", string>;
  /** Translated generator names. */
  kinds: Record<Kind, string>;
  /** Actual source and coordinate semantics for each generator. */
  semantics: Record<Kind, string>;
  /** Translated display-palette names. */
  palettes: Record<Palette, string>;
  /** Reviewed labels for all historical frequency selections. */
  presets: Record<keyof typeof PRESETS, string>;
  /** Cultural-selection provenance label. */
  tradition: string;
  /** Frequency-example provenance label. */
  example: string;
  /** Nominal-reference provenance label without a live-reading claim. */
  nominal: string;
  /** Shared-player following section heading. */
  audio: string;
  /** Local audio-file selection label. */
  audioFile: string;
  /** Explanation of local files, consented numeric-frame transmission and explicit snapshot retention. */
  audioPrivacy: string;
  /** Explicit motion and PCM-transmission consent label. */
  consent: string;
  /** Local-only 60/120 FPS WebGPU/WebGL2 isoluminant quadrature field consent label. */
  liveFieldConsent: string;
  /** Audiovisual cortical phase-offset slider label in degrees. */
  phaseOffset: string;
  /** Active local 60/120 FPS isoluminant field readout prefix. */
  liveFieldActive: string;
  /** Mid-stream transient network retry status retaining active follow consent. */
  retrying: string;
  /** Visibility/reduced-motion stop and deliberate reactivation explanation. */
  blocked: string;
  /** Unavailable real-analyser status. */
  noAnalyser: string;
  /** Audio-follow label. */
  follow: string;
  /** Actual playback-following status. */
  following: string;
  /** Revoked or inactive follow status. */
  stopped: string;
  /** No-peak status that retains the last still. */
  silence: string;
  /** Host-derived audio-frequency estimate label. */
  peak: string;
  /** Supported PCM/peak mappings and independent-study limits. */
  mappings: string;
  /** Start/resume transport label. */
  play: string;
  /** Pause transport label. */
  pause: string;
  /** Stop/rewind transport label. */
  stop: string;
  /** Playback position slider label. */
  seek: string;
  /** Output level slider label. */
  volume: string;
  /** Stereo pan slider label. */
  balance: string;
  /** Initial transport announcement. */
  ready: string;
  /** Playback start announcement. */
  started: string;
  /** Playback pause announcement. */
  paused: string;
  /** Natural completion announcement. */
  complete: string;
  /** Playback-refusal message. */
  playFailure: string;
  /** Explicit playback-stop announcement. */
  transportStopped: string;
}

const EN: Messages = {
  title: "Cymatics", intro: "Shape a mathematical study, explore its controls and keep the image you create.",
  limits: "Mathematical and artistic studies. Frequency selections do not establish health effects, EEG activity or calibrated plate/fluid physics. These images do not qualify visual stimulation.",
  signIn: "Sign in to create a study", loading: "Loading cymatics…", kind: "Study", palette: "Palette", width: "Width (px)", height: "Height (px)", resolution: "Grid resolution",
  frequency: "Frequency annotation / artistic driver (Hz)", phase: "Phase (radians)", amplitude: "Amplitude", viscosity: "Dimensionless damping", points: "Curve points",
  freqX: "X cycles per turn", freqY: "Y cycles per turn", layer: "SCPN layer", tones: "Declared tones (Hz, comma-separated)", weights: "Signed weights (optional, comma-separated)", duration: "Duration (ms)", rate: "Sample rate (Hz)",
  source: "Spectrum source", generated: "Declared tone example", supplied: "Supplied numeric PCM", pcm: "PCM samples (comma-separated)", preset: "Frequency selection", custom: "Custom controls",
  render: "Render still image", cancel: "Cancel", busy: "Working…", failed: "This operation could not be completed. Check the controls or try again.",
  noResult: "Render a study to inspect and export its exact result.", displayed: "Displayed study", edited: "Controls have changed. The displayed image and its downloads still belong to the last rendered study.",
  save: "Save displayed controls", load: "Reload saved controls", remove: "Delete saved controls", saved: "Displayed controls saved", absent: "No saved controls", unknown: "Saved state is unknown. Reload to verify it before saving or deleting.", removed: "Saved controls deleted",
  png: "Download PNG", json: "Download replay JSON", import: "Import replay JSON", imported: "Replay controls loaded. Render to inspect them.", media: "Medium catalogue", gallery: "Open visual gallery",
  medium: { chladni: "Chladni", water: "Water", membrane: "Membrane", sand: "Sand", "3d": "3D standing waves" },
  availability: { mathematical_study: "Mathematical study", gallery_only: "Separate gallery", unavailable: "Unavailable" },
  mediumNote: { chladni: "Signed modal grid; frequency does not select physical plate modes.", water: "Artistic polar J0 field without a calibrated liquid model.", membrane: "The existing visual gallery owns the membrane renderer and its delivery limits.", sand: "A granular transport solver is not implemented.", "3d": "A three-dimensional standing-wave solver is not implemented." },
  kinds: { chladni: "Chladni modes", faraday: "Faraday artistic field", lissajous: "Lissajous curve", oscilloscope: "Declared-tone oscilloscope", spectrum: "Spectrum", scpn: "Static SCPN mapping" },
  semantics: {
    chladni: "Signed unit-square modal grid. m and n select the modes; frequency is only an annotation.",
    faraday: "Artistic J0 field on a polar unit disc. Frequency changes the artistic field; damping is dimensionless.",
    lissajous: "One inclusive parameter turn. X/Y are cycles per turn, not Hz; phase shifts X in radians.",
    oscilloscope: "Generated declared tones sampled at i/sample_rate. This trace is not a recording of the selected audio file.",
    spectrum: "Exactly one supplied numeric signal or a one-second declared-tone example. Silence has no detected peak.",
    scpn: "Static layer-to-mode mapping. Phase is retained for replay and is not applied to the field.",
  },
  palettes: { classic: "Classic", water: "Water", golden: "Golden", thermal: "Thermal", chakra: "Chakra", scpn: "SCPN" },
  presets: { delta_deep: "Delta example", theta_meditate: "Theta example", alpha_relax: "Alpha example", beta_focus: "Beta example", gamma_insight: "Gamma example", solfeggio_528: "Solfeggio 528", solfeggio_396: "Solfeggio 396", root_chakra: "Root chakra tradition", heart_chakra: "Heart chakra tradition", third_eye: "Third-eye tradition", schumann: "Schumann nominal reference" },
  tradition: "Cultural tradition", example: "Frequency example", nominal: "Nominal reference, not a live reading",
  audio: "Follow playing audio", audioFile: "Choose local audio", audioPrivacy: "Your audio file stays in this browser. After you enable follow, bounded numeric PCM frames are sent to the authenticated spectrum/image API. Saving a followed spectrum explicitly retains its numeric snapshot. Playback and consent are never saved.",
  consent: "Enable live image updates and sending numeric audio frames",
  liveFieldConsent: "Enable local 60/120 FPS isoluminant field (no audio frames sent)",
  phaseOffset: "Audiovisual phase offset (degrees)",
  liveFieldActive: "Isoluminant quadrature field active",
  retrying: "Temporary connection hiccup; retrying snapshot sync while retaining consent",
  blocked: "Follow is stopped when this page is hidden or reduced motion is enabled. Return and enable it again deliberately. Static rendering remains available.", noAnalyser: "This browser cannot provide the shared player's audio analyser.",
  follow: "Follow", following: "Following actual playback", stopped: "Follow stopped", silence: "No detected peak; retaining the last still image", peak: "Audio estimate (Hz)",
  mappings: "Follow uses actual PCM for Spectrum, or its detected peak as the Faraday artistic driver / Chladni annotation. Lissajous, declared-tone oscilloscope and static SCPN retain their own controls; choose Spectrum to inspect the playing signal.",
  play: "Play", pause: "Pause", stop: "Stop", seek: "Seek", volume: "Volume", balance: "Balance", ready: "Playback ready", started: "Playback started", paused: "Playback paused", complete: "Playback complete", playFailure: "Playback could not start. Try Play again.",
  transportStopped: "Playback stopped",
};

const SK: Messages = {
  title: "Kymatika", intro: "Vytvorte matematickú štúdiu, preskúmajte jej ovládanie a uložte si výsledný obraz.",
  limits: "Matematické a umelecké štúdie. Frekvenčné voľby nepotvrdzujú zdravotný účinok, EEG aktivitu ani kalibrovanú fyziku dosky či kvapaliny. Obrazy nekvalifikujú vizuálnu stimuláciu.",
  signIn: "Prihlásiť sa a vytvoriť štúdiu", loading: "Načítava sa kymatika…", kind: "Štúdia", palette: "Paleta", width: "Šírka (px)", height: "Výška (px)", resolution: "Rozlíšenie mriežky",
  frequency: "Frekvenčná poznámka / umelecký parameter (Hz)", phase: "Fáza (radiány)", amplitude: "Amplitúda", viscosity: "Bezrozmerné tlmenie", points: "Body krivky",
  freqX: "Cykly X za otočku", freqY: "Cykly Y za otočku", layer: "Vrstva SCPN", tones: "Deklarované tóny (Hz, oddelené čiarkou)", weights: "Váhy so znamienkom (voliteľné, oddelené čiarkou)", duration: "Trvanie (ms)", rate: "Vzorkovacia frekvencia (Hz)",
  source: "Zdroj spektra", generated: "Príklad deklarovaných tónov", supplied: "Dodané číselné PCM", pcm: "PCM vzorky (oddelené čiarkou)", preset: "Frekvenčná voľba", custom: "Vlastné ovládanie",
  render: "Vykresliť statický obraz", cancel: "Zrušiť", busy: "Spracúva sa…", failed: "Operáciu sa nepodarilo dokončiť. Skontrolujte ovládanie alebo skúste znova.",
  noResult: "Vykreslite štúdiu a potom preskúmajte či stiahnite jej presný výsledok.", displayed: "Zobrazená štúdia", edited: "Ovládanie sa zmenilo. Zobrazený obraz aj súbory na stiahnutie stále patria k poslednej vykreslenej štúdii.",
  save: "Uložiť zobrazené ovládanie", load: "Znova načítať uložené ovládanie", remove: "Vymazať uložené ovládanie", saved: "Zobrazené ovládanie uložené", absent: "Žiadne uložené ovládanie", unknown: "Uložený stav je neznámy. Pred uložením alebo vymazaním ho overte opätovným načítaním.", removed: "Uložené ovládanie vymazané",
  png: "Stiahnuť PNG", json: "Stiahnuť JSON na zopakovanie", import: "Importovať JSON na zopakovanie", imported: "Ovládanie načítané. Vykreslite ho na preskúmanie.", media: "Katalóg médií", gallery: "Otvoriť galériu vizuálov",
  medium: { chladni: "Chladni", water: "Voda", membrane: "Membrána", sand: "Piesok", "3d": "3D stojaté vlny" },
  availability: { mathematical_study: "Matematická štúdia", gallery_only: "Samostatná galéria", unavailable: "Nedostupné" },
  mediumNote: { chladni: "Modálna mriežka so znamienkom; frekvencia neurčuje fyzické módy dosky.", water: "Umelecké polárne pole J0 bez kalibrovaného modelu kvapaliny.", membrane: "Existujúca galéria spravuje membránový renderer aj jeho podmienky výstupu.", sand: "Solver prenosu zrnitých materiálov nie je implementovaný.", "3d": "Trojrozmerný solver stojatých vĺn nie je implementovaný." },
  kinds: { chladni: "Chladniho módy", faraday: "Faradayovo umelecké pole", lissajous: "Lissajousova krivka", oscilloscope: "Osciloskop deklarovaných tónov", spectrum: "Spektrum", scpn: "Statické mapovanie SCPN" },
  semantics: {
    chladni: "Modálna mriežka na jednotkovom štvorci. Módy určujú m a n; frekvencia je iba poznámka.",
    faraday: "Umelecké pole J0 na polárnom jednotkovom disku. Frekvencia mení umelecké pole; tlmenie je bezrozmerné.",
    lissajous: "Jedna otočka parametra vrátane koncov. X/Y sú cykly za otočku, nie Hz; fáza posúva X v radiánoch.",
    oscilloscope: "Generované deklarované tóny vzorkované v i/sample_rate. Krivka nie je záznam vybraného audio súboru.",
    spectrum: "Práve jeden číselný signál alebo sekundový príklad deklarovaných tónov. Ticho nemá detegovaný vrchol.",
    scpn: "Statické mapovanie vrstvy na módy. Fáza sa uchováva na zopakovanie, ale nemení pole.",
  },
  palettes: { classic: "Klasická", water: "Vodná", golden: "Zlatá", thermal: "Tepelná", chakra: "Čakrová", scpn: "SCPN" },
  presets: { delta_deep: "Príklad delta", theta_meditate: "Príklad theta", alpha_relax: "Príklad alfa", beta_focus: "Príklad beta", gamma_insight: "Príklad gama", solfeggio_528: "Solfeggio 528", solfeggio_396: "Solfeggio 396", root_chakra: "Tradícia koreňovej čakry", heart_chakra: "Tradícia srdcovej čakry", third_eye: "Tradícia tretieho oka", schumann: "Schumannova nominálna referencia" },
  tradition: "Kultúrna tradícia", example: "Frekvenčný príklad", nominal: "Nominálna referencia, nie živé meranie",
  audio: "Sledovať prehrávaný zvuk", audioFile: "Vybrať lokálny zvuk", audioPrivacy: "Audio súbor zostáva v tomto prehliadači. Po zapnutí sledovania sa ohraničené číselné PCM rámce odosielajú do autentifikovaného API spektra/obrazu. Uloženie sledovaného spektra výslovne uchová jeho číselný snímok. Prehrávanie ani súhlas sa neukladajú.",
  consent: "Zapnúť živé zmeny obrazu a odosielanie číselných audio rámcov",
  liveFieldConsent: "Zapnúť lokálne 60/120 FPS izoluminantné pole (bez odosielania audio rámcov)",
  phaseOffset: "Audiovizuálny fázový posun (stupne)",
  liveFieldActive: "Izoluminantné kvadratúrne pole aktívne",
  retrying: "Dočasný výpadok spojenia; opakuje sa synchronizácia snímky so zachovaním súhlasu",
  blocked: "Sledovanie sa zastaví pri skrytí stránky alebo zapnutí obmedzeného pohybu. Po návrate ho opäť vedome zapnite. Statické vykreslenie zostáva dostupné.", noAnalyser: "Tento prehliadač neposkytuje audio analyzátor spoločného prehrávača.",
  follow: "Sledovanie", following: "Sleduje sa skutočné prehrávanie", stopped: "Sledovanie zastavené", silence: "Žiadny detegovaný vrchol; zachováva sa posledný statický obraz", peak: "Odhad zo zvuku (Hz)",
  mappings: "Spektrum používa skutočné PCM. Detegovaný vrchol mení umelecký parameter Faradayovho poľa alebo poznámku Chladniho štúdie. Lissajous, osciloskop deklarovaných tónov a statické SCPN zachovávajú vlastné ovládanie; na preskúmanie prehrávaného signálu vyberte Spektrum.",
  play: "Prehrať", pause: "Pozastaviť", stop: "Zastaviť", seek: "Pozícia", volume: "Hlasitosť", balance: "Vyváženie", ready: "Prehrávanie pripravené", started: "Prehrávanie spustené", paused: "Prehrávanie pozastavené", complete: "Prehrávanie dokončené", playFailure: "Zvuk sa nepodarilo spustiť. Skúste znovu Prehrať.",
  transportStopped: "Prehrávanie zastavené",
};

/** Select reviewed Slovak or English copy, with English for other interface languages. */
export function cymaticsMessages(language: string): Messages { return language === "sk" ? SK : EN; }
