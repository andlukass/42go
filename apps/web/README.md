# 42go web

This React app provides the public 42go download page.

From the repository root, run `npm install` to install workspace dependencies,
`npm run dev:web` to start Vite, or `npm run build:web` to write a static build to
`apps/web/dist`.

`npm run dev:all` starts the page at `http://127.0.0.1:5173` alongside Metro and the
Firebase emulators. Use **3** in the terminal panel to view Vite logs.

Update the store destinations in `src/App.tsx` when the app listings are available.
The current links open the general Google Play and App Store pages.

The legal documents have standalone URLs at `/terms/` and `/privacy/`.
The production build emits an HTML page for each URL, so direct visits work on
static hosts that serve directory index files.

Set `_42GO_FIREBASE_PROJECT` in the ignored `.env.deploy.local` at the
repository root, then run `npm run deploy:web`. Firebase builds the site and
publishes `apps/web/dist` to the `get42go` Hosting site using
`firebase.web.json`.

See [the web design guidelines](design.md) for layout and presentation.
