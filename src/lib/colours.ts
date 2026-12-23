/**
 * Colour schemes for the sticker page. The art is drawn in white and three more colours, so a scheme names those
 * three, and `type` for words and lines straight on the ground. The first scheme is the default.
 * Each keeps type on the ground and the tint on the dark above 5:1, and the ground on white and on the tint above 3:1
 * for large type.
 */
export const SCHEMES = {
	classic: { label: 'Red, white and blue', ground: '#d4152e', tint: '#b9d6ff', dark: '#0a3161', type: '#ffffff' },
	red: { label: 'Red', ground: '#ff1f0d', tint: '#ffa6d6', dark: '#000000', type: '#000000' },
	blue: { label: 'Blue', ground: '#3d74ff', tint: '#d2f53c', dark: '#000000', type: '#000000' },
	green: { label: 'Green', ground: '#00a651', tint: '#ffc2e2', dark: '#000000', type: '#000000' },
	violet: { label: 'Violet', ground: '#9360ff', tint: '#ffc52e', dark: '#000000', type: '#000000' },
	orange: { label: 'Orange', ground: '#ff5c00', tint: '#a9dcff', dark: '#000000', type: '#000000' }
};

export type Scheme = keyof typeof SCHEMES;
export const SCHEME_NAMES = Object.keys(SCHEMES) as Scheme[];
export const DEFAULT_SCHEME = SCHEME_NAMES[0];

const rule = (s: Scheme) => {
	const { ground, tint, dark, type } = SCHEMES[s];
	return `{--ground:${ground};--tint:${tint};--dark:${dark};--type:${type}}`;
};

/** The colours written into the sticker art by scripts/build-stickers.py, and what repaints them */
const ART = { '#FF1F0D': '--ground', '#FFA6D6': '--tint', '#000000': '--dark' };

/** The scheme's version of a colour named in the art's data */
export const paint = (hex: string) => (hex in ART ? `var(${ART[hex as keyof typeof ART]})` : hex);

/** The desk is the quiet ground of the introduction, the same in every scheme. */
export const SCHEME_CSS =
	`:root${rule(DEFAULT_SCHEME)}:root{--desk:#e6e2db;--round:7px}` +
	SCHEME_NAMES.slice(1).map((s) => `:root[data-scheme=${s}]${rule(s)}`).join('') +
	Object.entries(ART).flatMap(([hex, name]) => ['fill', 'stroke'].map((p) => `[${p}="${hex}"]{${p}:var(${name})}`)).join('');
