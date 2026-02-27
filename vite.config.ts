import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [sveltekit()],
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'jsdom',
		setupFiles: ['src/test/setup.ts'],
		alias: {
			'$lib': '/src/lib',
			'$app/navigation': '/src/test/mocks/app.ts',
			'$app/environment': '/src/test/mocks/app.ts'
		}
	}
});
