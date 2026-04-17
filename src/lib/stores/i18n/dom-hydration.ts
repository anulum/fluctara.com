// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — i18n DOM Hydration
//
// Walks a DOM subtree and applies translations to elements carrying
// `data-i18n` / `data-i18n-placeholder` / `data-i18n-title` / `data-i18n-aria`
// attributes. Used from Svelte pages that embed raw HTML fragments plus by
// the bootstrap path to cover server-rendered markup before Svelte hydrates.

export type Translator = (key: string, opts?: Record<string, unknown>) => string;

export function translatePage(t: Translator, root: ParentNode | Document = document): void {
	if (typeof document === 'undefined') return;

	root.querySelectorAll('[data-i18n]').forEach((el) => {
		const key = el.getAttribute('data-i18n');
		if (!key) return;
		const rawOpts = el.getAttribute('data-i18n-options');
		let opts: Record<string, unknown> = {};
		if (rawOpts) {
			try {
				opts = JSON.parse(rawOpts);
			} catch {
				// Leave the element untouched when the options payload is malformed.
			}
		}
		el.textContent = t(key, opts);
	});

	root.querySelectorAll<HTMLElement>('[data-i18n-placeholder]').forEach((el) => {
		const key = el.getAttribute('data-i18n-placeholder');
		if (key) (el as HTMLInputElement).placeholder = t(key);
	});

	root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
		const key = el.getAttribute('data-i18n-title');
		if (key) el.title = t(key);
	});

	root.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
		const key = el.getAttribute('data-i18n-aria');
		if (key) el.setAttribute('aria-label', t(key));
	});
}
