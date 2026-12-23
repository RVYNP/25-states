# Maintaining the site

The [README](../README.md) has the overview.

## Stickers

Each sticker has the shape of its state. Readers can arrange, drag and throw the 25 stickers, and pick out districts with filters. Matches can be highlighted, separated or shown on their own. A sticker's area always stands for the number of districts on it.

The layouts and collisions are written in [Blood](https://github.com/anomalyco/blood), in `blood/stickers`, and compiled to WebAssembly. The compiled file is in the repository, so running or building the site does not need Blood.

The type, colours and fitting of each sticker are in `art/states.py`. The outlines in `data/states.geojson` come from the Census boundaries.

- `npm run stickers` rebuilds the art and the module, plus `art/sheet.svg` and one SVG for each state in `art/states/`. Run it after changing `art/states.py`, `blood/stickers` or the figures. It needs uv, Blood 0.0.19 and Rust, whose linker it uses.
- `npm run stickers:pack` finds new arrangements for the sheet and for the six phone tables, in over ten minutes. The build says when a new district count needs it. Run it yourself after changing a sticker's shape. Then run `npm run portraits` as well, because some portraits are cut to their state's shape.

Blood is pre-alpha, so expect to change the source when moving to a newer version.

The "Colours" button steps through the schemes in `src/lib/colours.ts`, and each dot beside it picks one. A scheme is four colours: the ground, a tint, a dark, and the type on the ground. The first one is the default. The art itself keeps the original red, pink and black, which the page repaints.

### Shader backgrounds

Everyone sees the look named in `DEFAULT_LOOK` in `src/lib/shaders/looks.ts`, with the `usual` settings there. Add `?debug` to the address to open a menu with seven looks and their settings; "Copy settings" copies the current ones. The address keeps them, so a link such as `/stickers?ground=cloth` shows another look, and `?ground=flat` shows none. A browser without WebGL2 shows the flat colour.

### The typed box

"Or ask in your own words", at the foot of the filters, sends a sentence to [Jev](https://docs.typesafe.ai), a TypeSafe model that answers multiple-choice questions. It only sets the filters, and the filters run on the real numbers. The box appears only in development, where `/api/ask` answers.

- `npm run dev:ask` runs the site with the box. It reads the key from `.env`, through the 1Password command line tool, and keeps it on the server side. `.env.example` shows the format.
- `npm run ask:score` scores the model on the phrases in `data/filter-phrases.json`. It got 17 of 20 right on December 22, 2026.
- To publish it, run `server/ask.ts` on a host with server functions, store the key there as a secret, let `src/routes/stickers/+page.svelte` look for it outside development too, and add a rate limit first, because every request costs money.

### Portraits

The card for a state shows a dithered photo of each winner, or the outline of their district where there is no free photo. `npm run portraits` makes them all and writes `src/lib/data/portraits.json`. It needs uv and a Mac, because Apple's Vision framework finds the face.

To add a photo:

1. Save the original in `data/portraits/originals/`, for example `AZ-01.jpg`. The face should be at least 60 pixels from eyes to chin.
2. In `data/portraits/sources.csv`, fill in that district's `file`, `page_url`, `licence` and `credit_line`, and set `status` to `ready`. Only do this once the licence allows it: dithering a photo does not remove its copyright.
3. Run `npm run portraits`. It stops and names the person if something is missing, no face is found, or the face comes out too dark, too light, too flat or unclear.
4. Open `data/portraits/check.png` at 100% and compare each face with its photo. If one does not look like the person, add the district to `HELD` in the script, with the reason, and run it again: the card then shows the district's outline. To replace a held photo, take its line out.

The full-size photos are not in the repository. `image_url` in `data/portraits/sources.csv` says where to get each one, and the script needs them all. It writes `data/portraits/credits.csv`, so do not edit that file. A state with one winner can also show the portrait inside its own shape; those positions are in `STATES` at the top of the script.

Most photos are US government work in the public domain. The others need their credit shown, with the licence and the word "dithered", which the script adds. The dithered portraits of Amish Shah (AZ-01, CC BY-SA 3.0), Jake Johnson (MN-01, CC BY-SA 4.0) and Richard N. Ojeda II (NC-09, CC BY-SA 4.0) carry the same share-alike licence as their photos, and so does anything made from them.

## Figures

`src/lib/data/crossovers.json` holds the 59 districts, with every candidate's votes and a link to the count.

- **2026 margin:** the Democrat's votes minus the Republican's, as a part of all votes for the office. The votes are from [Call the Map](https://www.callthemap.com/results/data) (CC BY 4.0), [civicAPI](https://civicapi.org) and the states' own counts.
- **2024 margin:** the same for president, on the lines used in 2026, as calculated by [The Downballot](https://the-db.co/presbycd). They welcome almost any use with a citation and a link, and ask people not to reproduce entire spreadsheets, so only these 59 are here. For the rest, go to them.
- **Move:** from one to the other, rounded once from the unrounded margins, so it can be 0.1 off the two shown.
- **Redrawn:** some census blocks went in or out of the district between the 119th and 120th Congress, by the Census Bureau's block files.
- **Sitting member:** in the House on election day, by [congress-legislators](https://github.com/unitedstates/congress-legislators). Elaine Luria (VA-02) served from 2019 to 2023, so the page says "New or returning".

On December 22, 2026, every figure was calculated again with separate code, and all 59 results were checked against state records. No certification record was found by then for IA-01, IA-02, IA-03, IN-05, SC-01 and TN-04; the counts here match the states' own.

After changing a figure, run `npm run stickers`, and `npm run portraits` if a winner changes.

## Publish

`build/` is plain files, and any static host can serve it. `npm run deploy` sends it to Cloudflare, under the name in `wrangler.jsonc`, after `npx wrangler login`. The page may load only its own files (`csp` in `vite.config.ts`), and only the sites named in `static/_headers` may put it in a frame. The page asks search engines not to list it; to change that, remove `noindex` from `src/routes/stickers/+page.svelte` and `static/_headers`.
