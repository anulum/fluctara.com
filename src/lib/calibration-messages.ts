// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration passport interface messages

const EN = {
  /** Page context label. */
  kicker: "Personal calibration",
  /** Page title. */
  title: "Calibration passport",
  /** What the passport is and where the values come from. */
  intro: "Measure how you hear on this pair of headphones and keep the results with their source. Measured alpha frequency and breathing rate come only from the server's own measurements.",
  /** Limits on clinical meaning and listening safety. */
  limits: "These are listening checks relative to this output device, not an audiogram or a diagnosis. Set your system volume to a comfortable level first; probe tones never exceed −20 dB re full scale. Stop if anything is uncomfortable.",
  /** Waiting for the account. */
  waitAuth: "Checking your account…",
  /** Sign-in link. */
  signIn: "Sign in to use the calibration passport",
  /** Loading the stored passport. */
  loading: "Loading your passport…",
  /** Web Audio is not available. */
  noAudio: "This browser cannot play the probe tones.",
  /** Headphone check heading. */
  headphonesTitle: "Headphone check",
  /** Headphone check instructions. */
  headphonesHint: "Three short tones: left only, right only, then both ears in opposite phase. Answer each honestly.",
  /** Prompts for each headphone probe. */
  headphoneQuestions: {
    /** After the left-only tone. */ left: "Did you hear the tone in your left ear?",
    /** After the right-only tone. */ right: "Did you hear the tone in your right ear?",
    /** After the opposite-phase tone, which a mono downmix cancels. */ antiphase: "Did you hear the last tone clearly?",
  },
  /** Start a check or test. */
  start: "Start",
  /** Replay the current probe. */
  replay: "Play again",
  /** Positive answer. */
  heard: "Yes, I heard it",
  /** Negative answer. */
  notHeard: "No",
  /** Hearing test heading. */
  hearingTitle: "Hearing thresholds",
  /** Hearing test instructions. */
  hearingHint: "For each ear and tone, answer whether you heard the beep. The tone gets quieter after a yes and louder after a no.",
  /** Output device label field. */
  deviceLabel: "Headphones or speakers used",
  /** Current probe description. */
  probe: (ear: string, frequency: number) => `${ear === "left" ? "Left" : "Right"} ear, ${frequency} Hz`,
  /** A tone that could not be heard at the safe ceiling. */
  notAudible: (ear: string, frequency: number) => `${ear === "left" ? "Left" : "Right"} ear, ${frequency} Hz: not heard at a safe level (not stored).`,
  /** Tinnitus heading. */
  tinnitusTitle: "Tinnitus pitch (optional)",
  /** Tinnitus instructions. */
  tinnitusHint: "If you have tinnitus, move the pitch until the tone resembles it, then save. Skip this if you do not.",
  /** Tinnitus pitch slider label. */
  pitch: "Pitch (Hz)",
  /** Tinnitus loudness slider label. */
  loudness: "Loudness (dB re full scale)",
  /** Save the tinnitus match. */
  saveMatch: "Save this match",
  /** Passport summary heading. */
  summaryTitle: "Your passport",
  /** No passport yet. */
  empty: "Nothing recorded yet.",
  /** Revision line. */
  revision: (revision: number) => `Revision ${revision}`,
  /** Calibrated badge. */
  calibrated: "Measured anchors present",
  /** Not calibrated badge. */
  notCalibrated: "No measured anchors",
  /** Explanation of how the measured anchors are obtained. */
  anchorsHint: "The alpha frequency comes only from an EEG recording the server measures, and the breathing rate only from a complete breath-pacer resonance test with heart-rate data; both need the biometric and personalisation choices. The resonance test is below; the app does not run the EEG measurement yet.",
  /** Resonance test section title. */
  resonanceTitle: "Resonance breathing test",
  /** Resonance test instructions and limits. */
  resonanceHint: "About 13 minutes: one minute at 6 breaths per minute, then two minutes each at 3, 4, 5, 6, 7 and 8. It needs a chest strap that sends beat-to-beat intervals over Web Bluetooth, and the biometric choice, because your heart beats go to the server. The server keeps the rate with the most regular heart-rate oscillation; it enters your passport as measured only with the personalisation choice too and a score at every rate. Stop if you feel dizzy.",
  /** Web Bluetooth is missing. */
  resonanceNoBluetooth: "This browser cannot connect a Bluetooth heart-rate sensor (Web Bluetooth is needed, for example in Chrome or Edge).",
  /** Connect a sensor. */
  resonanceConnect: "Connect heart-rate sensor",
  /** A connected sensor and the beats received. */
  resonanceConnected: (label: string, beats: number) => `${label} connected · ${beats} beats received`,
  /** Start the test. */
  resonanceStart: "Start the test",
  /** Stop the test. */
  resonanceStop: "Stop",
  /** Baseline stage. */
  resonanceBaseline: (perMinute: number) => `Baseline at ${perMinute.toFixed(1)} breaths per minute`,
  /** Tested stage. */
  resonanceTesting: (perMinute: number, step: number, total: number) => `Rate ${step} of ${total}: ${perMinute.toFixed(1)} breaths per minute`,
  /** Inhale cue with seconds left. */
  resonanceIn: (seconds: number) => `Breathe in · ${seconds}`,
  /** Exhale cue with seconds left. */
  resonanceOut: (seconds: number) => `Breathe out · ${seconds}`,
  /** Server analysis in progress. */
  resonanceAnalysing: "The server is analysing the rates…",
  /** Current coherence score. */
  resonanceCoherence: (score: number) => `Coherence score: ${score.toFixed(2)}`,
  /** The result. */
  resonanceDone: (perMinute: number) => `Your resonance rate: ${perMinute.toFixed(1)} breaths per minute.`,
  /** No rate was measured. */
  resonanceNone: "No rate received a coherence score, so the test has no result.",
  /** Recorded in the passport. */
  resonanceSaved: "Recorded in your calibration passport as measured.",
  /** Not recorded in the passport. */
  resonanceNotSaved: "Not recorded in your passport: that needs the personalisation choice and a score at every rate.",
  /** A step failed. */
  resonanceFailed: "The resonance test stopped:",
  /** The server refused the heart beats for a missing biometric choice. */
  resonanceNeedsChoice: "The test sends your heart beats, so it needs the biometric choice. Turn it on under Privacy and data, then start the test again.",
  /** Display link section title. */
  displayTitle: "Display profile",
  /** Display link instructions. */
  displayHint: "Link a display profile measured with an instrument, so visual sessions use this screen's measured light output. Only your own profiles are listed.",
  /** No display profile exists. */
  displayNone: "You have no instrument-measured display profile yet.",
  /** Display profiles could not be read. */
  displayFailed: "Your display profiles could not be read.",
  /** Link a profile. */
  displayLink: "Link this display",
  /** Remove the display link. */
  displayUnlink: "Remove display link",
  /** The linked profile. */
  displayLinked: "Linked",
  /** An expired profile. */
  displayExpired: "Expired: measure again",
  /** One profile line. */
  displayOption: (display: string, instrument: string, date: string) => `${display} · ${instrument} · ${date}`,
  /** The linked profile is no longer among the account's profiles. */
  displayMissing: (profile: string) => `The linked profile ${profile} is no longer among your profiles.`,
  /** Component labels. */
  components: {
    /** Individual alpha frequency. */ iaf: "Alpha frequency",
    /** Resonance breathing rate. */ breath_resonance: "Resonance breathing",
    /** Hearing thresholds per ear and tone. */ hearing: "Hearing thresholds",
    /** Headphone channel and phase check. */ headphones: "Headphone check",
    /** Tinnitus pitch and loudness match. */ tinnitus: "Tinnitus pitch",
    /** Visual calibration profile of the display. */ display: "Display profile",
    /** User-attested acoustic round-trip loopback latency check. */ audio_loopback: "Audio latency loopback",
  },
  /** Acoustic loopback section title. */
  loopbackTitle: "Audio latency loopback check",
  /** Acoustic loopback explanation and upper-bound semantics. */
  loopbackHint: "A guided 3-second complementary Golay chirp (capped at −20 dBFS) measures round-trip (output + input) latency as a conservative upper bound on output delay. If the full round-trip is under 40 ms with low jitter and at least 18 dB SNR, one-way output latency is guaranteed under 40 ms for closed-loop phase locking.",
  /** Acoustic loopback physical placement guidance for wired headphones. */
  loopbackGuidance: "Wired headphones: hold one earcup gently against your device microphone during the 3-second chirp (testing bare speakers measures speakers, not headphones). Microphone audio stays strictly on your device and is never uploaded.",
  /** Browser lacks Web Audio or microphone capture. */
  loopbackNoMic: "This browser cannot run the acoustic loopback check because Web Audio or microphone access is unavailable.",
  /** Device label field for the loopback check. */
  loopbackDeviceLabel: "Output route or headphones tested",
  /** Probe sequence selector label. */
  loopbackProbeLabel: "Probe sequence",
  /** Golay pair option label. */
  loopbackProbeGolay: "Complementary Golay pair (2048)",
  /** MLS option label. */
  loopbackProbeMls: "Maximum Length Sequence (2047)",
  /** Start button label for the loopback check. */
  loopbackStart: "Start 3.0 s check",
  /** Dynamic start button label derived from the actual Rust probe plan duration. */
  loopbackStartForDuration: (seconds: number) => `Start ${seconds.toFixed(1)} s check`,
  /** Cancel button label while a loopback capture is in progress. */
  loopbackCancel: "Cancel check",
  /** Output sink picker label when concrete browser audiooutput sinks are available. */
  loopbackSinkSelectLabel: "Output sink (pinned via setSinkId)",
  /** Honest disclosure when browser cannot bind a concrete output sink via setSinkId. */
  loopbackUnpinnedSinkWarning: "This browser cannot pin a specific output device via setSinkId or only exposes the OS default alias. You can still inspect round-trip delay, but closed-loop phase locking fails closed until a concrete pinned output sink is bound.",
  /** In-progress status message. */
  loopbackMeasuring: "Playing −20 dBFS probe and measuring round-trip…",
  /** Admitted conservative upper-bound summary. */
  loopbackAdmitted: (ms: number, jitterMs: number, pslrDb: number) =>
    `Conservative upper bound qualified: ${ms.toFixed(1)} ms round-trip (jitter ${jitterMs.toFixed(2)} ms · SNR ${pslrDb.toFixed(1)} dB).`,
  /** Refused due to round-trip >= 40 ms (e.g., Bluetooth A2DP). */
  loopbackRefusedLatency: (ms: number) =>
    `Refused for sub-cycle phase locking: ${ms.toFixed(1)} ms round-trip reaches or exceeds the 40 ms upper-bound ceiling (typical of Bluetooth A2DP or buffered routes).`,
  /** Refused due to peak-to-sidelobe SNR < 18 dB. */
  loopbackRefusedSnr: (pslrDb: number) =>
    `Measurement unclear (${pslrDb.toFixed(1)} dB SNR, below 18 dB minimum). Hold the earcup closer to the microphone in a quieter room and try again.`,
  /** Refused due to multi-run jitter > 5 ms. */
  loopbackRefusedJitter: (jitterMs: number) =>
    `Refused: latency jitter (${jitterMs.toFixed(2)} ms) exceeded the 5 ms stability ceiling.`,
  /** Trust model honesty disclosure. */
  loopbackTrustNote: "Recorded as a user-attested client round-trip upper bound (not hardware cryptographic attestation).",
  /** Error prefix when the loopback capture fails. */
  loopbackFailed: "Acoustic loopback check stopped:",
  /** Provenance labels. */
  provenance: {
    /** Server measurement from an EEG recording. */ measured_eeg: "measured from EEG by the server",
    /** Server measurement from a complete resonance test. */ measured_hrv_sweep: "measured by a complete resonance test",
    /** Population default, not a measurement. */ population_estimate: "population estimate",
    /** Value typed by the user. */ user_entered: "entered by you",
    /** Hearing staircase answers. */ behavioral_psychophysics: "your listening answers",
    /** Headphone check answers. */ behavioral_check: "your listening answers",
    /** Tinnitus match. */ behavioral_match: "your match",
    /** Instrument measurement. */ instrument_measured: "instrument measurement",
    /** User-attested client acoustic loopback. */ user_attested_loopback: "user-attested acoustic loopback (conservative upper bound)",
  },
  /** Delete the passport. */
  remove: "Delete passport",
  /** Saving progress. */
  saving: "Saving…",
  /** Saved confirmation. */
  saved: "Saved to your passport.",
  /** Separate consent for the alpha frequency in the saved revision. */
  iafNeedsChoice: "Saving a passport with an individual alpha frequency requires biometric consent. Review your choices under Privacy and data.",
  /** Missing personalisation choice. */
  needsChoice: "Saving needs the personalisation choice. Turn it on under Privacy and data, then save again.",
  /** Link to the privacy page. */
  privacyLink: "Open Privacy and data",
  /** Generic failure prefix. */
  failed: "Could not complete this step:",
};

/** All calibration interface messages. */
export type CalibrationMessages = typeof EN;

const SK: CalibrationMessages = {
  kicker: "Osobná kalibrácia",
  title: "Kalibračný pas",
  intro: "Zmerajte, ako počujete na týchto slúchadlách, a uchovajte výsledky aj s ich pôvodom. Namerané alfa frekvencia a dychová frekvencia pochádzajú len z vlastných meraní servera.",
  limits: "Ide o posluchové kontroly vzhľadom na toto výstupné zariadenie, nie o audiogram ani diagnózu. Najprv nastavte príjemnú systémovú hlasitosť; skúšobné tóny nikdy neprekročia −20 dB voči plnému rozsahu. Ak je čokoľvek nepríjemné, prestaňte.",
  waitAuth: "Overuje sa účet…",
  signIn: "Prihláste sa a použite kalibračný pas",
  loading: "Načítava sa váš pas…",
  noAudio: "Tento prehliadač nevie prehrať skúšobné tóny.",
  headphonesTitle: "Kontrola slúchadiel",
  headphonesHint: "Tri krátke tóny: len vľavo, len vpravo, potom oboma ušami v opačnej fáze. Odpovedajte úprimne.",
  headphoneQuestions: { left: "Počuli ste tón v ľavom uchu?", right: "Počuli ste tón v pravom uchu?", antiphase: "Počuli ste posledný tón zreteľne?" },
  start: "Začať",
  replay: "Prehrať znova",
  heard: "Áno, počul(a) som",
  notHeard: "Nie",
  hearingTitle: "Prahy počutia",
  hearingHint: "Pre každé ucho a tón odpovedzte, či ste pípnutie počuli. Po áno sa tón stíši, po nie zosilnie.",
  deviceLabel: "Použité slúchadlá alebo reproduktory",
  probe: (ear: string, frequency: number) => `${ear === "left" ? "Ľavé" : "Pravé"} ucho, ${frequency} Hz`,
  notAudible: (ear: string, frequency: number) => `${ear === "left" ? "Ľavé" : "Pravé"} ucho, ${frequency} Hz: pri bezpečnej úrovni nepočuť (neuložené).`,
  tinnitusTitle: "Výška tinnitu (voliteľné)",
  tinnitusHint: "Ak máte tinnitus, posúvajte výšku, kým sa mu tón nepodobá, a uložte. Ak nie, preskočte.",
  pitch: "Výška (Hz)",
  loudness: "Hlasitosť (dB voči plnému rozsahu)",
  saveMatch: "Uložiť túto zhodu",
  summaryTitle: "Váš pas",
  empty: "Zatiaľ nič nie je zaznamenané.",
  revision: (revision: number) => `Revízia ${revision}`,
  calibrated: "Namerané kotvy sú k dispozícii",
  notCalibrated: "Bez nameraných kotiev",
  anchorsHint: "Alfa frekvencia pochádza len zo záznamu EEG, ktorý meria server, a dychová frekvencia len z úplného rezonančného testu dychového pacera so srdcovými údajmi; obe vyžadujú biometrický a personalizačný súhlas. Test rezonancie je nižšie; meranie EEG aplikácia zatiaľ nevykonáva.",
  resonanceTitle: "Test rezonančného dýchania",
  resonanceHint: "Asi 13 minút: jedna minúta pri 6 dychoch za minútu, potom po dve minúty pri 3, 4, 5, 6, 7 a 8. Potrebuje hrudný pás, ktorý posiela intervaly medzi údermi cez Web Bluetooth, a biometrický súhlas, pretože údery vášho srdca idú na server. Server ponechá frekvenciu s najpravidelnejšou osciláciou srdcovej frekvencie; do pasu sa zapíše ako nameraná len s personalizačným súhlasom a so skóre pri každej frekvencii. Ak sa vám zatočí hlava, prestaňte.",
  resonanceNoBluetooth: "Tento prehliadač nevie pripojiť Bluetooth snímač srdcovej frekvencie (treba Web Bluetooth, napríklad v Chrome alebo Edge).",
  resonanceConnect: "Pripojiť snímač srdcovej frekvencie",
  resonanceConnected: (label: string, beats: number) => `${label} pripojený · prijatých úderov: ${beats}`,
  resonanceStart: "Spustiť test",
  resonanceStop: "Zastaviť",
  resonanceBaseline: (perMinute: number) => `Východisko pri ${perMinute.toFixed(1)} dychoch za minútu`,
  resonanceTesting: (perMinute: number, step: number, total: number) => `Frekvencia ${step} z ${total}: ${perMinute.toFixed(1)} dychov za minútu`,
  resonanceIn: (seconds: number) => `Nádych · ${seconds}`,
  resonanceOut: (seconds: number) => `Výdych · ${seconds}`,
  resonanceAnalysing: "Server vyhodnocuje frekvencie…",
  resonanceCoherence: (score: number) => `Skóre koherencie: ${score.toFixed(2)}`,
  resonanceDone: (perMinute: number) => `Vaša rezonančná frekvencia: ${perMinute.toFixed(1)} dychov za minútu.`,
  resonanceNone: "Žiadna frekvencia nedostala skóre koherencie, test preto nemá výsledok.",
  resonanceSaved: "Zapísané do vášho kalibračného pasu ako namerané.",
  resonanceNotSaved: "Nezapísané do pasu: vyžaduje to personalizačný súhlas a skóre pri každej frekvencii.",
  resonanceFailed: "Test rezonancie sa zastavil:",
  resonanceNeedsChoice: "Test posiela údery vášho srdca, preto vyžaduje biometrický súhlas. Zapnite ho v časti Súkromie a údaje a spustite test znova.",
  displayTitle: "Profil displeja",
  displayHint: "Prepojte profil displeja zmeraný prístrojom, aby vizuálne sedenia používali nameraný svetelný výkon tejto obrazovky. Zobrazujú sa len vaše profily.",
  displayNone: "Zatiaľ nemáte profil displeja zmeraný prístrojom.",
  displayFailed: "Vaše profily displeja sa nepodarilo načítať.",
  displayLink: "Prepojiť tento displej",
  displayUnlink: "Zrušiť prepojenie displeja",
  displayLinked: "Prepojené",
  displayExpired: "Platnosť vypršala: zmerajte znova",
  displayOption: (display: string, instrument: string, date: string) => `${display} · ${instrument} · ${date}`,
  displayMissing: (profile: string) => `Prepojený profil ${profile} už medzi vašimi profilmi nie je.`,
  components: { iaf: "Alfa frekvencia", breath_resonance: "Rezonančné dýchanie", hearing: "Prahy počutia", headphones: "Kontrola slúchadiel", tinnitus: "Výška tinnitu", display: "Profil displeja", audio_loopback: "Oneskorenie zvuku (slučka)" },
  loopbackTitle: "Kontrola oneskorenia zvuku (slučka)",
  loopbackHint: "Vedený 3-sekundový komplementárny Golay signál (obmedzený na −20 dBFS) zmeria obojsmerné oneskorenie (výstup + vstup) ako konzervatívny horný odhad oneskorenia výstupu. Ak je celá slučka pod 40 ms s nízkym kolísaním a odstupom aspoň 18 dB, jednosmerné oneskorenie výstupu je zaručene pod 40 ms.",
  loopbackGuidance: "Drôtové slúchadlá: počas 3-sekundového signálu jemne priložte jednu mušľu k mikrofónu zariadenia (test na reproduktoroch meria reproduktory, nie slúchadlá). Zvuk z mikrofónu nikdy neopúšťa vaše zariadenie.",
  loopbackNoMic: "Tento prehliadač nemôže spustiť kontrolu akustickej slučky, pretože Web Audio alebo prístup k mikrofónu nie je dostupný.",
  loopbackDeviceLabel: "Testovaný výstup alebo slúchadlá",
  loopbackProbeLabel: "Testovací signál",
  loopbackProbeGolay: "Komplementárny Golay pár (2048)",
  loopbackProbeMls: "Sekvencia maximálnej dĺžky MLS (2047)",
  loopbackStart: "Spustiť 3.0 s kontrolu",
  loopbackStartForDuration: (seconds: number) => `Spustiť ${seconds.toFixed(1)} s kontrolu`,
  loopbackCancel: "Zrušiť kontrolu",
  loopbackSinkSelectLabel: "Výstupné zariadenie (pripnuté cez setSinkId)",
  loopbackUnpinnedSinkWarning: "Tento prehliadač nevie pripnúť konkrétny zvukový výstup cez setSinkId alebo ponúka iba predvolený systémový výstup. Obojsmerné oneskorenie môžete skontrolovať, ale fázové uzamknutie v uzavretej slučke sa nepovolí bez konkrétneho pripnutého výstupu.",
  loopbackMeasuring: "Prehráva sa −20 dBFS signál a meria sa slučka…",
  loopbackAdmitted: (ms: number, jitterMs: number, pslrDb: number) =>
    `Konzervatívny horný odhad splnený: ${ms.toFixed(1)} ms obojsmerne (kolísanie ${jitterMs.toFixed(2)} ms · odstup ${pslrDb.toFixed(1)} dB).`,
  loopbackRefusedLatency: (ms: number) =>
    `Zamietnuté pre fázové uzamknutie: ${ms.toFixed(1)} ms obojsmerne dosahuje alebo prekračuje limit 40 ms (typické pre Bluetooth A2DP alebo vyrovnávané trasy).`,
  loopbackRefusedSnr: (pslrDb: number) =>
    `Meranie je nejasné (${pslrDb.toFixed(1)} dB odstup, pod minimom 18 dB). Priložte mušľu bližšie k mikrofónu v tichšej miestnosti a skúste znova.`,
  loopbackRefusedJitter: (jitterMs: number) =>
    `Zamietnuté: kolísanie oneskorenia (${jitterMs.toFixed(2)} ms) prekročilo limit stability 5 ms.`,
  loopbackTrustNote: "Zaznamenané ako používateľom potvrdený klientsky horný odhad (nie hardvérová kryptografická atestácia).",
  loopbackFailed: "Kontrola akustickej slučky sa zastavila:",
  provenance: {
    measured_eeg: "namerané serverom z EEG",
    measured_hrv_sweep: "namerané úplným rezonančným testom",
    population_estimate: "populačný odhad",
    user_entered: "zadané vami",
    behavioral_psychophysics: "vaše posluchové odpovede",
    behavioral_check: "vaše posluchové odpovede",
    behavioral_match: "vaša zhoda",
    instrument_measured: "meranie prístrojom",
    user_attested_loopback: "používateľom potvrdená akustická slučka (konzervatívny horný odhad)",
  },
  remove: "Vymazať pas",
  saving: "Ukladá sa…",
  saved: "Uložené do vášho pasu.",
  iafNeedsChoice: "Uloženie pasu s individuálnou alfa frekvenciou vyžaduje biometrický súhlas. Skontrolujte ho v časti Súkromie a údaje.",
  needsChoice: "Uloženie vyžaduje personalizačný súhlas. Zapnite ho v časti Súkromie a údaje a uložte znova.",
  privacyLink: "Otvoriť Súkromie a údaje",
  failed: "Tento krok sa nepodarilo dokončiť:",
};

/** Use the interface language, falling back to English. */
export function calibrationMessages(language: string): CalibrationMessages {
  return language === "sk" ? SK : EN;
}
