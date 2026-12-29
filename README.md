# Good news

A mobile-first good news reader built with React, TypeScript and Vite. The production build is an installable progressive web app (PWA) with offline support.

## Features

- Five unique stories per refresh, without a story-count setting.
- A simple Nederlands/English language choice that prioritizes stories and labels in that language, without automatic translation.
- The curated library supplements small pools, using another available language only when needed to complete the batch of five.
- Native sharing with a copy-link fallback for browsers without a share sheet.
- Automatic local read marking with a bounded history of 500 story IDs.
- One text-size setting with standard and large options.
- A manual refresh button that loads the next five available stories without resetting the reading session.
- A reading stopwatch that starts at zero per app session, pauses when the tab is hidden and stores the longest session locally.
- A first-open install tutorial with three simple steps for Apple Safari and Android Chrome, dismissed locally with Got it.
- Sticky iPhone-friendly confirmation with safe-area handling and 44 px touch targets.
- A separate quote button that opens a sourced nature quote with philosopher context.
- A curated fallback library of 20 stories with visible source links and local Pexels photographs.
- A rolling approved pool of at most 500 stories in `public/data/stories.json`, cached for offline use after a successful fetch.
- Country preferences, settings and the longest reading session persisted in `localStorage`.
- A text-only interface without emojis, using plain labels and a simple SVG image placeholder.

The curated library does not fetch live news. New automatic stories are reviewed before publication. Stock photographs do not necessarily depict the exact event or location in the article. See `public/images/stories/ATTRIBUTION.md` for full credits and context.

## Daily candidate review

`scripts/refresh_stories.py` reads the allowlist in `scripts/sources.json`. Approved feeds cover science, nature and people: ScienceDaily (including its Nature and Society feeds), the European Environment Agency and the European Commission. The [ScienceDaily RSS terms](https://www.sciencedaily.com/newsfeeds.htm), [EEA legal notice](https://www.eea.europa.eu/en/legal-notice) and [Commission legal notice](https://commission.europa.eu/legal-notice_en) require attribution. The EEA and Commission notices exclude third-party content unless separately authorized. Only headlines, short summaries and source links are stored; full articles and photographs are not reposted.

The script:

- collects candidates from the last 24 hours;
- keeps at most 10 candidates and at most 500 characters per feed summary;
- removes tracking parameters, duplicate URLs, old items and emoji;
- remembers all URLs from the previous run in `scripts/seen-urls.json`, so repeating the same feed is idempotent even when the candidate limit was reached;
- stores only the title, short summary, source, date, language, category (`science`, `nature` or `people`) and source link;
- adds eligible stories to a rolling pool of at most 500, newest first, and evicts the oldest only when the limit is exceeded;
- never downloads full articles or photographs;
- leaves the existing pool unchanged when fetching fails, no new candidates are available or every candidate is rejected.

The daily GitHub Actions workflow runs at 06:17 UTC. It makes an initial Mistral Chat Completions request with strict JSON output and at most one retry containing only IDs missing from the first valid response. The model receives only IDs, titles, short summaries and source URLs, never full articles. Candidate branches have unique run IDs. One CI run tests the exact candidate contents; clean-tree checks confirm that nothing changed afterward. The workflow then creates the candidate PR and merges it directly using that successful pre-PR CI, without waiting for a second PR workflow. Because a merge performed with `GITHUB_TOKEN` does not emit a normal push event, the workflow explicitly dispatches main CI and the Pages deployment after merging. Merging adds eligible stories to the rolling 500-story pool instead of replacing it.

### Automatic curation and audit

Before enabling the workflow, add `MISTRAL_API_KEY` as a GitHub Actions secret and enable **Settings → Actions → General → Workflow permissions → Allow GitHub Actions to create and approve pull requests**. The optional `MISTRAL_MODEL` variable overrides the default `mistral-small-latest` model. The API key is read from the environment and is never written to the repository or logs. Branch protection can still prevent the automatic merge; in that case the PR remains open and nothing is published.

Every candidate must pass all 10 components:

1. HTTPS source on an approved host, with matching source name and category;
2. published within 24 hours and not more than five minutes in the future;
3. canonical URL not present in the current pool or seen data;
4. stable, unique ID with at most 10 candidates;
5. clean, nonempty headline of at most 200 characters;
6. clean, nonempty summary of at most 500 characters without a full article;
7. complete valid metadata, language and category;
8. constructive tone (`keep: true` in the structured AI review);
9. no high-risk or ambiguous topic (`safe_topic: true` in the structured AI review);
10. complete review, matching pool data and successful Python tests, Node tests and build.

`scripts/curation-audit.json` records every component result, the model, the review reason, the final eligibility of every candidate and a SHA-256 hash of the complete expected pool content and order. The **AI review** table in the PR description and Actions run summary shows the component score, decision, reason and source link. Components 8 and 9 are AI judgments and can be wrong; automatic publication explicitly accepts that risk. The previous pool can be restored by reverting the merge in Git history.

Unknown or duplicate IDs, invalid decisions, empty or overlong reasons, malformed responses, missing credentials, timeouts and API errors fail closed without a retry. Missing IDs trigger exactly one retry with only those candidates. An incomplete or invalid retry, a pool that does not match the audit, a changed pool while every candidate is rejected, or failed CI prevents publication. If every candidate is rejected, the existing pool must remain exactly unchanged and the PR contains only seen-data and audit updates.

Run the generator manually without AI review with:

```sh
npm run refresh-candidates
```

To make a real Mistral API request, first set `MISTRAL_API_KEY` in your local environment, optionally set `MISTRAL_MODEL`, and then run:

```sh
npm run refresh-candidates -- --review --review-file /tmp/goodnews-review.md --audit /tmp/goodnews-curation-audit.json
```

This reviewed command uses your API budget and can incur costs. The Markdown report and pending curation audit are written to the paths passed with `--review-file` and `--audit`. Finalization and automatic merging happen only in the workflow after successful CI.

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

Deploy the contents of `dist/` to an HTTPS host. The relative base URL supports both a domain root and a GitHub Pages project path. GitHub Actions runs the Python and Node tests plus the build on every push, pull request and manual dispatch, and deploys `main` to GitHub Pages on every push and manual dispatch.

## Add to the Home Screen

Open the deployed HTTPS URL on your phone:

- **iPhone or iPad:** open the site in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open the site in Chrome, open the browser menu, then tap **Install app** or **Add to Home screen**.
- **Desktop:** use the install icon in your browser's address bar when available.

The service worker is registered only in production builds. The app shell and visited same-origin assets are cached for offline use. Story data uses network-first loading with the last valid cached pool as fallback; the curated library is the final fallback.
