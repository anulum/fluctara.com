// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Transit Harmony (pure)
//
// Folds a heterogeneous transit array into a classified, scored
// digest. Used by /app/cgp to turn a raw REST payload into a
// score-at-a-glance panel without waiting for a server round-trip.

import type {
	AspectClass,
	ClassifiedTransit,
	HarmonyDigest,
	PlanetCount,
	TransitRecord
} from './types';
import { ASPECT_CLASSIFICATION, HARMONY_BAND_THRESHOLDS } from './types';

function classifyAspect(aspect: string | undefined): AspectClass {
	if (!aspect) return 'neutral';
	const key = aspect.toLowerCase().trim();
	return ASPECT_CLASSIFICATION[key] ?? 'neutral';
}

function strengthOf(t: TransitRecord): number {
	if (typeof t.strength === 'number' && Number.isFinite(t.strength)) {
		return Math.max(0, Math.min(1, t.strength));
	}
	// Orb → strength inverse: tighter orb (closer to 0°) = stronger.
	// Typical max orb is 8°; anything beyond counts as zero strength.
	if (typeof t.orb === 'number' && Number.isFinite(t.orb)) {
		const absOrb = Math.abs(t.orb);
		if (absOrb >= 8) return 0;
		return 1 - absOrb / 8;
	}
	return 0.5;
}

/**
 * Normalise + classify one transit. Returns null when the record is
 * so malformed that no planet can be named.
 */
export function classifyTransit(
	raw: TransitRecord,
	index: number
): ClassifiedTransit | null {
	const planet1 = raw.planet1 ?? raw.planet;
	if (!planet1) return null;
	const aspect = raw.aspect ?? raw.transitType ?? 'conjunction';
	return {
		id: raw.id ?? `transit-${index}`,
		planet1,
		planet2: raw.planet2,
		aspect,
		class: classifyAspect(aspect),
		orb: raw.orb,
		strength: strengthOf(raw),
		recommendedProtocol: raw.recommendedProtocol
	};
}

function bandForHarmony(harmonyScore: number): HarmonyDigest['suggestedBand'] {
	if (harmonyScore >= HARMONY_BAND_THRESHOLDS.alpha) {
		return { lowHz: 8, highHz: 12, label: 'alpha' };
	}
	if (harmonyScore >= HARMONY_BAND_THRESHOLDS.theta) {
		return { lowHz: 4, highHz: 8, label: 'theta' };
	}
	return { lowHz: 12, highHz: 30, label: 'beta / focus' };
}

/**
 * Build a digest from a raw transit feed. `harmonyScore` weights each
 * transit by its strength so a tight conjunction outweighs a loose
 * sextile even when the sextile is technically more harmonious.
 */
export function buildHarmonyDigest(
	transits: ReadonlyArray<TransitRecord>
): HarmonyDigest {
	const classified: ClassifiedTransit[] = [];
	transits.forEach((t, i) => {
		const c = classifyTransit(t, i);
		if (c) classified.push(c);
	});
	const total = classified.length;
	let harmoniousCount = 0;
	let tenseCount = 0;
	let neutralCount = 0;
	let weightedHarmony = 0;
	let weightedTotal = 0;
	const planetMap = new Map<string, { harmonious: number; tense: number; count: number }>();
	let strongest: ClassifiedTransit | undefined;

	for (const c of classified) {
		if (c.class === 'harmonious') harmoniousCount += 1;
		else if (c.class === 'tense') tenseCount += 1;
		else neutralCount += 1;

		const weight = c.strength;
		weightedTotal += weight;
		if (c.class === 'harmonious') weightedHarmony += weight;
		else if (c.class === 'neutral') weightedHarmony += weight * 0.5;

		for (const planet of [c.planet1, c.planet2]) {
			if (!planet) continue;
			const bucket = planetMap.get(planet) ?? { harmonious: 0, tense: 0, count: 0 };
			bucket.count += 1;
			if (c.class === 'harmonious') bucket.harmonious += 1;
			else if (c.class === 'tense') bucket.tense += 1;
			planetMap.set(planet, bucket);
		}

		if (!strongest || c.strength > strongest.strength) strongest = c;
	}

	const harmonyScore = weightedTotal > 0 ? (weightedHarmony / weightedTotal) * 100 : 0;

	const byPlanet: PlanetCount[] = Array.from(planetMap.entries())
		.map(([planet, v]) => ({
			planet,
			occurrences: v.count,
			harmoniousCount: v.harmonious,
			tenseCount: v.tense
		}))
		.sort((a, b) => b.occurrences - a.occurrences || a.planet.localeCompare(b.planet));

	return {
		total,
		harmoniousCount,
		tenseCount,
		neutralCount,
		harmonyScore,
		byPlanet,
		strongest,
		suggestedBand: bandForHarmony(harmonyScore)
	};
}

/**
 * Convert a raw server envelope into the canonical TransitRecord so
 * the digest can consume it safely. Accepts both the
 * `recommended_protocol`/`planet1` snake-case shape and an already
 * camelCased variant.
 */
export function normaliseTransit(raw: Record<string, unknown>): TransitRecord {
	return {
		id: typeof raw.id === 'string' ? raw.id : undefined,
		planet1: typeof raw.planet1 === 'string' ? raw.planet1 : undefined,
		planet2: typeof raw.planet2 === 'string' ? raw.planet2 : undefined,
		planet: typeof raw.planet === 'string' ? raw.planet : undefined,
		aspect: typeof raw.aspect === 'string' ? raw.aspect : undefined,
		transitType:
			typeof raw.transitType === 'string'
				? raw.transitType
				: typeof raw.transit_type === 'string'
					? raw.transit_type
					: undefined,
		orb: typeof raw.orb === 'number' ? raw.orb : undefined,
		strength: typeof raw.strength === 'number' ? raw.strength : undefined,
		recommendedProtocol:
			typeof raw.recommendedProtocol === 'string'
				? raw.recommendedProtocol
				: typeof raw.recommended_protocol === 'string'
					? raw.recommended_protocol
					: undefined,
		harmony: typeof raw.harmony === 'number' ? raw.harmony : undefined,
		tension: typeof raw.tension === 'number' ? raw.tension : undefined
	};
}
