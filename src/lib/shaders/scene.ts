import type { Sticker } from '#lib/stickers.ts';

/** What the sticker table tells the ground each time it draws */
export interface Scene {
	svg: SVGSVGElement;
	/** Goes up when the view closes in or draws back, so the table's units land elsewhere on the page */
	view: number;
	/** Two of each, as on the table: the matching half, then the rest */
	stickers: Sticker[];
	read(i: number): { x: number; y: number; angle: number; scale: number };
	/** The sticker in the hand, or -1 */
	held: number;
	/** Whether a filter has faded this sticker */
	pale(i: number): boolean;
	/** Where the headings over the two halves start, in the table's units */
	starts: { x: number; y: number }[];
}

export type Watch = (seen: ((scene: Scene) => void) | null) => void;
