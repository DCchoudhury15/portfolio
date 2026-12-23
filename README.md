# divyanshu choudhury · portfolio

My personal site, built as a late-night record label: projects are LP sleeves and open-source work
is the tour.

- **Light show.** The hero and every album sleeve are painted live by a WebGL shader in the style of
  1960s oil-projector light shows.
- **Listening.** A small closing section shows my top 5 Spotify artists of the last ~4 weeks, refreshed hourly.
- **Night sky.** The page background is the real sky over Jabalpur at 9 pm on the night I was born,
  looking south-east where the Milky Way was rising: every naked-eye star in its true position and
  colour, thousands of fainter ones, the Milky Way with its dust lanes, and Jupiter. Scrolling tilts the
  view down to the horizon, and the pointer or a tilted phone moves it a little.
  `scripts/build-sky.mjs` computes the positions once into `lib/sky.json`.
- **Marble Rocks.** The page ends in front of the Marble Rocks at Bhedaghat near Jabalpur. At night (6 pm
  to 6 am on the visitor's clock) they are drawn as an engraving in moonlight, from a photo and a map of
  how far away every point of it is, so there is real depth, and the water mirrors them. By day it is
  Edward Lear's painting of them, and its paint drifts slowly. `?rocks=day` or `?rocks=night` in the
  address shows one of the two at any time. The small "i" in the corner says where the pictures come from.

Built with Next.js, React and TypeScript. No UI framework, no tracking.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

## Live Spotify list (optional)

Without these variables the site shows a built-in list of artists. To make it follow your real listening:

1. Create an app at <https://developer.spotify.com/dashboard>, tick **Web API**, and set the redirect URI
   to `http://127.0.0.1:8888/callback` (Spotify no longer accepts `localhost`).
2. Get a refresh token once:
   ```bash
   SPOTIFY_CLIENT_ID=xxx SPOTIFY_CLIENT_SECRET=yyy node scripts/spotify-refresh-token.mjs
   ```
3. Put the three values in `.env.local` (see `.env.example`) and in your host's environment variables.

Spotify recalculates top artists about once a day over a rolling ~4 weeks; `/api/top-artists` caches for an
hour. Secrets stay on the server.

To just print your current top 5 artists in the terminal: `node scripts/top-artists.mjs` with the same
two variables (add `medium_term` or `long_term` for longer ranges).

## Blog

Posts live at `/blog`. Each post is a file in `content/blog/<name>.mdx`, and its pictures, clips and
audio are in `public/blog/<name>/`. A post marked as a draft never shows on the site.

You never have to edit these files by hand. Open the editor at `/blog/write`:

- **On this laptop** (`npm run dev`, then <http://localhost:3000/blog/write>): no sign-in. Changes save
  straight into the files; push to GitHub to put them online.
- **On the live site** (<https://divyanshuchoudhury.vercel.app/blog/write>): sign in with GitHub. Only the
  account `DCchoudhury15` gets in. Pressing **Save** makes a commit to this repo, and Vercel puts the
  post online about a minute later. Until you press Save, changes stay in your browser. On the live
  site one file can be up to 4 MB (photos are shrunk before upload); put longer videos on YouTube.

### Turning on the live editor (once)

1. **Sign-in app.** On GitHub go to Settings > Developer settings > OAuth Apps > New OAuth App.
   Homepage URL `https://divyanshuchoudhury.vercel.app`, callback URL
   `https://divyanshuchoudhury.vercel.app/api/blog-auth/callback`. Copy the Client ID and create a
   Client secret.
2. **Private repo for drafts.** Create a new **private** repo `DCchoudhury15/portfolio-drafts`, with
   "Add a README file" ticked (the editor needs one commit to build on).
3. **Token for saving.** Settings > Developer settings > Personal access tokens > Fine-grained tokens >
   Generate new token. Repository access: only `DCchoudhury15/portfolio` and
   `DCchoudhury15/portfolio-drafts`. Permissions: Contents, Read and write. Nothing else.
4. **Session secret.** Run `openssl rand -base64 48` and copy the output.
5. In Vercel, open the project > Settings > Environment Variables and add, for Production:
   `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `BLOG_GITHUB_TOKEN` (the token from step 3) and
   `SESSION_SECRET` (from step 4). Then redeploy.

Without all four the live editor stays off and `/blog/write` is a 404. The sign-in itself asks GitHub
for no access to your repos; only the token from step 3 can write, and only to these two repos.

**Drafts stay private.** This repo is public (the comments need that), so drafts and their pictures
are saved to the private `portfolio-drafts` repo instead (another name can be set with
`BLOG_DRAFTS_REPO`). Publishing moves a post and its pictures into this repo in one commit;
turning a post back into a draft moves them out again. New pictures go to the private repo first,
and the editor shows a draft's pictures through `/api/blog-editor/media`, which only the
signed-in owner can open.

## Layout

```
app/page.tsx              the page
app/globals.css           all styles
app/api/top-artists/      Spotify top artists endpoint
app/blog/                 blog pages and the editor (/blog/write)
app/api/blog-editor/      editor saves and uploads (lib/blogStore.ts: files or GitHub commits)
app/api/blog-auth/        sign in with GitHub for the live editor (lib/blogAuth.ts)
content/blog/             the posts
lib/content.ts            every piece of text on the site
lib/lightshow.ts          WebGL light-show shader
lib/sky.json              precomputed birth-night sky (scripts/build-sky.mjs)
lib/owl3d.ts              draws the owl; lib/owlRunner.ts is what it does
lib/needles.ts            draws the needles of the pine the owl lives in (components/OwlTree.tsx)
public/owl.bin            the owl's feathers and shape, made by scripts/build-owl.mjs
lib/river.ts              the rocks behind the end of the page at night (lib/gorge.ts, lib/engraving.ts draw them)
lib/lear.ts               the same place by day: Edward Lear's painting
public/gorge/             end: the photo in two sizes, what hides behind the rocks, distances (.bin); lear: the painting
components/               nav, hero, sleeves, night sky, top artists
```

To update the site's text, edit `lib/content.ts`.

## Credits

Star positions, colours and constellation lines: [d3-celestial](https://github.com/ofrohn/d3-celestial)
data, Copyright (c) 2015 Olaf Frohn, BSD 3-Clause licence. Moon and planet positions:
[astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT).

Marble Rocks at night: [photo](https://commons.wikimedia.org/wiki/File:Marble_Rocks_Jabalpur.jpg) by Travel Miles With
Smiles, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). It was changed: turned into night and drawn in
lines, the top of the right wall was completed, and a lamp post and two far boats were removed. The files `end*` in
`public/gorge` keep that licence. By day: [The Marble Rocks, Nerbudda Jubbolpore](https://commons.wikimedia.org/wiki/File:Edward_Lear_-_The_Marble_Rocks_-_Nerbudda_Jubbolpore_-_Google_Art_Project.jpg)
by Edward Lear, 1882, public domain, made wider on both sides with pieces of the painting itself.

## Visitors

Two counts, both off until switched on in Vercel:

- **Private stats** (only you see them): Vercel Web Analytics, the `<Analytics />` tag in `app/layout.tsx`. Turn it on in the Vercel project, **Analytics** tab, **Enable**. It shows visitors, pages, countries, devices and where people came from. It uses no cookies.
- **Public number** ("N people have visited", at the bottom of the home page and the blog): `app/api/visitors/route.ts` and `lib/visitors.ts`. Each visitor is a one-way hash of their IP address and browser, added to a Redis HyperLogLog, so each person is counted once and nothing personal is stored. Bots, requests from other websites and the signed-in owner are not counted. To turn it on, in the Vercel project open **Storage**, create an **Upstash for Redis** database on the free plan and connect it to this project; that adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Then redeploy.
