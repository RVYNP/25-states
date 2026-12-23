/** The looks the ground can have and their settings. No shader code here, so the menu can load without it. */
export interface Setting {
	label: string;
	min: number;
	max: number;
	step: number;
	usual: number;
	unit?: string;
}

interface Look {
	label: string;
	/** Moves without being touched */
	alive?: boolean;
	/** Has one lamp near the pointer in place of light from one side */
	lamp?: boolean;
	settings: Record<string, Setting>;
	/** Where this look starts from its own value of a setting that every look has */
	shared?: Partial<Record<SharedName, number>>;
}

const share = (label: string, usual: number, max = 1): Setting => ({ label, min: 0, max, step: 0.05, usual });
const size = (label: string, min: number, max: number, step: number, usual: number): Setting => ({ label, min, max, step, usual, unit: 'px' });

export const LOOKS = {
	flat: { label: 'Flat', settings: {} },
	relief: {
		label: 'Cut paper',
		settings: {
			steps: { label: 'Layers', min: 2, max: 12, step: 1, usual: 12 },
			reach: size('Reach', 8, 120, 2, 14),
			land: share('Hills', 0.5),
			drop: size('Layer height', 1, 24, 1, 10),
			depth: share('Contrast', 0.75)
		},
		shared: { shadow: 1, light: 35, lift: 0, grain: 0.25 }
	},
	stipple: {
		label: 'Cut paper, dithered',
		settings: {
			steps: { label: 'Layers', min: 2, max: 12, step: 1, usual: 3 },
			reach: size('Reach', 8, 120, 2, 24),
			land: share('Hills', 0.5),
			drop: size('Layer height', 1, 40, 1, 4),
			depth: share('Contrast', 0),
			mark: size('Dot', 1, 8, 1, 2),
			tint: share('Ink tone', 0.6),
			edge: share('Bright edge', 0.9)
		},
		shared: { shadow: 1, soft: 1, light: 0, grain: 0.35 }
	},
	dither: {
		label: 'Dither',
		settings: {
			mark: size('Dot', 1, 8, 1, 2),
			falloff: share('Falloff', 0.7),
			ink: share('Ink', 0.9)
		}
	},
	halftone: {
		label: 'Halftone',
		settings: {
			cell: size('Dot spacing', 5, 32, 1, 11),
			reach: size('Reach', 4, 100, 2, 12),
			gather: share('Gather', 0.6),
			turn: { label: 'Screen angle', min: 0, max: 90, step: 5, usual: 45, unit: '°' },
			ink: share('Ink', 1)
		}
	},
	cloth: {
		label: 'Cloth',
		alive: true,
		settings: {
			fold: share('Fold depth', 0.7),
			width: size('Fold width', 120, 700, 10, 260),
			tilt: { label: 'Fold angle', min: -90, max: 90, step: 5, usual: 25, unit: '°' },
			weave: share('Weave', 0.35)
		}
	},
	well: {
		label: 'Well of light',
		lamp: true,
		settings: {
			depth: share('Depth', 0.75),
			radius: { label: 'Radius', min: 0.3, max: 2, step: 0.05, usual: 1 },
			bands: { label: 'Bands', min: 0, max: 12, step: 1, usual: 0 },
			follow: share('Follow', 0.3)
		}
	},
	paper: {
		label: 'Paper',
		settings: {
			fibre: share('Fibre', 0.45),
			falloff: share('Falloff', 0.5),
			press: share('Press', 0.5)
		}
	}
} satisfies Record<string, Look>;

export type LookName = keyof typeof LOOKS;
/** What everyone sees */
export const DEFAULT_LOOK: LookName = 'stipple';
export const LOOK_NAMES = Object.keys(LOOKS) as LookName[];
export const lookOf = (name: LookName): Look => LOOKS[name];

export const SHARED = {
	shadow: share('Shadow', 0.6),
	soft: share('Softness', 0.5),
	light: { label: 'Light from', min: 0, max: 355, step: 5, usual: 320, unit: '°' },
	lift: size('Height when lifted', 0, 160, 5, 70),
	grain: share('Grain', 0.3),
	speed: { label: 'Speed', min: 0, max: 3, step: 0.1, usual: 1 },
	res: { label: 'Resolution', min: 0.25, max: 1, step: 0.05, usual: 1 }
} satisfies Record<string, Setting>;

export type SharedName = keyof typeof SHARED;
export type Values = Record<string, number>;

/** The settings every look has, with one look's own starting values */
export const sharedOf = (name: LookName): Record<string, Setting> =>
	Object.fromEntries(Object.entries(SHARED).map(([key, s]) => [key, { ...s, usual: lookOf(name).shared?.[key as SharedName] ?? s.usual }]));

export const usual = (settings: Record<string, Setting>): Values =>
	Object.fromEntries(Object.entries(settings).map(([key, s]) => [key, s.usual]));
