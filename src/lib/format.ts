/** 12.34 -> "D+12.3", -4 -> "R+4.0" */
export const margin = (m: number) => (m === 0 ? 'Even' : `${m > 0 ? 'D' : 'R'}+${Math.abs(m).toFixed(1)}`);
export const points = (m: number) => Math.abs(m).toFixed(1);
