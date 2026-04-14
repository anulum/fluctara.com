// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Playwright Configuration
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const repoDir = path.dirname(fileURLToPath(import.meta.url));
const backendCwd = process.env.FLUCTARA_BACKEND_CWD ?? path.resolve(repoDir, '../FLUCTARA');
const backendCommand = process.env.FLUCTARA_BACKEND_COMMAND
	?? (process.platform === 'win32' ? '.\\.venv\\Scripts\\fluctara.exe serve' : './.venv/bin/fluctara serve');
const backendAuthSecret = process.env.FLUCTARA_AUTH_SECRET ?? 'fluctara-playwright-secret';
const backendEnv = {
	...process.env,
	FLUCTARA_DEV_MODE: process.env.FLUCTARA_DEV_MODE ?? '1',
	FLUCTARA_AUTH_SECRET: backendAuthSecret
};

export default defineConfig({
	testDir: './e2e',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	workers: process.env.CI ? 1 : 4,
	reporter: 'list',
	use: {
		baseURL: 'http://localhost:5173',
		trace: 'on-first-retry'
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] }
		}
	],
	webServer: [
		{
			command: backendCommand,
			cwd: backendCwd,
			env: backendEnv,
			url: 'http://localhost:8000/health',
			reuseExistingServer: !process.env.CI,
			timeout: 30000
		},
		{
			command: 'npm run preview:e2e',
			url: 'http://localhost:5173',
			reuseExistingServer: !process.env.CI,
			timeout: 90000
		}
	]
});
