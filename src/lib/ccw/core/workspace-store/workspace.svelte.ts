// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CCW Workspace Store
import { deriveWorkspaceMode, type WorkspaceModeId } from '$lib/ccw/core/navigation/model';

let mode = $state<WorkspaceModeId>('operator');
let paletteOpen = $state(false);
let mobileNavOpen = $state(false);

export const workspace = {
	get mode() { return mode; },
	get paletteOpen() { return paletteOpen; },
	get mobileNavOpen() { return mobileNavOpen; },

	sync(pathname: string) {
		mode = deriveWorkspaceMode(pathname);
	},

	setMode(next: WorkspaceModeId) {
		mode = next;
	},

	openPalette() {
		paletteOpen = true;
	},

	closePalette() {
		paletteOpen = false;
	},

	togglePalette() {
		paletteOpen = !paletteOpen;
	},

	openMobileNav() {
		mobileNavOpen = true;
	},

	closeMobileNav() {
		mobileNavOpen = false;
	},

	toggleMobileNav() {
		mobileNavOpen = !mobileNavOpen;
	}
};
