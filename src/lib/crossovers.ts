import type { District } from './types.ts';
import raw from './data/crossovers.json';

/** The districts that Trump carried in 2024 and a Democrat won in 2026 */
export const crossovers = raw as District[];
