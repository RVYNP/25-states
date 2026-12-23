import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, type Connect, type Plugin } from 'vite';
import { ask } from './server/ask.ts';

/** Serves the typed box on this machine when there is a key. A public site needs a host that runs server/ask.ts. */
function askLocally(): Plugin {
	const key = process.env.TYPESAFE_API_KEY;
	const serve: Connect.NextHandleFunction = async (req, res) => {
		if (!key) return void res.writeHead(404).end();
		const chunks: Buffer[] = [];
		for await (const chunk of req) chunks.push(chunk);
		const body = chunks.length ? Buffer.concat(chunks) : undefined;
		const response = await ask(new Request('http://localhost/api/ask', { method: req.method, body }), key);
		res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
	};
	return {
		name: 'ask-locally',
		configureServer: (server) => void server.middlewares.use('/api/ask', serve),
		configurePreviewServer: (server) => void server.middlewares.use('/api/ask', serve)
	};
}

export default defineConfig({
	plugins: [
		askLocally(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			adapter: adapter(),

			// Only the page's own files may load or run. The headers that a <meta> cannot set are in static/_headers.
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['none'],
					'script-src': ['self', 'wasm-unsafe-eval'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:'],
					'font-src': ['self', 'data:'],
					'connect-src': ['self', 'data:'],
					'base-uri': ['none'],
					'form-action': ['self'],
					'object-src': ['none']
				}
			}
		})
	]
});
