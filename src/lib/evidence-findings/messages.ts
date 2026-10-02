// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Evidence findings interface vocabulary
const en: FindingMessages = {
  title: "Evidence findings", intro: "Keep observations, negative results and corrections together with their original sources.",
  limits: "Findings are reported observations, not independent validation or a diagnosis. Review proposals do not change claims or send alerts. Do not enter names, contact details or clinical narratives.",
  checking: "Checking account…", signIn: "Sign in to view your findings", loading: "Reading your findings…", busy: "Working…", cancel: "Cancel operation",
  failed: "The operation could not be completed. Check your fields and connection, then explicitly retry or reload. An interrupted write may already be recorded; reload before changing it. A conflict requires the current revision. A correction must change content; a changed source graph can refuse it.",
  refresh: "Reload findings", empty: "No findings match these filters.", all: "All", kind: "Finding kind", concern: "Review priority", limit: "Maximum records (1–200)", filter: "Apply filters",
  create: "New finding", save: "Save finding", correction: "Save correction", edit: "Correct this finding", cancelEdit: "Close editor", findingId: "Finding ID (optional)",
  graph: "Owned source graph", chooseGraph: "Choose a source graph", lookup: "Read exact graph ID", graphId: "Graph ID", noGraphs: "A finding needs an existing owned evidence graph. This workspace does not create source evidence. You can read an exact owned graph ID.",
  source: "Source object", chooseSource: "Choose an available object", sourceType: "Declared source category", sourceNotice: "The source must exist in the selected owned graph. Categories and additional links are your declarations; they do not independently qualify those records.",
  sourceUnavailable: "The source list has not been read successfully. Retry or read an exact owned graph ID.",
  sourceFixed: "The original source and graph are fixed. A correction cannot silently replace them.", basis: "Observation basis", occurred: "Occurrence time (UTC)", direction: "Reported direction", reason: "Structured reason", unit: "Unit (optional)",
  expected: "Expected category (optional)", observed: "Observed category (optional)", missingness: "Completeness", adherence: "Adherence", endpoint: "Affects a prespecified endpoint", contradiction: "Contradicted finding ID", refs: "Additional declared links (optional)",
  objectId: "Object ID", version: "Version", correctionReason: "Correction reason", invalid: "Check the required fields and finding semantics. Null results need a null direction; non-adherence needs non-adherent state; contradictions need an existing finding ID. Custom IDs cannot contain / or equal ., .., aggregate or impact-summary.",
  open: "Open finding", current: "Current finding", revision: "Revision", recorded: "Recorded time", actor: "Recorded actor", lifecycle: "State", subject: "Pseudonymous subject", details: "Source and observation details",
  history: "Read complete history", noHistory: "History has not been requested.", integrity: "Check server integrity", verified: "Server verified revisions", digest: "Current digest", export: "Download full JSON history",
  withdraw: "Withdraw finding", pseudonymise: "Pseudonymise current subject", terminal: "This terminal finding cannot be corrected or changed again.",
  tombstoneNotice: "This appends a terminal revision. Earlier records remain in history and exports. Pseudonymising the current subject is not erasure of earlier subject references.",
  confirm: "I understand that the full earlier history remains", apply: "Confirm action", actionReason: "Action reason", done: "Operation completed.",
  reports: "Review proposals and aggregate", claim: "Claim filter (optional)", report: "Read reports", proposals: "Proposed reviews only", noActions: "No review actions proposed.",
  aggregate: "Aggregate findings", threshold: "Minimum distinct subjects", suppressed: "Hidden by the privacy threshold", total: "Total findings", subjects: "Distinct pseudonymous subjects", proportion: "Fraction of findings", none: "Not supplied", yes: "Yes", no: "No",
  evidenceLink: "Open evidence inspector", claimsLink: "Open claims", cancelAction: "Cancel action",
};
/** Complete interface vocabulary shared by the English and Slovak variants. */
export interface FindingMessages {
  /** Heading of the authenticated evidence workspace. */
  title: string;
  /** Purpose of retaining descriptive evidence and corrections. */
  intro: string;
  /** Source, clinical, mutation and identifying-content boundary. */
  limits: string;
  /** Cookie-account hydration status. */
  checking: string;
  /** Authenticated-workspace sign-in link. */
  signIn: string;
  /** Actual read-in-progress state, distinct from a verified empty source list. */
  loading: string;
  /** Status while the explicit operation remains pending. */
  busy: string;
  /** Explicit operation cancellation action. */
  cancel: string;
  /** Fixed failure and uncertain-write recovery instructions. */
  failed: string;
  /** Interface label for reload findings. */
  refresh: string;
  /** Interface label for no findings match these filters. */
  empty: string;
  /** Interface label for all. */
  all: string;
  /** Interface label for finding kind. */
  kind: string;
  /** Interface label for review priority. */
  concern: string;
  /** Interface label for maximum records (1–200). */
  limit: string;
  /** Interface label for apply filters. */
  filter: string;
  /** Interface label for new finding. */
  create: string;
  /** Interface label for save finding. */
  save: string;
  /** Interface label for save correction. */
  correction: string;
  /** Interface label for correct this finding. */
  edit: string;
  /** Interface label for close editor. */
  cancelEdit: string;
  /** Interface label for finding ID (optional). */
  findingId: string;
  /** Interface label for owned source graph. */
  graph: string;
  /** Interface label for choose a source graph. */
  chooseGraph: string;
  /** Interface label for read exact graph ID. */
  lookup: string;
  /** Interface label for graph ID. */
  graphId: string;
  /** Verified empty owned source choices, with exact-source lookup guidance. */
  noGraphs: string;
  /** Interface label for source object. */
  source: string;
  /** Interface label for choose an available object. */
  chooseSource: string;
  /** Interface label for declared source category. */
  sourceType: string;
  /** Exact graph membership versus declared metadata explanation. */
  sourceNotice: string;
  /** Unread or failed source-list state; it must not be presented as an empty result. */
  sourceUnavailable: string;
  /** Immutable original source and graph correction boundary. */
  sourceFixed: string;
  /** Interface label for observation basis. */
  basis: string;
  /** Interface label for occurrence time (UTC). */
  occurred: string;
  /** Interface label for reported direction. */
  direction: string;
  /** Interface label for structured reason. */
  reason: string;
  /** Interface label for unit (optional). */
  unit: string;
  /** Interface label for expected category (optional). */
  expected: string;
  /** Interface label for observed category (optional). */
  observed: string;
  /** Interface label for completeness. */
  missingness: string;
  /** Interface label for adherence. */
  adherence: string;
  /** Interface label for affects a prespecified endpoint. */
  endpoint: string;
  /** Interface label for contradicted finding ID. */
  contradiction: string;
  /** Interface label for additional declared links (optional). */
  refs: string;
  /** Interface label for object ID. */
  objectId: string;
  /** Interface label for version. */
  version: string;
  /** Interface label for correction reason. */
  correctionReason: string;
  /** Descriptive-content validation instructions. */
  invalid: string;
  /** Interface label for open finding. */
  open: string;
  /** Interface label for current finding. */
  current: string;
  /** Interface label for revision. */
  revision: string;
  /** Interface label for recorded time. */
  recorded: string;
  /** Recorded actor label; actor is not an independent owner assertion. */
  actor: string;
  /** Interface label for state. */
  lifecycle: string;
  /** Interface label for pseudonymous subject. */
  subject: string;
  /** Interface label for source and observation details. */
  details: string;
  /** Interface label for read complete history. */
  history: string;
  /** Interface label for history has not been requested. */
  noHistory: string;
  /** Interface label for check server integrity. */
  integrity: string;
  /** Interface label for server verified revisions. */
  verified: string;
  /** Interface label for current digest. */
  digest: string;
  /** Interface label for download full JSON history. */
  export: string;
  /** Interface label for withdraw finding. */
  withdraw: string;
  /** Interface label for pseudonymise current subject. */
  pseudonymise: string;
  /** State that forbids later edits. */
  terminal: string;
  /** Terminal revision, history preservation and non-erasure explanation. */
  tombstoneNotice: string;
  /** Required acknowledgement before a terminal mutation. */
  confirm: string;
  /** Interface label for confirm action. */
  apply: string;
  /** Interface label for action reason. */
  actionReason: string;
  /** Receipt that the explicit operation completed. */
  done: string;
  /** Interface label for review proposals and aggregate. */
  reports: string;
  /** Interface label for claim filter (optional). */
  claim: string;
  /** Interface label for read reports. */
  report: string;
  /** Interface label for proposed reviews only. */
  proposals: string;
  /** Interface label for no review actions proposed. */
  noActions: string;
  /** Interface label for aggregate findings. */
  aggregate: string;
  /** Configured distinct-pseudonym threshold. */
  threshold: string;
  /** Hidden aggregate state; counts remain absent. */
  suppressed: string;
  /** Interface label for total findings. */
  total: string;
  /** Interface label for distinct pseudonymous subjects. */
  subjects: string;
  /** Label for the fraction of findings, never person prevalence or efficacy. */
  proportion: string;
  /** Interface label for not supplied. */
  none: string;
  /** Interface label for yes. */
  yes: string;
  /** Interface label for no. */
  no: string;
  /** Interface label for open evidence inspector. */
  evidenceLink: string;
  /** Interface label for open claims. */
  claimsLink: string;
  /** Interface label for cancel action. */
  cancelAction: string;
}
const sk: FindingMessages = {
  title: "Evidencia nálezov", intro: "Uchovaj pozorovania, negatívne výsledky a opravy spolu s pôvodnými zdrojmi.",
  limits: "Nálezy sú hlásené pozorovania, nie nezávislé overenie ani diagnóza. Návrhy preskúmania nemenia tvrdenia a neposielajú upozornenia. Nezadávaj mená, kontakty ani klinické príbehy.",
  checking: "Overujem účet…", signIn: "Prihlás sa a zobraz svoje nálezy", loading: "Načítavam tvoje nálezy…", busy: "Spracúvam…", cancel: "Zrušiť operáciu",
  failed: "Operáciu sa nepodarilo dokončiť. Skontroluj polia a pripojenie, potom ju výslovne zopakuj alebo obnov záznam. Prerušený zápis už môže byť uložený; pred zmenou obnov záznam. Konflikt vyžaduje aktuálnu revíziu. Oprava musí zmeniť obsah; zmenený zdrojový graf ju môže odmietnuť.",
  refresh: "Obnoviť nálezy", empty: "Týmto filtrom nezodpovedá žiadny nález.", all: "Všetky", kind: "Druh nálezu", concern: "Priorita preskúmania", limit: "Najviac záznamov (1–200)", filter: "Použiť filtre",
  create: "Nový nález", save: "Uložiť nález", correction: "Uložiť opravu", edit: "Opraviť tento nález", cancelEdit: "Zavrieť formulár", findingId: "ID nálezu (voliteľné)",
  graph: "Vlastnený zdrojový graf", chooseGraph: "Vyber zdrojový graf", lookup: "Načítať presné ID grafu", graphId: "ID grafu", noGraphs: "Nález potrebuje existujúci vlastnený graf evidencie. Tento formulár nevytvára zdrojovú evidenciu. Môžeš načítať presné ID vlastneného grafu.",
  source: "Zdrojový objekt", chooseSource: "Vyber dostupný objekt", sourceType: "Deklarovaná kategória zdroja", sourceNotice: "Zdroj musí existovať vo vybranom vlastnenom grafe. Kategórie a ďalšie väzby zadávaš ty; samostatne nekvalifikujú tieto záznamy.",
  sourceUnavailable: "Zoznam zdrojov sa zatiaľ nepodarilo načítať. Zopakuj čítanie alebo načítaj presné ID vlastneného grafu.",
  sourceFixed: "Pôvodný zdroj a graf sú nemenné. Oprava ich nemôže potichu nahradiť.", basis: "Základ pozorovania", occurred: "Čas pozorovania (UTC)", direction: "Hlásený smer", reason: "Štruktúrovaný dôvod", unit: "Jednotka (voliteľné)",
  expected: "Očakávaná kategória (voliteľné)", observed: "Pozorovaná kategória (voliteľné)", missingness: "Úplnosť", adherence: "Dodržiavanie", endpoint: "Ovplyvňuje vopred určený ukazovateľ", contradiction: "ID nálezu, ktorému odporuje", refs: "Ďalšie deklarované väzby (voliteľné)",
  objectId: "ID objektu", version: "Verzia", correctionReason: "Dôvod opravy", invalid: "Skontroluj povinné polia a význam nálezu. Nulový výsledok potrebuje nulový smer, nedodržiavanie stav nedodržané a rozpor existujúce ID nálezu. Vlastné ID nesmie obsahovať / ani byť ., .., aggregate alebo impact-summary.",
  open: "Otvoriť nález", current: "Aktuálny nález", revision: "Revízia", recorded: "Čas uloženia", actor: "Zaznamenaný autor", lifecycle: "Stav", subject: "Pseudonym subjektu", details: "Podrobnosti zdroja a pozorovania",
  history: "Načítať úplnú históriu", noHistory: "História zatiaľ nebola vyžiadaná.", integrity: "Overiť integritu na serveri", verified: "Revízie overené serverom", digest: "Aktuálny súhrnný odtlačok", export: "Stiahnuť úplnú históriu JSON",
  withdraw: "Stiahnuť nález", pseudonymise: "Pseudonymizovať aktuálny subjekt", terminal: "Tento uzavretý nález už nemožno opraviť ani zmeniť.",
  tombstoneNotice: "Pridá sa konečná revízia. Staršie záznamy zostávajú v histórii a exportoch. Pseudonymizácia aktuálneho subjektu nevymaže staršie odkazy na subjekt.",
  confirm: "Rozumiem, že celá staršia história zostáva zachovaná", apply: "Potvrdiť akciu", actionReason: "Dôvod akcie", done: "Operácia dokončená.",
  reports: "Návrhy preskúmania a súhrn", claim: "Filter tvrdenia (voliteľné)", report: "Načítať prehľady", proposals: "Len návrhy preskúmania", noActions: "Žiadne navrhované preskúmanie.",
  aggregate: "Súhrn nálezov", threshold: "Najmenej rôznych subjektov", suppressed: "Skryté pre ochranu súkromia", total: "Všetky nálezy", subjects: "Rôzne pseudonymné subjekty", proportion: "Podiel nálezov", none: "Nezadané", yes: "Áno", no: "Nie",
  evidenceLink: "Otvoriť inšpektor evidencie", claimsLink: "Otvoriť tvrdenia", cancelAction: "Zrušiť akciu",
};
const labels = {
  null_result: ["Null result", "Nulový výsledok"], worsening_observation: ["Reported worsening", "Hlásené zhoršenie"], intolerance_report: ["Reported intolerance", "Hlásená neznášanlivosť"], non_adherence: ["Non-adherence", "Nedodržiavanie"], device_artifact: ["Device artefact", "Artefakt zariadenia"], subgroup_difference: ["Subgroup difference", "Rozdiel podskupiny"], protocol_deviation: ["Protocol deviation", "Odchýlka od protokolu"], contradictory_replication: ["Contradictory replication", "Replikácia v rozpore"], withdrawal: ["Withdrawal observation", "Pozorovanie stiahnutia"], safety_signal: ["Reported safety signal", "Hlásený bezpečnostný signál"],
  participant_report: ["Participant report", "Hlásenie účastníka"], device_observation: ["Device observation", "Pozorovanie zo zariadenia"], protocol_audit: ["Protocol audit", "Audit protokolu"], prespecified_analysis: ["Prespecified analysis", "Vopred určená analýza"], replication_result: ["Replication result", "Výsledok replikácie"], operator_review: ["Operator review", "Preskúmanie operátorom"],
  informational: ["Informational", "Informačné"], review: ["Review", "Preskúmať"], urgent_review: ["Priority review", "Prednostné preskúmanie"],
  evidence_graph_object: ["Evidence graph object", "Objekt grafu evidencie"], self_tracking_event: ["Self-tracking event", "Vlastný záznam"], outcome_registry_analysis: ["Outcome registry analysis", "Analýza registra výsledkov"], qualification_record: ["Qualification record", "Záznam kvalifikácie"], delivery_receipt: ["Delivery receipt", "Potvrdenie doručenia"], external_replication: ["External replication", "Externá replikácia"],
  null: ["No detected difference", "Bez zisteného rozdielu"], improved: ["Reported improvement", "Hlásené zlepšenie"], worsened: ["Reported worsening", "Hlásené zhoršenie"], different: ["Different", "Odlišné"], not_assessed: ["Not assessed", "Neposúdené"], complete: ["Complete", "Úplné"], partial: ["Partial", "Čiastočné"], missing: ["Missing", "Chýbajúce"], not_applicable: ["Not applicable", "Neuplatňuje sa"], adherent: ["Adherent", "Dodržané"], non_adherent: ["Non-adherent", "Nedodržané"], unknown: ["Unknown", "Neznáme"],
  present: ["Present", "Dostupné"], active: ["Active", "Aktívne"], corrected: ["Corrected", "Opravené"], withdrawn: ["Withdrawn", "Stiahnuté"], pseudonymised_by_rights_request: ["Current subject pseudonymised", "Aktuálny subjekt pseudonymizovaný"],
  promotion_hold: ["Proposed promotion hold", "Návrh pozastavenia povýšenia tvrdenia"], safety_review_proposed: ["Safety review proposed", "Navrhnuté bezpečnostné preskúmanie"], analysis_qualification_review: ["Analysis qualification review", "Preskúmanie kvalifikácie analýzy"], no_positive_evidence: ["No positive evidence", "Bez pozitívnej evidencie"], interpretation_limited: ["Interpretation limited", "Obmedzená interpretácia"],
  programme: ["Programme", "Program"], protocol: ["Protocol", "Protokol"], qualification: ["Qualification", "Kvalifikácia"], setup: ["Setup", "Zostava"], outcome_registry: ["Outcome registry", "Register výsledkov"], claim: ["Claim", "Tvrdenie"],
};

/** Return the complete English or Slovak interface; unsupported languages use English. */
export function findingMessages(language: string): FindingMessages { return language === "sk" ? sk : en; }

/** Translate known contract codes; source identifiers and unsupported catalogue labels stay literal. */
export function findingLabel(code: string, language: string): string {
  const row = labels[code as keyof typeof labels];
  return row ? row[language === "sk" ? 1 : 0] : code;
}
