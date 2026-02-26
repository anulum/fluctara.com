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
