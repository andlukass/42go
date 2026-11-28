import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const project = process.env._42GO_FIREBASE_PROJECT;
if (!project?.trim()) {
  console.error("Set _42GO_FIREBASE_PROJECT in the environment or .env.deploy.local.");
  process.exit(1);
}

const target = process.argv[2];
const deployArgs = {
  api: ["--only", "functions:42go-api:api,hosting"],
  web: ["--config", "firebase.web.json", "--only", "hosting"],
};
if (target !== "api" && target !== "web") {
  console.error("Choose the api or web deploy target.");
  process.exit(1);
}

const require = createRequire(import.meta.url);
const deploy = spawnSync(
  process.execPath,
  [
    require.resolve("firebase-tools/lib/bin/firebase.js"),
    "deploy",
    ...deployArgs[target],
    "--project",
    project,
    "--non-interactive",
  ],
  { stdio: "inherit" },
);
if (deploy.error) throw deploy.error;
process.exitCode = deploy.status ?? 1;
