// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — i18n Plural Rule Tests

import { describe, expect, it } from 'vitest';
import {
	interpolate,
	LANGUAGE_FAMILY,
	pickPlural,
	PLURAL_FAMILIES
} from '../plural-rules';

describe('PLURAL_FAMILIES — default (Germanic / Romance)', () => {
	const f = PLURAL_FAMILIES.default;

	it('returns "one" only for exactly 1', () => {
		expect(f(1)).toBe('one');
	});

	it('returns "other" for 0, 2, 10, 100', () => {
		expect(f(0)).toBe('other');
		expect(f(2)).toBe('other');
		expect(f(10)).toBe('other');
		expect(f(100)).toBe('other');
	});
});

describe('PLURAL_FAMILIES — slavic (RU/PL/UK/CS/SK)', () => {
	const f = PLURAL_FAMILIES.slavic;

	it('returns "one" for 1', () => {
		expect(f(1)).toBe('one');
	});

	it('returns "few" for 2, 3, 4', () => {
		expect(f(2)).toBe('few');
		expect(f(3)).toBe('few');
		expect(f(4)).toBe('few');
	});

	it('returns "other" for 0, 5, 10, 21', () => {
		expect(f(0)).toBe('other');
		expect(f(5)).toBe('other');
		expect(f(10)).toBe('other');
		expect(f(21)).toBe('other');
	});
});

describe('PLURAL_FAMILIES — arabic (AR/HE/FA/UR)', () => {
	const f = PLURAL_FAMILIES.arabic;

	it('returns "zero" only for 0', () => {
		expect(f(0)).toBe('zero');
	});

	it('returns "one" for 1, "two" for 2', () => {
		expect(f(1)).toBe('one');
		expect(f(2)).toBe('two');
	});

	it('returns "few" for 3–10 inclusive', () => {
		for (let n = 3; n <= 10; n++) {
			expect(f(n)).toBe('few');
		}
	});

	it('returns "other" for 11, 50, 100', () => {
		expect(f(11)).toBe('other');
		expect(f(50)).toBe('other');
		expect(f(100)).toBe('other');
	});
});

describe('PLURAL_FAMILIES — eastAsian (JA/ZH/ZH-TW/KO)', () => {
	const f = PLURAL_FAMILIES.eastAsian;

	it('always returns "other" regardless of count', () => {
		expect(f(0)).toBe('other');
		expect(f(1)).toBe('other');
		expect(f(2)).toBe('other');
		expect(f(99)).toBe('other');
	});
});

describe('LANGUAGE_FAMILY mapping', () => {
	it('groups Germanic / Romance languages under default', () => {
		for (const code of ['en', 'es', 'fr', 'de', 'it', 'pt', 'nl']) {
			expect(LANGUAGE_FAMILY[code]).toBe('default');
		}
	});

	it('groups Slavic languages under slavic', () => {
		for (const code of ['ru', 'pl', 'uk', 'cs', 'sk']) {
			expect(LANGUAGE_FAMILY[code]).toBe('slavic');
		}
	});

	it('groups RTL Semitic/Iranian languages under arabic', () => {
		for (const code of ['ar', 'he', 'fa', 'ur']) {
			expect(LANGUAGE_FAMILY[code]).toBe('arabic');
		}
	});

	it('groups East Asian languages under eastAsian', () => {
		for (const code of ['ja', 'zh', 'zh-TW', 'ko']) {
			expect(LANGUAGE_FAMILY[code]).toBe('eastAsian');
		}
	});
});

describe('pickPlural', () => {
	const bucket = { one: 'single', few: 'pair', other: 'many' };

	it('selects "one" for Slavic languages at count=1', () => {
		expect(pickPlural(bucket, 1, 'sk')).toBe('single');
	});

	it('selects "few" for Slavic languages at counts 2-4', () => {
		expect(pickPlural(bucket, 3, 'ru')).toBe('pair');
	});

	it('selects "other" for Slavic languages at count=10', () => {
		expect(pickPlural(bucket, 10, 'pl')).toBe('many');
	});

	it('falls back to "default" family for unknown locale', () => {
		expect(pickPlural(bucket, 1, 'xx')).toBe('single');
		expect(pickPlural(bucket, 5, 'xx')).toBe('many');
	});

	it('falls back to "other" when target form is missing', () => {
		const thin = { one: 'uno', other: 'many' };
		expect(pickPlural(thin, 3, 'ru')).toBe('many'); // slavic few → missing → other
	});

	it('falls back to "one" when both target and "other" are missing', () => {
		const onlyOne = { one: 'solo' };
		expect(pickPlural(onlyOne, 3, 'en')).toBe('solo');
	});

	it('falls back to any string value when none of the canonical keys exist', () => {
		const weird = { custom: 'x' };
		expect(pickPlural(weird, 1, 'en')).toBe('x');
	});

	it('returns undefined when bucket contains no strings', () => {
		const empty = { count: 5, meta: { a: 1 } };
		expect(pickPlural(empty as unknown as Record<string, unknown>, 1, 'en')).toBeUndefined();
	});
});

describe('interpolate', () => {
	it('substitutes {{var}} tokens from a values map', () => {
		expect(interpolate('Hello, {{name}}!', { name: 'Alice' })).toBe('Hello, Alice!');
	});

	it('leaves unmatched tokens verbatim', () => {
		expect(interpolate('{{foo}} / {{bar}}', { foo: 'A' })).toBe('A / {{bar}}');
	});

	it('stringifies non-string values', () => {
		expect(interpolate('n={{n}}', { n: 42 })).toBe('n=42');
		expect(interpolate('flag={{flag}}', { flag: true })).toBe('flag=true');
	});

	it('handles multiple occurrences of the same token', () => {
		expect(interpolate('{{x}} and {{x}}', { x: 'cat' })).toBe('cat and cat');
	});

	it('treats tokens with non-word characters as literal text', () => {
		expect(interpolate('{{name-with-dash}}', { 'name-with-dash': 'x' })).toBe(
			'{{name-with-dash}}'
		);
	});

	it('returns the input unchanged when values is empty', () => {
		expect(interpolate('no tokens here', {})).toBe('no tokens here');
	});
});
