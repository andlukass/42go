# 42go API

Nest hosts the existing allow-listed portal API as Firebase HTTPS Function `api`
(2nd generation, Node 22, europe-west1). Firebase Hosting site `api-intra` rewrites
requests to that Function. The site must be created in the selected Firebase
project before deployment. Local development creates no cloud resources.

## Local development

From the repository root:

```sh
npm ci
npm run dev:functions
# Or start Metro, Vite, and the emulators together:
npm run dev:all
```

Install Java 21+ for Firestore. The script builds the backend and starts Functions
on 5001, Firestore on 8080, Hosting/API on 8787 and Emulator UI on 4000. It uses
`demo-42go` by default; `_42GO_FIREBASE_PROJECT` overrides the project ID.
Stop an existing emulator suite before starting `dev:all`.

`dev:all` sets `EXPO_PUBLIC_42GO_OAUTH_URL=http://127.0.0.1:8787` for the iOS
simulator. Physical devices require an HTTPS proxy, a reachable address and
`_42GO_PUBLIC_ORIGIN` matching that browser-facing origin. The
`npm run login:mobile` alias starts the same Nest API and Firebase emulators.

The local Firebase emulator accepts both 42 accounts and the `test` review
account. Its fictional data is stored in the same Firestore Emulator as the
other local data. Optional review credentials and portrait configuration are
read from `apps/mobile/.env`.

The startup script generates a local `_42GO_SESSION_SECRET` in the ignored
`apps/functions/.secret.local` once and preserves it across restarts. The file uses mode `0600` and is excluded from Functions uploads.
Account passwords are transient and never persisted. Production gets the session secret from Firebase Secret Manager. Upstream
reads use each account’s web session.

Emulator data is exported on graceful shutdown to ignored `.firebase/emulator-data`
and imported on the next start. It contains sensitive authentication records;
do not publish or commit it. Backend source edits are rebuilt automatically and the emulator reloads the Function.

## Sessions and concurrency

The Nest API issues and verifies opaque app tokens. Native and review tokens
are looked up by an HMAC-SHA-256 digest. The app sends its token via the
HTTPS API and only the backend can derive the lookup key.

The `42go_sessions` records are authenticated and encrypted with AES-256-GCM.
This protects the upstream access and refresh grants, portal cookies, and
short-lived browser exchanges the backend must recover. Encryption and lookup
keys are derived separately from `_42GO_SESSION_SECRET`. Firestore rules deny
client access. Each request reloads the snapshot and reconstructs the runtime
maps. The first read under the updated Function migrates legacy documents in
place and preserves active native sessions. Existing backup or emulator export
files are unaffected by this migration.

The initial deployment deliberately uses one concurrent request and one instance.
A Firestore transaction lease also serializes instances during restarts/deployments,
so refresh rotation and one-use exchanges cannot race. The function waits for
persistence and lease release before returning. The lease expires after 180 seconds
if the process crashes (the request deadline is 120 seconds).

`shortcut:` This first adapter reloads the full session collection and serializes
all requests. Before increasing capacity, replace snapshots with per-session reads
and per-session distributed locks; do not simply raise concurrency/maxInstances.

## Deployment preparation

Build with `npm run build --workspace @42go/functions`. The bundle includes
shared source, copies login assets and installs only the declared runtime packages;
no Chrome binary is needed. Configure Hosting site `api-intra` in the API's
Firebase project. Set `_42GO_PUBLIC_ORIGIN` to the Hosting origin in the ignored
`apps/functions/.env.<api-project>` file. Set a 32-byte hexadecimal `_42GO_SESSION_SECRET` in that project's Firebase Secret
Manager before deploying the Function. For the initial session secret, run
`firebase functions:secrets:set _42GO_SESSION_SECRET --project <api-project>`
and enter a securely generated value at the prompt. Keep the value stable across
deployments. Set `_42GO_FIREBASE_PROJECT` in the environment or in the ignored
`.env.deploy.local` file at the repository root. Changing the session secret without re-encrypting existing records prevents the API
from reading them. Run the following from the repository root to publish the
`api` Function and its configured Hosting site.

```sh
npm run deploy:api
```

The command publishes the API and Hosting. Manage Firestore rules separately.
After deploying, verify `GET /health` on the Hosting URL and test sign-in end to end.

## Production review account

Bind the existing `REVIEW_USERNAME`, `REVIEW_PASSWORD`, and `REVIEW_PORTRAITS_BUCKET`
values in Firebase Secret Manager for the API project. Grant the API runtime
read access to the `review-portraits-v1/` objects in that bucket. The mobile
bundle only needs the API URL.

From the repository root, run `npm run review:seed:production` with an active
`gcloud` session before deploying the API. This uses the project configured
in `.env.deploy.local` and seeds the fictional catalog without replacing an
existing catalog. Login still initializes the dated agenda and logtime.
Production stores the fictional data in `42go_review` and opaque session hashes
in `42go_review_sessions`. Keep direct Firestore client access to both denied.
