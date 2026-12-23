# 25 states

Fifty-nine US House districts voted for Donald Trump in 2024 and elected a Democrat in 2026. They are in 25 states, and each state is a sticker you can pick up and throw.

**See it:** [25-states.election-crossover.workers.dev](https://25-states.election-crossover.workers.dev)

![Stickers in the shapes of states thrown around a red table, knocking into each other](docs/throw.webp)

A sticker's area stands for its number of districts. The figures on it are how many points each district moved toward Democrats, from the 2024 presidential margin to the 2026 House margin.

| The page | Open a state | Sort them |
|---|---|---|
| ![Twenty-five stickers on a red ground, with a panel of filters](docs/stickers.webp) | ![New Mexico's card, with a dithered portrait of Gabe Vasquez](docs/card.webp) | ![Stickers split into 15 that match and 44 others](docs/filters.webp) |

## The stack

| Part | Made with | What it does |
|---|---|---|
| Page | [SvelteKit](https://svelte.dev) and TypeScript | Builds to plain files. No server, no database. |
| Physics | [Blood](https://blood-lang.org), compiled to WebAssembly | Lays out the stickers, and handles throwing and collisions. 31 KB. |
| Background | WebGL2 shaders | Cut paper in an 8x8 dither, with shadows that follow the stickers. |
| Stickers | Python and Census boundaries | Fits the lettering into each state's outline and writes SVG. |
| Portraits | Python and Apple's Vision framework | Crops, evens out and dithers each photo to one-bit dots. |
| Typed filters | [Jev](https://docs.typesafe.ai), an AI model | Turns a sentence into filters. Local only, not on the public site. |
| Hosting | Cloudflare | Serves the files. |

```mermaid
flowchart LR
  results["Results and 2024 margins"] --> json["District data"]
  shapes["Census shapes"] --> art["Sticker art"]
  json --> art
  photos["Licensed photos"] --> portraits["Dithered portraits"]
  blood["Blood code"] --> wasm["WebAssembly"]
  json --> site["SvelteKit build"]
  art --> site
  portraits --> site
  wasm --> site
  site --> pages["Cloudflare"]
```

Everything on the left is made ahead of time and saved in the repository, so building the site needs only Node.

If Blood's module fails to load, the stickers stay put and can still be opened and filtered. If a browser has no WebGL2, the background is flat red.

## The physics

<img src="docs/xray.webp" alt="The same throws as outlines: each state is a few convex shapes, and shapes that touch light up" width="480">

Each state is cut into a few convex shapes, 95 in all. Blood checks them against each other 120 times a second and pushes them apart, and shapes that touch light up here. The same module works out the layouts.

## On a phone

<img src="docs/phone.webp" alt="All 25 stickers on one phone screen, with the filters in a bar at the bottom" width="260">

The whole table fits one screen, so there is always something to throw into.

## Run it

```sh
npm install
npm run dev
npm run check    # types
npm run build    # plain files in build/
```

Add `?debug` to the address to try other backgrounds and tune them.

## Where things are

```
src/routes/stickers/   the page
src/lib/components/    stickers, cards, filters, introduction
src/lib/shaders/       the backgrounds
src/lib/data/          the 59 districts, and what the scripts build
blood/stickers/        layout and physics, with tests
art/                   type and colours of each sticker, and an SVG for each state
data/                  outlines, photo sources and credits
scripts/               build the art, the physics and the portraits
server/ask.ts          the typed filters
```

[Maintaining the site](docs/maintaining.md) covers rebuilding the stickers, adding photos, and where every figure comes from.

## Credits

- **Results:** [Call the Map](https://www.callthemap.com/results/data) (CC BY 4.0), [civicAPI](https://civicapi.org) and state election offices.
- **2024 margins by district:** [The Downballot](https://the-db.co/presbycd).
- **Boundaries:** US Census Bureau.
- **Physics:** written in [Blood](https://github.com/anomalyco/blood), an open source language by Anomaly.
- **Typefaces:** Archivo, Archivo Narrow and Geist, under the SIL Open Font License.
- **Photos:** credited on each state's card, with the full list in [`data/portraits/credits.csv`](data/portraits/credits.csv). Three dithered portraits keep the share-alike licence of their photos: AZ-01 (CC BY-SA 3.0), MN-01 and NC-09 (CC BY-SA 4.0).

The two margins compare different contests: different candidates ran, and different people voted.

## Licence

The code is under the [MIT licence](LICENSE). These are not part of it:

- **Sticker artwork** (`art/states/`, `art/sheet.svg` and the drawings in `src/lib/data/stickers.json`): all rights reserved.
- **Portraits:** each keeps the terms of its photo, listed in [`data/portraits/credits.csv`](data/portraits/credits.csv).
- **Election data:** the terms of the sources above.
- **Typefaces** in `art/fonts/`: the [SIL Open Font License](art/fonts/OFL.txt).
- **Parts of Blood and musl** in the compiled `src/lib/data/stickers.wasm`: their own MIT licences, in [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).
