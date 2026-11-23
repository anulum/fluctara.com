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
  /** Privacy boundary notice: listening rooms send no body or biometric data. */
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
  /** Generic fallback error when an operation fails. */
  genericError: string;
}

const en: TogetherMessages = {
  title: "Listen together",
  intro: "Start a synchronised listening room for two to ten people on a shared clock.",
  privacyNotice: "This room shares only presence, playback timing and optional chat. No body or sensor readings are collected or sent.",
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
  genericError: "Could not complete that room action. Please try again.",
};

const sk: TogetherMessages = {
  title: "Spoločné sedenie",
  intro: "Spustite synchronizované počúvanie pre dvoch až desiatich účastníkov na spoločných hodinách.",
  privacyNotice: "Táto miestnosť zdieľa iba prítomnosť, časovanie prehrávania a voliteľný chat. Žiadne telesné ani senzorové údaje sa nezbierajú ani neodosielajú.",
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
