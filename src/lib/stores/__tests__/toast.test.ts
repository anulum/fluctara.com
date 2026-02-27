import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('toast store', () => {
	let toasts: typeof import('../toast.svelte')['toasts'];
	let addToast: typeof import('../toast.svelte')['addToast'];
	let dismissToast: typeof import('../toast.svelte')['dismissToast'];

	beforeEach(async () => {
		vi.useFakeTimers();
		const mod = await import('../toast.svelte');
		toasts = mod.toasts;
		addToast = mod.addToast;
		dismissToast = mod.dismissToast;
		// Clear any leftover toasts
		for (const t of [...toasts.items]) {
			dismissToast(t.id);
		}
	});

	it('addToast appends a toast', () => {
		addToast('Hello', 'info');
		expect(toasts.items.length).toBe(1);
		expect(toasts.items[0].message).toBe('Hello');
		expect(toasts.items[0].type).toBe('info');
	});

	it('auto-dismisses via setTimeout', () => {
		addToast('Temp', 'success', 2000);
		expect(toasts.items.length).toBe(1);

		vi.advanceTimersByTime(2000);
		expect(toasts.items.length).toBe(0);
	});

	it('dismissToast removes by id', () => {
		addToast('A', 'info');
		addToast('B', 'error');
		const idB = toasts.items[1].id;
		dismissToast(idB);

		expect(toasts.items.length).toBe(1);
		expect(toasts.items[0].message).toBe('A');
	});

	it('generates unique ids', () => {
		addToast('X', 'info');
		addToast('Y', 'warning');
		const ids = toasts.items.map(t => t.id);
		expect(new Set(ids).size).toBe(2);
	});
});
