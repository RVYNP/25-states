import type { FacetKey } from '../src/lib/rules.ts';

/** One question for each filter. The first option of each means the request says nothing about it. */
export const QUESTIONS: Record<FacetKey | 'move', { type: 'choice'; instructions: string; criteria: Record<string, string> }> = {
	winner: {
		type: 'choice',
		instructions: 'Does the request single out winners by whether they were already in the House?',
		criteria: {
			any: 'The request does not mention whether the winner was new or already in office',
			new: 'Newcomers, challengers, first-time winners, seats that changed hands or flipped',
			sitting: 'Incumbents, sitting members, people who were re-elected or held their seat'
		}
	},
	result: {
		type: 'choice',
		instructions: 'Does the request single out districts by how close the 2026 result was?',
		criteria: {
			any: 'The request does not mention how close or lopsided the 2026 win was',
			razor: 'Extremely close: razor-thin, nail-biters, nearly tied, decided by a handful of votes',
			close: 'Close, tight, narrow or competitive wins',
			clear: 'Easy, comfortable, safe or landslide wins'
		}
	},
	past: {
		type: 'choice',
		instructions: 'Does the request single out districts by how strongly they backed Trump in 2024?',
		criteria: {
			any: 'The request does not mention how strongly the district had backed Trump',
			slim: 'Trump barely or narrowly carried it; swing or purple districts',
			deep: 'Trump carried it easily; deep red, solidly Republican, Trump strongholds'
		}
	},
	lines: {
		type: 'choice',
		instructions: 'Does the request single out districts by whether their boundaries were redrawn?',
		criteria: {
			any: 'The request does not mention redistricting, maps or boundaries',
			redrawn: 'Redistricted, redrawn, new maps, changed boundaries, gerrymandered',
			same: 'Boundaries stayed the same, old maps, not redistricted'
		}
	},
	region: {
		type: 'choice',
		instructions: 'Does the request single out one region of the United States?',
		criteria: {
			any: 'The request does not mention a region of the country',
			northeast: 'The Northeast or East Coast north of Maryland',
			midwest: 'The Midwest, Great Lakes, Rust Belt or heartland',
			south: 'The South, Sun Belt South or former Confederacy',
			west: 'The West, Mountain West, Southwest or Pacific coast'
		}
	},
	move: {
		type: 'choice',
		instructions: 'Does the request single out districts by how many points they moved or swung toward Democrats since 2024?',
		criteria: {
			0: 'The request does not mention how far districts moved or swung',
			10: 'Moved or swung at least about 10 points',
			20: 'Moved or swung a lot; big swings; at least about 20 points',
			30: 'Moved or swung the very most; huge or record swings; at least about 30 points'
		}
	}
};

const MODEL = 'jev-1.14.0';
const LONGEST = 200;

const reply = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/**
 * Turns a sentence into filter settings, as `{ winner: 'new', ... , move: '20' }` with only the ones it asks for.
 * It runs on a server because the key must not reach the page. The model picks filters; it never sees or picks districts.
 */
export async function ask(request: Request, key: string): Promise<Response> {
	if (request.method === 'GET') return new Response(null, { status: 204 });
	if (request.method !== 'POST') return reply({ error: 'Send a POST request.' }, 405);
	const text = (await request.text()).trim();
	if (!text || text.length > LONGEST) return reply({ error: `Use 1 to ${LONGEST} characters.` }, 400);

	const response = await fetch('https://api.typesafe.ai/v1/systemone', {
		method: 'POST',
		headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
		body: JSON.stringify({ model: MODEL, state: text, questions: QUESTIONS }),
		signal: AbortSignal.timeout(8000)
	}).catch(() => null);
	if (!response?.ok) {
		console.error(`TypeSafe answered ${response?.status ?? 'nothing'}`);
		return reply({ error: 'The model did not answer.' }, 502);
	}
	const { answers } = (await response.json()) as {
		answers: Record<string, { choice: string }>;
	};
	return reply(
		Object.fromEntries(
			Object.entries(answers)
				.filter(([k, a]) => a.choice !== Object.keys(QUESTIONS[k as FacetKey].criteria)[0])
				.map(([k, a]) => [k, a.choice])
		)
	);
}
