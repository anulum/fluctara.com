// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Interactive WebGL volume and projected sensory pathways
import { API_BASE } from '../../lib/config';

const hashes = {
	nerves: 'JpcyOmiD2bzFG/JHuPwz22PbjxrJ/4k4LISYkx2tm+M=',
	limbs: 'UrDKg//MtTf09Oe/6+5vqWzauLglTLplET3M9h+3HsE=',
	peripheral: 'x9rU7uhwx5+geUIdrPrMiXD83pBimfx1bTchME28bQg=',
	male: '2mQMWRddzptBNb3c4xGVAdzruoKw4xOInk6DcWLA2Qk=',
	female: 'baDrIiK4Y4y7eHpRYPM/qITNqhMOijrGphrOfqQSvXE=',
	body: '+BP6eOM0BkXipWC2eWbnwmv3WO+yOxCz5qxTy5rsj88=',
	thorax: 'XpabKG5MVLAMwV4VhCVyZA84N+tVxeRSYxKakPraCTs=',
	head: 'TcgNBoe4lFyQnh7F9eD6AoqbVqKq2wk09gNBlB8N26k=',
};

/** Check the metadata and geometry together, including when replaying offline. */
async function checked(response, name) {
	if (!response?.ok) return null;
	const data = new Uint8Array(await response.arrayBuffer());
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
	return btoa(String.fromCharCode(...digest)) === hashes[name] ? data : null;
}

/** A single replaceable public entry per pack. Private API traffic never enters this cache. */
export async function loadPack(name) {
	const url = API_BASE + '/api/v1/catalogue/anatomy/' + name;
	/** @type {Cache | undefined} */
	let cache;
	let data;
	try {
		cache = await caches.open('fluctara-anatomy-v1');
		data = await checked(await cache.match(url), name);
	} catch {
		/* Private browsing can disable storage. */
	}
	if (!data) {
		const response = await fetch(url + '?v=' + encodeURIComponent(hashes[name]), {
			credentials: 'omit',
			signal: AbortSignal.timeout(20000),
		});
		data = await checked(response, name);
		if (!data) throw new Error('Atlas unavailable');
		await cache?.put(url, new Response(data)).catch(() => {
			/* Quota is optional. */
		});
	}
	const end = data.indexOf(10);
	return {
		/** Layer descriptors decoded from the verified pack header. */
		layers: JSON.parse(new TextDecoder().decode(data.subarray(0, end))).layers,
		/** Packed geometry following the header newline. */
		bytes: data.subarray(end + 1),
	};
}
