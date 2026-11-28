import { Firestore } from "@google-cloud/firestore";

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const seedProduction = process.argv.includes("--production");
const projectId = seedProduction
  ? process.env._42GO_FIREBASE_PROJECT
  : emulator
    ? (process.env.REVIEW_FIREBASE_PROJECT ?? process.env.GCLOUD_PROJECT)
    : process.env.GCLOUD_PROJECT;

if (emulator) {
  if (
    seedProduction ||
    !/^(?:localhost|127\.0\.0\.1):[1-9]\d{0,4}$/.test(emulator) ||
    !/^demo-[a-z0-9-]+$/.test(projectId ?? "")
  )
    throw new Error("Use a loopback Firestore emulator and a demo project for review.");
} else if (
  !projectId ||
  /^demo-/.test(projectId) ||
  (!seedProduction &&
    !(
      process.env._42GO_FUNCTIONS === "1" &&
      process.env.REVIEW_USERNAME &&
      process.env.REVIEW_PASSWORD
    ))
) {
  throw new Error("Production review requires configured credentials or an explicit seed.");
}

export const db = new Firestore({ projectId });
export const reviewCollection = emulator ? "review" : "42go_review";
export const reviewSessions = emulator ? "reviewSessions" : "42go_review_sessions";
