// Runs the test phrases through the typed box's own handler. Needs TYPESAFE_API_KEY; `npm run ask:score` supplies it.
import { readFileSync } from 'node:fs';
import { ask, QUESTIONS } from '../server/ask.ts';

const phrases: { text: string; want: Record<string, string> }[] = JSON.parse(
	readFileSync(new URL('../data/filter-phrases.json', import.meta.url), 'utf8')
);
let right = 0;
for (const { text, want } of phrases) {
	const response = await ask(new Request('http://local/api/ask', { method: 'POST', body: text }), process.env.TYPESAFE_API_KEY!);
	const got = await response.json();
	if (!response.ok) throw new Error(got.error);
	const wrong = Object.keys(QUESTIONS).filter((k) => !(want[k] ?? 'unset').split('|').includes(got[k] ?? 'unset'));
	if (!wrong.length) right++;
	else console.log(`${text}: ${wrong.map((k) => `${k} is ${got[k] ?? 'unset'}, not ${want[k] ?? 'unset'}`).join('; ')}`);
}
console.log(`${right} of ${phrases.length} phrases exactly right`);
