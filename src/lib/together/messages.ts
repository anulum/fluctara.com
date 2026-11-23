// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bilingual interface strings for /session/together (collective listening)

/** Complete English and Slovak copy for the Listen Together workspace. */
export interface TogetherMessages {
  /** Page heading. */
  title: string;
  /** Short intro sentence explaining synchronised collective listening. */
  intro: string;
  /** Privacy boundary notice: responses stay private by default until shared. */
  privacyNotice: string;
  /** Account hydration status text. */
  checking: string;
  /** Sign-in link text when logged out. */
  signIn: string;
  /** Navigation link back to solo /session. */
  soloSessionLink: string;
  /** Create room section heading. */
  createHeading: string;
  /** Display name input label. */
  displayNameLabel: string;
  /** Protocol selector label. */
  protocolLabel: string;
  /** Loading protocols placeholder. */
  loadingProtocols: string;
  /** Room capacity (2–10) label. */
  capacityLabel: string;
  /** Room visibility selector label. */
  visibilityLabel: string;
  /** Invite-only visibility option label. */
  visibilityInvite: string;
  /** Friends-visible option label. */
  visibilityFriends: string;
  /** Create room button label. */
  createButton: string;
  /** Creating room pending label. */
  creatingButton: string;
  /** Join by code section heading. */
  joinByCodeHeading: string;
  /** Join code input label. */
  joinCodeLabel: string;
  /** Join code placeholder. */
  joinCodePlaceholder: string;
  /** Join by code button label. */
  joinButton: string;
  /** Pending invitations section heading. */
  invitationsHeading: string;
  /** Empty pending invitations text. */
  noInvitations: string;
  /** Accept/join invitation button label. */
  joinInvitationButton: string;
  /** Friends' open rooms section heading. */
  friendsRoomsHeading: string;
  /** Empty friends' rooms text. */
  noFriendsRooms: string;
  /** Seats-left template label. */
  seatsLeftLabel: string;
  /** Refresh lobby lists button label. */
  refreshLobby: string;
  /** Host-only join code panel label. */
  hostJoinCodeLabel: string;
  /** Copy join code button label. */
  copyCode: string;
  /** Copied confirmation text. */
  codeCopied: string;
  /** Host invite friend section heading. */
  inviteFriendHeading: string;
  /** Friend selector label. */
  inviteFriendLabel: string;
  /** Empty friends list note. */
  noFriendsYet: string;
  /** Send invitation button label. */
  inviteButton: string;
  /** Invitation sent confirmation text. */
  invitationSent: string;
  /** Start lead-time label in seconds (2–30). */
  leadSecondsLabel: string;
  /** Host start button label. */
  startButton: string;
  /** Host pause button label. */
  pauseButton: string;
  /** Host resume button label. */
  resumeButton: string;
  /** Host end session button label. */
  endButton: string;
  /** Participant leave room button label. */
  leaveButton: string;
  /** Return to lobby button after a session ends. */
  backToLobby: string;
  /** Participants list heading. */
  participantsHeading: string;
  /** Badge identifying the host in the participant list. */
  hostBadge: string;
  /** Badge identifying the current user in the participant list. */
  youBadge: string;
  /** Synchronised audio heading. */
  audioHeading: string;
  /** Status text while stream token is prepared. */
  preparingAudio: string;
  /** One-click audio unlock button shown if browser blocks autoplay. */
  unlockAudioButton: string;
  /** Status text when audio is synchronised and playing. */
  audioSynced: string;
  /** Countdown status prefix. */
  startingIn: string;
  /** Clock offset diagnostic label. */
  clockSyncLabel: string;
  /** Status label for waiting rooms. */
  statusWaiting: string;
  /** Status label for countdown before start. */
  statusCountdown: string;
  /** Status label for active playing rooms. */
  statusPlaying: string;
  /** Status label for paused rooms. */
  statusPaused: string;
  /** Status label for ended rooms. */
  statusEnded: string;
  /** Notice when the host left and ended the room. */
  hostLeftNotice: string;
  /** Socket connection status: connecting. */
  wsConnecting: string;
  /** Socket connection status: connected. */
  wsConnected: string;
  /** Socket connection status: reconnecting automatically. */
  wsReconnecting: string;
  /** Socket connection status: disconnected. */
  wsDisconnected: string;
  /** Manual reconnect button shown after automatic retries are exhausted. */
  reconnectButton: string;
  /** Audio notice shown while playback is paused due to a lost socket connection. */
  disconnectedAudioPaused: string;
  /** Room chat section heading. */
  chatHeading: string;
  /** Room chat input label. */
  chatPlaceholder: string;
  /** Room chat send button label. */
  chatSend: string;
  /** Empty chat history note. */
  noChatYet: string;
  /** Response sharing and room band section heading. */
  sharingHeading: string;
  /** EVS score sharing selector label. */
  evsShareLabel: string;
  /** Scope option title: none (private). */
  scopeNoneLabel: string;
  /** One-sentence explanation of the `none` scope. */
  scopeNoneHint: string;
  /** Scope option title: aggregate (room average only). */
  scopeAggregateLabel: string;
  /** One-sentence explanation of the `aggregate` scope. */
  scopeAggregateHint: string;
  /** Scope option title: host. */
  scopeHostLabel: string;
  /** One-sentence explanation of the `host` scope. */
  scopeHostHint: string;
  /** Scope option title: room. */
  scopeRoomLabel: string;
  /** One-sentence explanation of the `room` scope. */
  scopeRoomHint: string;
  /** Inline notice shown when the server refuses EVS sharing without `PUR-BIOMETRIC` consent. */
  biometricChoiceNotice: string;
  /** Link text pointing to `/privacy` to manage biometric consent. */
  privacyLinkLabel: string;
  /** Released room EVS band label. */
  roomBandLabel: string;
  /** Released room synchrony band (−1 to 1) label. */
  roomSyncBandLabel: string;
  /** Short hint noting synchrony appears after about 3–4 minutes of shared scores. */
  roomSyncBandHint: string;
  /** Short note shown when no room EVS band is available for this viewer. */
  roomBandHidden: string;
  /** Explanation of 5-point band rounding, 30-second ticks and the three-sharer minimum. */
  roomBandPolicyNote: string;
  /** Compact label prefix for a visible participant EVS score badge. */
  evsScoreBadge: string;
  /** Self-report and check-in card heading. */
  selfReportHeading: string;
  /** Separate sharing selector label for self-reported feelings and check-in note. */
  selfReportShareLabel: string;
  /** Reassurance that self-report requires no biometric consent and notes stay host-only. */
  selfReportPolicyNote: string;
  /** Calm scale (1–5) label. */
  calmLabel: string;
  /** Alert scale (1–5) label. */
  alertLabel: string;
  /** Short badge prefix for visible participant calm rating. */
  calmShortLabel: string;
  /** Short badge prefix for visible participant alert rating. */
  alertShortLabel: string;
  /** Released room calm 0.5-point band label. */
  roomCalmBandLabel: string;
  /** Released room alert 0.5-point band label. */
  roomAlertBandLabel: string;
  /** Check-in note section heading. */
  checkInHeading: string;
  /** Check-in note textarea label. */
  checkInNoteLabel: string;
  /** Check-in note placeholder. */
  checkInNotePlaceholder: string;
  /** Explicit disclosure that notes are seen only by writer and host (never other members). */
  checkInNotePrivacyHint: string;
  /** Check-in submit button label. */
  checkInSaveButton: string;
  /** Check-in saved confirmation text. */
  checkInSavedNotice: string;
  /** Host-only responses overview section heading. */
  hostResponsesHeading: string;
  /** Short privacy reminder explaining what appears in the host responses panel. */
  hostResponsesHint: string;
  /** Manual refresh button label for the host responses panel. */
  hostResponsesRefresh: string;
  /** In-flight refresh button label for the host responses panel. */
  hostResponsesRefreshing: string;
  /** Empty state text when no participants are listed yet. */
  hostResponsesEmpty: string;
  /** Prefix label for a participant's host-visible check-in note. */
  hostResponsesNoteLabel: string;
  /** Caller-safe error when loading the host responses panel fails. */
  hostResponsesError: string;
  /** Host-only live room adaptation section heading. */
  adaptHeading: string;
  /** Short explanation of protocol restart vs smooth intensity scaling. */
  adaptHint: string;
  /** Protocol selector label inside host adaptation controls. */
  adaptProtocolLabel: string;
  /** Intensity slider label inside host adaptation controls (0.5–1.5). */
  adaptIntensityLabel: string;
  /** Submit button label to apply protocol/intensity adaptation. */
  adaptApplyButton: string;
  /** Current room intensity badge shown on the audio deck. */
  roomIntensityLabel: string;
  /** Host-only delete waiting/ended room button label. */
  deleteRoomButton: string;
  /** Second-step inline confirmation label for irreversible room deletion. */
  deleteRoomConfirmButton: string;
  /** Member button label to remove their own seat from a past room. */
  removeSeatButton: string;
  /** Second-step inline confirmation label for irreversible seat removal. */
  removeSeatConfirmButton: string;
  /** Button label to cancel a pending two-step destructive action. */
  cancelActionButton: string;
  /** Past collective sessions list section heading. */
  pastRoomsHeading: string;
  /** Short retention disclosure matching the owner decision (rooms stay until host deletes). */
  pastRoomsHint: string;
  /** Empty state text when the signed-in user has no ended rooms yet. */
  noPastRooms: string;
  /** Member count label in a past room card. */
  membersCountLabel: string;
  /** Prefix label for the signed-in user's own seat values in a past room card. */
  yourSeatLabel: string;
  /** Notice shown when a room is deleted by its host. */
  roomDeletedNotice: string;
  /** Generic fallback error when an operation fails. */
  genericError: string;
}

const en: TogetherMessages = {
  title: "Listen together",
  intro: "Start a synchronised listening room for two to ten people on a shared clock.",
  privacyNotice: "Responses stay private by default. Nobody sees your EVS score unless you choose a sharing level below; room averages appear only from three or more sharers in rounded 5-point bands on a 30-second tick.",
  checking: "Checking account…",
  signIn: "Sign in to listen together",
  soloSessionLink: "Back to solo session",
  createHeading: "Host a room",
  displayNameLabel: "Your name in the room",
  protocolLabel: "Protocol",
  loadingProtocols: "Loading protocols…",
  capacityLabel: "Participants (2–10)",
  visibilityLabel: "Who can find this room",
  visibilityInvite: "Invite or code only",
  visibilityFriends: "Visible to your friends",
  createButton: "Create room",
  creatingButton: "Creating room…",
  joinByCodeHeading: "Join with a code",
  joinCodeLabel: "Six-character room code",
  joinCodePlaceholder: "e.g. K7XQ2M",
  joinButton: "Join room",
  invitationsHeading: "Your invitations",
  noInvitations: "No pending room invitations.",
  joinInvitationButton: "Join",
  friendsRoomsHeading: "Friends' open rooms",
  noFriendsRooms: "No friends have an open room right now.",
  seatsLeftLabel: "seats left",
  refreshLobby: "Refresh lists",
  hostJoinCodeLabel: "Room join code (host only)",
  copyCode: "Copy code",
  codeCopied: "Copied",
  inviteFriendHeading: "Invite a friend",
  inviteFriendLabel: "Friend",
  noFriendsYet: "You have no confirmed friends yet. Share the join code instead.",
  inviteButton: "Send invitation",
  invitationSent: "Invitation sent",
  leadSecondsLabel: "Countdown lead (seconds)",
  startButton: "Start together",
  pauseButton: "Pause",
  resumeButton: "Resume",
  endButton: "End room",
  leaveButton: "Leave room",
  backToLobby: "Back to lobby",
  participantsHeading: "In this room",
  hostBadge: "Host",
  youBadge: "You",
  audioHeading: "Synchronised audio",
  preparingAudio: "Preparing protocol stream…",
  unlockAudioButton: "Enable synchronised audio",
  audioSynced: "Audio synchronised to room clock",
  startingIn: "Starting in",
  clockSyncLabel: "Clock offset",
  statusWaiting: "Waiting in lobby",
  statusCountdown: "Countdown",
  statusPlaying: "Playing",
  statusPaused: "Paused",
  statusEnded: "Ended",
  hostLeftNotice: "The host left and ended the room.",
  wsConnecting: "Connecting…",
  wsConnected: "Connected",
  wsReconnecting: "Reconnecting…",
  wsDisconnected: "Disconnected",
  reconnectButton: "Reconnect",
  disconnectedAudioPaused: "Connection lost — audio paused until reconnected.",
  chatHeading: "Room notes",
  chatPlaceholder: "Write a short message…",
  chatSend: "Send",
  noChatYet: "No messages yet.",
  sharingHeading: "Response sharing & room band",
  evsShareLabel: "Who sees your EVS score",
  scopeNoneLabel: "Private (nobody)",
  scopeNoneHint: "Kept only for you — excluded from the room average and hidden from everyone else.",
  scopeAggregateLabel: "Room average only",
  scopeAggregateHint: "Counted only towards the rounded room band; nobody sees your individual value.",
  scopeHostLabel: "Host only",
  scopeHostHint: "Visible to you and the room host, and included in the rounded room band.",
  scopeRoomLabel: "Whole room",
  scopeRoomHint: "Visible to every seated member in this room and included in the rounded room band.",
  biometricChoiceNotice: "Sharing an EVS score requires the biometric processing choice in Privacy settings.",
  privacyLinkLabel: "Open Privacy settings",
  roomBandLabel: "Room EVS band",
  roomSyncBandLabel: "Room synchrony",
  roomSyncBandHint: "Synchrony appears after about 3–4 minutes of shared scores (0.1 steps, −1 to +1).",
  roomBandHidden: "Not shown yet (needs at least 3 sharers, one full 30 s tick after changes, and at least 2 hidden scores if any are private).",
  roomBandPolicyNote: "Rounded to 5-point bands at most once every 30 seconds; drops immediately if a sharer leaves or turns sharing off.",
  evsScoreBadge: "EVS",
  selfReportHeading: "How you feel & check-in",
  selfReportShareLabel: "Who sees your calm, alert and note",
  selfReportPolicyNote: "Separate from EVS and requires no biometric choice. Averages appear in 0.5-point bands from 3+ sharers.",
  calmLabel: "Calm (1–5)",
  alertLabel: "Alert (1–5)",
  calmShortLabel: "Calm",
  alertShortLabel: "Alert",
  roomCalmBandLabel: "Room calm band",
  roomAlertBandLabel: "Room alert band",
  checkInHeading: "Session check-in",
  checkInNoteLabel: "Short note (optional, max 280 characters)",
  checkInNotePlaceholder: "How did the session feel?",
  checkInNotePrivacyHint: "Notes are visible only to you and — if you share with host or room — the host. Other members never see your note.",
  checkInSaveButton: "Save check-in",
  checkInSavedNotice: "Check-in saved.",
  hostResponsesHeading: "Host responses overview",
  hostResponsesHint: "Shows only individual scores, feelings and notes that participants explicitly shared with the host or room, alongside the released room bands.",
  hostResponsesRefresh: "Refresh responses",
  hostResponsesRefreshing: "Refreshing…",
  hostResponsesEmpty: "No seated participants yet.",
  hostResponsesNoteLabel: "Check-in note",
  hostResponsesError: "Could not load host responses right now.",
  adaptHeading: "Adapt room",
  adaptHint: "Changing intensity keeps playback running smoothly within each listener's own volume. Switching protocol restarts after the countdown lead.",
  adaptProtocolLabel: "Switch protocol",
  adaptIntensityLabel: "Room intensity (0.5–1.5×)",
  adaptApplyButton: "Apply adaptation",
  roomIntensityLabel: "Room intensity",
  deleteRoomButton: "Delete room",
  deleteRoomConfirmButton: "Delete for everyone — this cannot be undone",
  removeSeatButton: "Remove my seat",
  removeSeatConfirmButton: "Remove my seat — this cannot be undone",
  cancelActionButton: "Cancel",
  pastRoomsHeading: "Past collective sessions",
  pastRoomsHint: "Ended rooms stay until the host deletes them. Participants can remove their own seat at any time.",
  noPastRooms: "No ended collective rooms yet.",
  membersCountLabel: "members",
  yourSeatLabel: "Your seat",
  roomDeletedNotice: "This room was deleted by its host.",
  genericError: "Could not complete that room action. Please try again.",
};

const sk: TogetherMessages = {
  title: "Spoločné sedenie",
  intro: "Spustite synchronizované počúvanie pre dvoch až desiatich účastníkov na spoločných hodinách.",
  privacyNotice: "Odpovede zostávajú predvolene súkromné. Tvoje EVS skóre nikto nevidí, kým si nižšie nezvolíš zdieľanie; priemer miestnosti sa zobrazuje až od troch zdieľajúcich v zaokrúhlených 5-bodových pásmach na 30-sekundovom tiku.",
  checking: "Overujem účet…",
  signIn: "Prihlás sa pre spoločné sedenie",
  soloSessionLink: "Späť na samostatné sedenie",
  createHeading: "Vytvoriť miestnosť",
  displayNameLabel: "Tvoje meno v miestnosti",
  protocolLabel: "Protokol",
  loadingProtocols: "Načítavam protokoly…",
  capacityLabel: "Účastníci (2–10)",
  visibilityLabel: "Kto vidí túto miestnosť",
  visibilityInvite: "Iba pozvánka alebo kód",
  visibilityFriends: "Viditeľná pre priateľov",
  createButton: "Vytvoriť miestnosť",
  creatingButton: "Vytváram miestnosť…",
  joinByCodeHeading: "Pripojiť sa kódom",
  joinCodeLabel: "Šesťznakový kód miestnosti",
  joinCodePlaceholder: "napr. K7XQ2M",
  joinButton: "Pripojiť sa",
  invitationsHeading: "Tvoje pozvánky",
  noInvitations: "Nemáš žiadne čakajúce pozvánky.",
  joinInvitationButton: "Pripojiť sa",
  friendsRoomsHeading: "Otvorené miestnosti priateľov",
  noFriendsRooms: "Žiadny priateľ teraz nemá otvorenú miestnosť.",
  seatsLeftLabel: "voľných miest",
  refreshLobby: "Obnoviť zoznamy",
  hostJoinCodeLabel: "Kód miestnosti (iba pre hostiteľa)",
  copyCode: "Kopírovať kód",
  codeCopied: "Skopírované",
  inviteFriendHeading: "Pozvať priateľa",
  inviteFriendLabel: "Priateľ",
  noFriendsYet: "Zatiaľ nemáš potvrdených priateľov. Namiesto toho zdieľaj kód miestnosti.",
  inviteButton: "Poslať pozvánku",
  invitationSent: "Pozvánka odoslaná",
  leadSecondsLabel: "Odpočet pred štartom (sekundy)",
  startButton: "Spustiť spolu",
  pauseButton: "Pozastaviť",
  resumeButton: "Pokračovať",
  endButton: "Ukončiť miestnosť",
  leaveButton: "Opustiť miestnosť",
  backToLobby: "Späť do lobby",
  participantsHeading: "V miestnosti",
  hostBadge: "Hostiteľ",
  youBadge: "Ty",
  audioHeading: "Synchronizované audio",
  preparingAudio: "Pripravujem prúd protokolu…",
  unlockAudioButton: "Zapnúť synchronizované audio",
  audioSynced: "Audio je synchronizované s hodinami miestnosti",
  startingIn: "Začíname o",
  clockSyncLabel: "Odchýlka hodín",
  statusWaiting: "Čakanie v lobby",
  statusCountdown: "Odpočet",
  statusPlaying: "Prehráva sa",
  statusPaused: "Pozastavené",
  statusEnded: "Ukončené",
  hostLeftNotice: "Hostiteľ odišiel a miestnosť ukončil.",
  wsConnecting: "Pripájam sa…",
  wsConnected: "Pripojené",
  wsReconnecting: "Pripájam sa znova…",
  wsDisconnected: "Odpojené",
  reconnectButton: "Pripojiť znova",
  disconnectedAudioPaused: "Spojenie prerušené — audio je pozastavené do opätovného pripojenia.",
  chatHeading: "Správy v miestnosti",
  chatPlaceholder: "Napíš krátku správu…",
  chatSend: "Poslať",
  noChatYet: "Zatiaľ žiadne správy.",
  sharingHeading: "Zdieľanie odpovedí a pásmo miestnosti",
  evsShareLabel: "Kto vidí tvoje EVS skóre",
  scopeNoneLabel: "Súkromné (nikto)",
  scopeNoneHint: "Zostáva iba pre teba — nevstupuje do priemeru miestnosti a nikto iný ho nevidí.",
  scopeAggregateLabel: "Iba priemer miestnosti",
  scopeAggregateHint: "Započítava sa iba do zaokrúhleného pásma miestnosti; tvoju vlastnú hodnotu nikto nevidí.",
  scopeHostLabel: "Iba hostiteľ",
  scopeHostHint: "Vidíš ho ty a hostiteľ miestnosti a vstupuje do zaokrúhleného pásma miestnosti.",
  scopeRoomLabel: "Celá miestnosť",
  scopeRoomHint: "Vidí ho každý pripojený účastník miestnosti a vstupuje do zaokrúhleného pásma miestnosti.",
  biometricChoiceNotice: "Zdieľanie EVS skóre vyžaduje zapnutý súhlas na biometrické spracovanie v nastaveniach súkromia.",
  privacyLinkLabel: "Otvoriť nastavenia súkromia",
  roomBandLabel: "EVS pásmo miestnosti",
  roomSyncBandLabel: "Synchronizácia miestnosti",
  roomSyncBandHint: "Synchronizácia sa zobrazí približne po 3–4 minútach zdieľaných skóre (kroky 0,1 od −1 do +1).",
  roomBandHidden: "Zatiaľ nezobrazené (vyžaduje aspoň 3 zdieľajúcich, jeden celý 30 s tik po zmene a ochranu proti odčítaniu).",
  roomBandPolicyNote: "Zaokrúhlené na 5-bodové pásma najviac raz za 30 sekúnd; okamžite zmizne, ak zdieľajúci odíde alebo vypne zdieľanie.",
  evsScoreBadge: "EVS",
  selfReportHeading: "Ako sa cítiš a check-in",
  selfReportShareLabel: "Kto vidí tvoj pokoj, bdelosť a poznámku",
  selfReportPolicyNote: "Oddelené od EVS bez potreby biometrického súhlasu. Priemery sa zobrazujú v 0,5-bodových pásmach od 3 zdieľajúcich.",
  calmLabel: "Pokoj (1–5)",
  alertLabel: "Bdelosť (1–5)",
  calmShortLabel: "Pokoj",
  alertShortLabel: "Bdelosť",
  roomCalmBandLabel: "Pásmo pokoja",
  roomAlertBandLabel: "Pásmo bdelosti",
  checkInHeading: "Check-in sedenia",
  checkInNoteLabel: "Krátka poznámka (voliteľná, max 280 znakov)",
  checkInNotePlaceholder: "Aký bol tvoj pocit zo sedenia?",
  checkInNotePrivacyHint: "Poznámku vidíš iba ty a — ak zdieľaš s hostiteľom alebo miestnosťou — hostiteľ. Ostatní členovia poznámku nikdy nevidia.",
  checkInSaveButton: "Uložiť check-in",
  checkInSavedNotice: "Check-in uložený.",
  hostResponsesHeading: "Prehľad odpovedí pre hostiteľa",
  hostResponsesHint: "Zobrazuje iba jednotlivé skóre, pocity a poznámky, ktoré účastníci výslovne zdieľajú s hostiteľom alebo miestnosťou, spolu s uvoľnenými pásmami.",
  hostResponsesRefresh: "Obnoviť odpovede",
  hostResponsesRefreshing: "Obnovujem…",
  hostResponsesEmpty: "Zatiaľ žiadni účastníci.",
  hostResponsesNoteLabel: "Poznámka z check-inu",
  hostResponsesError: "Prehľad odpovedí sa teraz nepodarilo načítať.",
  adaptHeading: "Prispôsobiť miestnosť",
  adaptHint: "Zmena intenzity zachová plynulé prehrávanie v rámci hlasitosti každého poslucháča. Zmena protokolu spustí odpočet od začiatku.",
  adaptProtocolLabel: "Zmeniť protokol",
  adaptIntensityLabel: "Intenzita miestnosti (0,5–1,5×)",
  adaptApplyButton: "Použiť zmenu",
  roomIntensityLabel: "Intenzita miestnosti",
  deleteRoomButton: "Vymazať miestnosť",
  deleteRoomConfirmButton: "Vymazať pre všetkých — nedá sa vrátiť späť",
  removeSeatButton: "Odstrániť moje miesto",
  removeSeatConfirmButton: "Odstrániť moje miesto — nedá sa vrátiť späť",
  cancelActionButton: "Zrušiť",
  pastRoomsHeading: "Minulé spoločné sedenia",
  pastRoomsHint: "Ukončené miestnosti zostávajú, kým ich hostiteľ nevymaže. Účastníci môžu kedykoľvek odstrániť vlastné miesto.",
  noPastRooms: "Zatiaľ žiadne ukončené spoločné miestnosti.",
  membersCountLabel: "účastníkov",
  yourSeatLabel: "Tvoje miesto",
  roomDeletedNotice: "Hostiteľ túto miestnosť vymazal.",
  genericError: "Akciu v miestnosti sa nepodarilo dokončiť. Skús to znova.",
};

/**
 * Return Slovak messages when `language` is `"sk"`, otherwise English.
 *
 * @param language Active interface language code.
 * @returns Complete message dictionary for `/session/together`.
 */
export function togetherMessages(language: string): TogetherMessages {
  return language === "sk" ? sk : en;
}
