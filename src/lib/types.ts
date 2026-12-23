export interface Candidate {
	name: string;
	/** Democrat, Republican, Libertarian, Green, Independent or Other */
	party: 'D' | 'R' | 'L' | 'G' | 'I' | 'O';
	votes: number;
}

/** A House district that Trump carried in 2024 and a Democrat won in 2026 */
export interface District {
	/** e.g. "TX-28" */
	id: string;
	state: string;
	/** e.g. "Texas 28th" */
	name: string;
	winnerName: string;
	/** The winner was a sitting House member on election day. */
	sitting: boolean;
	/** Margins in points of all votes. Positive means Democratic. The 2024 one is on the 2026 lines. */
	pres24: number;
	house26: number;
	/** From one to the other, rounded once, so it can be 0.1 off the two above */
	shift: number;
	/** The district's lines changed after 2024. */
	redrawn: boolean;
	candidates: Candidate[];
	total: number;
	source: string;
	sourceUrl: string;
}
