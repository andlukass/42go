import { execFileSync } from "node:child_process";
import { OAuth2Client } from "google-auth-library";
import { seedCatalog } from "../apps/mobile/server/review/seed.ts";
import { db } from "../apps/mobile/server/review/store.ts";

async function seed() {
  const accessToken = execFileSync("gcloud", ["auth", "print-access-token"], {
    encoding: "utf8",
  }).trim();
  const authClient = new OAuth2Client();
  authClient.setCredentials({ access_token: accessToken });
  db.settings({ authClient });
  await seedCatalog();
  console.log("Production review catalog initialized.");
}

try {
  await seed();
} finally {
  await db.terminate();
}
