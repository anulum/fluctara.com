// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Vite Configuration
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
	const isVitest = mode === 'test';

	return {
		plugins: [sveltekit()],
		resolve: isVitest
			? {
					conditions: ['browser', 'module', 'development']
				}
			: undefined,
		build: {
			rollupOptions: {
				external: ['/wasm/fluctara_wasm.js']
			}
		},
		test: {
			include: ['src/**/*.test.ts'],
			environment: 'jsdom',
			setupFiles: ['src/test/setup.ts'],
			testTimeout: 10000,
			alias: {
				'$lib': '/src/lib',
				'$app/navigation': '/src/test/mocks/app.ts',
				'$app/environment': '/src/test/mocks/app.ts'
			}
		}
	};
});
