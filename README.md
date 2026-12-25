# Good news

A mobile-first good news reader built with React, TypeScript and Vite. The production build is an installable progressive web app (PWA) with offline support.

## Development

```sh
npm install
npm run dev
```

## Production build

```sh
npm run build
npm run preview
```

Deploy the contents of `dist/` to an HTTPS host. The relative base URL supports both a domain root and a GitHub Pages project path.

## Add to the Home Screen

Open the deployed HTTPS URL on your phone:

- **iPhone or iPad:** open the site in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** open the site in Chrome, open the browser menu, then tap **Install app** or **Add to Home screen**.
- **Desktop:** use the install icon in the browser's address bar when available.

The service worker is registered only in production builds. After the first successful visit, the app shell and visited same-origin assets are cached for offline use.
