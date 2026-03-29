// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Group Session Store

export interface GroupParticipant {
	user_id: string;
	display_name: string;
	evs_score: number;
}

export interface ChatMessage {
	user_id: string;
	text: string;
}

type RoomStatus = 'idle' | 'waiting' | 'active' | 'ended';

let room_id = $state('');
let status = $state<RoomStatus>('idle');
let participants = $state<GroupParticipant[]>([]);
let group_avg = $state(0);
let chat = $state<ChatMessage[]>([]);
let is_host = $state(false);

export const groupSession = {
	get room_id() { return room_id; },
	get status() { return status; },
	get participants() { return participants; },
	get group_avg() { return group_avg; },
	get chat() { return chat; },
	get is_host() { return is_host; },

	setRoom(id: string, host: boolean) {
		room_id = id;
		is_host = host;
		status = 'waiting';
	},

	setStatus(s: RoomStatus) { status = s; },

	addParticipant(p: GroupParticipant) {
		if (!participants.some((x) => x.user_id === p.user_id)) {
			participants = [...participants, p];
		}
	},

	removeParticipant(userId: string) {
		participants = participants.filter((p) => p.user_id !== userId);
	},

	updateEvs(userId: string, score: number, avg: number) {
		participants = participants.map((p) =>
			p.user_id === userId ? { ...p, evs_score: score } : p
		);
		group_avg = avg;
	},

	syncParticipants(list: GroupParticipant[], avg: number) {
		participants = list;
		group_avg = avg;
	},

	addChat(msg: ChatMessage) {
		chat = [...chat, msg];
	},

	reset() {
		room_id = '';
		status = 'idle';
		participants = [];
		group_avg = 0;
		chat = [];
		is_host = false;
	}
};
