# Good news

A mobile-first good news reader built with React, TypeScript and Vite. The production build is an installable progressive web app (PWA) with offline support.

## Features

- Five stories per refresh, without a story-count setting.
- A simple Nederlands/English language choice for stories and interface labels, without automatic translation.
- Native sharing with a copy-link fallback for browsers without a share sheet.
- Automatic local read marking with a bounded history of 500 story IDs.
- One text-size setting with standard and large options.
- A manual refresh button that loads the next five available stories without resetting the reading session.
- A reading stopwatch that starts at zero per app session, pauses when the tab is hidden and stores the longest session locally.
- A first-open install tutorial with three simple steps for Apple Safari and Android Chrome, dismissed locally with Got it.
- Sticky iPhone-friendly confirmation with safe-area handling and 44 px touch targets.
- A separate quote button that opens a sourced nature quote with philosopher context.
- A curated fallback library of 20 stories with visible source links and local Pexels photographs.
- A small approved story pool in `public/data/stories.json`, cached for offline use after a successful fetch.
- Country preferences, settings and the longest reading session persisted in `localStorage`.
- A text-only interface without emojis, using plain labels and a simple SVG image placeholder.

The curated library does not fetch live news. New automatic stories are reviewed before publication. Stock photographs do not necessarily depict the exact event or location in the article. See `public/images/stories/ATTRIBUTION.md` for full credits and context.

## Daily candidate review

`scripts/refresh_stories.py` reads the allowlist in `scripts/sources.json`. The first approved source is ScienceDaily, whose [RSS terms](https://www.sciencedaily.com/newsfeeds.htm) allow feed integration with attribution when full articles are not reposted.

The script:

- collects candidates from the last 24 hours;
- keeps at most 10 candidates and at most 500 characters per feed summary;
- removes tracking parameters, duplicate URLs, old items and emoji;
- remembers all URLs from the previous run in `scripts/seen-urls.json`, so repeating the same feed is idempotent even when the candidate limit was reached;
- stores only the title, short summary, source, date, language, category and source link;
- never downloads full articles or photographs;
- leaves the existing pool unchanged when fetching fails or no new candidates are available.

The daily GitHub Actions workflow runs at 06:17 UTC and opens a review pull request. It makes an initial Mistral Chat Completions request with strict JSON output and at most one retry containing only IDs missing from the first valid response. The model receives only IDs, titles, short summaries and source URLs, never full articles. Its selection is advisory: a person must review every decision before merging. The workflow does not push to `main`. Generation is skipped when a candidate branch or an open candidate pull request already exists. Merging a candidate PR replaces the current approved pool and starts the normal Pages deployment.

### Mistral review and review location

Before enabling the reviewed workflow, add `MISTRAL_API_KEY` as a GitHub Actions secret. The optional `MISTRAL_MODEL` variable overrides the default `mistral-small-latest` model. The API key is read from the environment and is never written to the repository or logs.

The **AI review** table appears in both the candidate PR description and the GitHub Actions run summary. It lists every evaluated candidate, including rejected stories, with the model's decision, short reason and source link. Rejected stories are not added to the app pool. Feed URLs are marked as seen after a successful run, including rejected and unselected candidates. When every evaluated candidate is rejected, the pool stays unchanged and the PR can contain only the seen-data update plus the review table.

The request uses `temperature: 0`, a strict JSON schema and explicit instructions to return every ID. Unknown or duplicate IDs, invalid decisions, empty or overlong reasons, malformed responses, missing credentials, timeouts and API errors fail closed without a retry. Missing IDs trigger exactly one retry with only those candidates. If the retry is also incomplete or invalid, the pool and seen data are not changed and no candidate PR is opened.

Run the generator manually without AI review with:

```sh
npm run refresh-candidates
```

To make a real Mistral API request, first set `MISTRAL_API_KEY` in your local environment, optionally set `MISTRAL_MODEL`, and then run:

```sh
npm run refresh-candidates -- --review --review-file /tmp/goodnews-review.md
```

This reviewed command uses your API budget and can incur costs. The Markdown report is written to the path passed with `--review-file`.

This updates `public/data/stories.json` and `scripts/seen-urls.json`. To write both to temporary files instead:

```sh
python3 scripts/refresh_stories.py --sources scripts/sources.json --output /tmp/goodnews-candidates.json --seen /tmp/goodnews-seen-urls.json
```

Python 3 is required for the generator and its tests; only the Python standard library is used.

## Development

```sh
npm install
npm run dev
```

## Tests and production build

```sh
npm test
npm run test:python
npm run build
npm run preview
```

Deploy the contents of `dist/` to an HTTPS host. The relative base URL supports both a domain root and a GitHub Pages project path. GitHub Actions runs the Python and Node tests plus the build on every push and pull request, and deploys `main` to GitHub Pages.

## Add to the Home Screen

Open the deployed HTTPS URL on your phone:

- **iPhone or iPad:** open the site in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open the site in Chrome, open the browser menu, then tap **Install app** or **Add to Home screen**.
- **Desktop:** use the install icon in your browser's address bar when available.

The service worker is registered only in production builds. The app shell and visited same-origin assets are cached for offline use. Story data uses network-first loading with the last valid cached pool as fallback; the curated library is the final fallback.
