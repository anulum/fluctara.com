// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Local Chakra Catalogue
//
// Client-side fallback for /api/v1/atlas/chakras. Keeps the chakra
// surface functional when the server is offline. Frequencies are the
// commonly-cited solfeggio mappings; SCPN layer assignments match the
// 15+1 layer model used elsewhere in the ecosystem.

export interface ChakraEntry {
	id: string;
	sanskrit: string;
	english: string;
	location: string;
	element: string;
	color: string;
	frequencyHz: number;
	scpnLayers: number[];
	description: string;
}

export const CHAKRAS: ChakraEntry[] = [
	{
		id: 'muladhara',
		sanskrit: 'Muladhara',
		english: 'Root',
		location: 'Base of spine',
		element: 'Earth',
		color: '#c62828',
		frequencyHz: 396,
		scpnLayers: [1],
		description: 'Stability, survival, grounding.'
	},
	{
		id: 'svadhisthana',
		sanskrit: 'Svadhisthana',
		english: 'Sacral',
		location: 'Lower abdomen',
		element: 'Water',
		color: '#ef6c00',
		frequencyHz: 417,
		scpnLayers: [2, 3],
		description: 'Creativity, desire, flow.'
	},
	{
		id: 'manipura',
		sanskrit: 'Manipura',
		english: 'Solar plexus',
		location: 'Upper abdomen',
		element: 'Fire',
		color: '#fdd835',
		frequencyHz: 528,
		scpnLayers: [4, 5],
		description: 'Personal power, will, agency.'
	},
	{
		id: 'anahata',
		sanskrit: 'Anahata',
		english: 'Heart',
		location: 'Centre of chest',
		element: 'Air',
		color: '#2e7d32',
		frequencyHz: 639,
		scpnLayers: [6, 7],
		description: 'Love, compassion, coherence.'
	},
	{
		id: 'vishuddha',
		sanskrit: 'Vishuddha',
		english: 'Throat',
		location: 'Throat',
		element: 'Ether',
		color: '#1976d2',
		frequencyHz: 741,
		scpnLayers: [8, 9],
		description: 'Expression, truth, clarity.'
	},
	{
		id: 'ajna',
		sanskrit: 'Ajna',
		english: 'Third eye',
		location: 'Between eyebrows',
		element: 'Light',
		color: '#5e35b1',
		frequencyHz: 852,
		scpnLayers: [10, 11],
		description: 'Intuition, insight, perception.'
	},
	{
		id: 'sahasrara',
		sanskrit: 'Sahasrara',
		english: 'Crown',
		location: 'Top of head',
		element: 'Thought',
		color: '#7e57c2',
		frequencyHz: 963,
		scpnLayers: [12, 13, 14, 15],
		description: 'Awareness, unity, transcendence.'
	}
];

export function getChakra(id: string): ChakraEntry | null {
	return CHAKRAS.find((c) => c.id === id) ?? null;
}
