import { replaceState } from '$app/navigation';
import { DEFAULT_LOOK, LOOK_NAMES, lookOf, sharedOf, usual, type LookName, type Setting, type Values } from './looks.ts';

/** The ground's settings, shared by the canvas and the menu */
export const ground = $state({
	look: DEFAULT_LOOK,
	shared: Object.fromEntries(LOOK_NAMES.map((name) => [name, usual(sharedOf(name))])) as Record<LookName, Values>,
	own: Object.fromEntries(LOOK_NAMES.map((name) => [name, usual(lookOf(name).settings)])) as Record<LookName, Values>,
	/** Show the flat page for a moment, to compare */
	bare: false,
	paused: false,
	/** This browser could not draw the look, so the page is flat. */
	failed: false
});

/** What the canvas last measured. It only measures while the menu is open. */
export const readings = { wanted: false, frames: 0, gpu: NaN, cpu: NaN, width: 0, height: 0 };

export function choose(look: LookName) {
	ground.look = look;
	ground.bare = false;
	ground.failed = false;
}

export function reset() {
	ground.shared[ground.look] = usual(sharedOf(ground.look));
	ground.own[ground.look] = usual(lookOf(ground.look).settings);
}

export const settings = () => ({ look: ground.look, own: { ...ground.own[ground.look] }, shared: { ...ground.shared[ground.look] } });

/** Every setting of the current look with its value, as the address names them */
const entries = (): [string, Setting, Values][] => [
	...Object.entries(lookOf(ground.look).settings).map(([key, s]) => [key, s, ground.own[ground.look]] as [string, Setting, Values]),
	...Object.entries(sharedOf(ground.look)).map(([key, s]) => [key, s, ground.shared[ground.look]] as [string, Setting, Values])
];

/** `?ground=cloth&tune=fold*0.8_shadow*0.4`. Only settings that are not the usual ones are written. */
export function load(query: URLSearchParams) {
	const look = query.get('ground') as LookName;
	choose(LOOK_NAMES.includes(look) ? look : DEFAULT_LOOK);
	reset();
	const tuned = new Map(query.get('tune')?.split('_').map((pair) => pair.split('*') as [string, string]));
	for (const [key, { min, max }, values] of entries()) {
		const text = tuned.get(key);
		if (text && Number.isFinite(+text)) values[key] = Math.min(max, Math.max(min, +text));
	}
}

export function save(menu: boolean) {
	const url = new URL(location.href);
	const set = (key: string, value: string | null) => (value === null ? url.searchParams.delete(key) : url.searchParams.set(key, value));
	const tuned = entries().filter(([key, s, values]) => values[key] !== s.usual).map(([key, , values]) => `${key}*${values[key]}`);
	set('ground', ground.look === DEFAULT_LOOK ? null : ground.look);
	set('tune', ground.look === 'flat' || !tuned.length ? null : tuned.join('_'));
	set('debug', menu ? '' : null);
	if (url.href !== location.href) replaceState(url, {});
}
