import type { District } from './types.ts';

/** One way to split the districts. The first option always means "no preference". */
interface Facet {
	label: string;
	/** Each option's label reads on from the facet's. */
	options: Record<string, { label: string; test: (d: District) => boolean }>;
}

const REGIONS: Record<string, string[]> = {
	northeast: ['NJ', 'NY', 'PA'],
	midwest: ['IA', 'IN', 'MI', 'MN', 'MO', 'OH', 'WI'],
	south: ['AL', 'FL', 'KY', 'NC', 'SC', 'TN', 'TX', 'VA'],
	west: ['AZ', 'CA', 'CO', 'MT', 'NM', 'NV', 'WA']
};
const region = (r: string) => (d: District) => REGIONS[r].includes(d.state);
const any = { label: 'Any', test: () => true };

export const FACETS = {
	winner: {
		label: 'Winner',
		options: {
			any,
			// Elaine Luria, VA-02, served from 2019 to 2023.
			new: { label: 'New or returning', test: (d) => !d.sitting },
			sitting: { label: 'Sitting member', test: (d) => d.sitting }
		}
	},
	result: {
		label: 'Won in 2026\u00a0by',
		options: {
			any,
			razor: { label: 'Under 1', test: (d) => d.house26 < 1 },
			close: { label: 'Under 5', test: (d) => d.house26 < 5 },
			clear: { label: '10+ points', test: (d) => d.house26 >= 10 }
		}
	},
	past: {
		label: 'Trump won 2024\u00a0by',
		options: {
			any,
			slim: { label: 'Under 5', test: (d) => d.pres24 > -5 },
			deep: { label: '15+ points', test: (d) => d.pres24 <= -15 }
		}
	},
	lines: {
		label: 'District lines',
		options: {
			any,
			redrawn: { label: 'Redrawn', test: (d) => d.redrawn },
			same: { label: 'Not redrawn', test: (d) => !d.redrawn }
		}
	},
	region: {
		label: 'Region',
		options: {
			any,
			northeast: { label: 'Northeast', test: region('northeast') },
			midwest: { label: 'Midwest', test: region('midwest') },
			south: { label: 'South', test: region('south') },
			west: { label: 'West', test: region('west') }
		}
	}
} satisfies Record<string, Facet>;

export type FacetKey = keyof typeof FACETS;
export const KEYS = Object.keys(FACETS) as FacetKey[];

/** Which districts to pick out. `move` is the least points moved; the rest name an option of each facet. */
export type Rule = Record<FacetKey, string> & { move: number };
export const EVERYTHING: Rule = { winner: 'any', result: 'any', past: 'any', lines: 'any', region: 'any', move: 0 };

/** The options a reader can press, without "no preference" */
export const choices = (key: FacetKey) => Object.entries((FACETS[key] as Facet).options).filter(([value]) => value !== 'any');

/** The rule in words, to follow a count: "sitting members in the South" */
export function phrase(rule: Rule) {
	const people = { any: 'districts', new: 'new or returning members', sitting: 'sitting members' }[rule.winner];
	const place = rule.region === 'any' ? '' : `in the ${option('region', rule.region).label}`;
	const won = { any: '', razor: 'won by under 1 point', close: 'won by under 5 points', clear: 'won by 10 points or more' }[rule.result];
	const past = { any: '', slim: 'where Trump won by under 5 points', deep: 'where Trump won by 15 points or more' }[rule.past];
	const lines = { any: '', redrawn: 'with redrawn lines', same: 'with lines not redrawn' }[rule.lines];
	const moved = rule.move ? `that moved at least ${rule.move} ${rule.move === 1 ? 'point' : 'points'}` : '';
	const who = rule.winner === 'any' ? '' : 'who ';
	const where = rule.winner === 'any' ? '' : 'in districts ';
	// People win; districts are won, redrawn and moved.
	const after = [past, lines, moved].filter(Boolean).join(', ');
	return [people, place, won && who + won, after && where + after].filter(Boolean).join(' ');
}

const option = (key: FacetKey, value: string) => (FACETS[key] as Facet).options[value];

export const matches = (rule: Rule, d: District) => d.shift >= rule.move && KEYS.every((k) => option(k, rule[k]).test(d));
export const isEverything = (rule: Rule) => rule.move === 0 && KEYS.every((k) => rule[k] === 'any');
