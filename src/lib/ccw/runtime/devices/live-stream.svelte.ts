// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared devices live stream lease helper

import { devicesRuntime } from './devices-runtime.svelte';

export async function attachDevicesLiveStream(): Promise<() => void> {
	await devicesRuntime.bootstrap();
	devicesRuntime.connectStream();

	let released = false;
	return () => {
		if (released) return;
		released = true;
		devicesRuntime.disconnectStream();
	};
}
