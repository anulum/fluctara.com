// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Toast Store
export type ToastType = 'info' | 'success' | 'error' | 'warning';

interface Toast {
	id: number;
	type: ToastType;
	message: string;
}

let nextId = 0;
let items = $state<Toast[]>([]);

export const toasts = {
	get items() { return items; }
};

export function addToast(message: string, type: ToastType = 'info', duration = 4000) {
	const id = nextId++;
	items = [...items, { id, type, message }];
	setTimeout(() => dismissToast(id), duration);
}

export function dismissToast(id: number) {
	items = items.filter(t => t.id !== id);
}
