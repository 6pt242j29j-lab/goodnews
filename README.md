# Good news

A mobile-first good news reader built with React, TypeScript and Vite. The production build is an installable progressive web app (PWA) with offline support.

## Features

- A curated library of 20 stories with visible source links.
- Configurable 1–12 hour refresh timer with slower draggable up/down words and hour labels above.
- Configurable 1–15 stories per refresh with draggable up/down words.
- Sticky iPhone-friendly confirmation with safe-area support and 44 px touch targets.
- A reset screen that stays open until the reader chooses new stories or a quote.
- A sourced nature quote after every reset, always included as an article with philosopher context.
- Local Pexels photographs matched to each story, with image context, photographer credits and license links.
- Country preferences and settings persisted in `localStorage`.
- A text-only interface without emojis, using plain labels and a simple SVG image placeholder.

The story library is curated and rotates through subsequent selections; it does not fetch live news. Stock photographs do not necessarily depict the exact event or location in the article. See `public/images/stories/ATTRIBUTION.md` for full credits and context.

## Development

```sh
npm install
npm run dev
```

## Tests and production build

```sh
npm test
npm run build
npm run preview
```

Deploy the contents of `dist/` to an HTTPS host. The relative base URL supports both a domain root and a GitHub Pages project path. GitHub Actions runs the tests and build on every push and pull request, and deploys `main` to GitHub Pages.

## Add to the Home Screen

Open the deployed HTTPS URL on your phone:

- **iPhone or iPad:** open the site in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open the site in Chrome, open the browser menu, then tap **Install app** or **Add to Home screen**.
- **Desktop:** use the install icon in the browser's address bar when available.

The service worker is registered only in production builds. After the first successful visit, the app shell and visited same-origin assets are cached for offline use.
