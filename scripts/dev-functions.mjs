import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

const root = resolve(import.meta.dirname, "..");
const mobileConfig = resolve(root, "apps/mobile/.env");
if (existsSync(mobileConfig)) {
  const config = parseEnv(readFileSync(mobileConfig, "utf8"));
  for (const key of ["REVIEW_USERNAME", "REVIEW_PASSWORD", "REVIEW_PORTRAITS_BUCKET"]) {
    if (config[key] !== undefined) process.env[key] ??= config[key];
  }
}
process.env.REVIEW_FIREBASE_PROJECT = process.env._42GO_FIREBASE_PROJECT || "demo-42go";
if (process.env.EXPO_PUBLIC_42GO_OAUTH_URL) {
  process.env._42GO_PUBLIC_ORIGIN ||= new URL(process.env.EXPO_PUBLIC_42GO_OAUTH_URL).origin;
}
mkdirSync(resolve(root, ".firebase"), { recursive: true, mode: 0o700 });
chmodSync(resolve(root, ".firebase"), 0o700);
// Preserve local secrets across emulator restarts.
const secretsPath = resolve(root, "apps/functions/.secret.local");
const originalSecrets = existsSync(secretsPath) ? readFileSync(secretsPath, "utf8") : "";
let localSecrets = originalSecrets;
const reviewSecrets = {
  REVIEW_USERNAME: process.env.REVIEW_USERNAME ?? "test",
  REVIEW_PASSWORD: process.env.REVIEW_PASSWORD ?? "123456",
  REVIEW_PORTRAITS_BUCKET: process.env.REVIEW_PORTRAITS_BUCKET ?? "",
};
for (const [key, value] of Object.entries(reviewSecrets)) {
  localSecrets = localSecrets.replace(new RegExp(`^${key}=.*\r?\n?`, "gm"), "");
  localSecrets = `${localSecrets.trimEnd()}\n${key}=${JSON.stringify(value)}\n`;
}
const savedSessionSecret = parseEnv(localSecrets)._42GO_SESSION_SECRET;
if (savedSessionSecret === undefined)
  localSecrets = `${localSecrets.trimEnd()}\n_42GO_SESSION_SECRET=${randomBytes(32).toString("hex")}\n`;
else if (!/^[a-fA-F0-9]{64}$/.test(savedSessionSecret))
  throw new Error(
    "Set a 32-byte hexadecimal _42GO_SESSION_SECRET in apps/functions/.secret.local.",
  );
if (existsSync(secretsPath)) chmodSync(secretsPath, 0o600);
if (localSecrets !== originalSecrets) writeFileSync(secretsPath, localSecrets, { mode: 0o600 });
const run = (args) =>
  spawn(process.execPath, args, { cwd: root, stdio: "inherit", env: process.env });
const compiled = spawn("npm", ["run", "build", "--workspace", "@42go/functions"], {
  cwd: root,
  stdio: "inherit",
});
compiled.once("exit", (code) => {
  if (code) {
    process.exitCode = code;
    return;
  }
  const watcher = spawn(process.execPath, ["build.mjs", "--watch"], {
    cwd: resolve(root, "apps/functions"),
    stdio: "inherit",
  });
  const child = run([
    "node_modules/firebase-tools/lib/bin/firebase.js",
    "emulators:start",
    "--only",
    "functions,firestore,hosting",
    "--export-on-exit",
    ".firebase/emulator-data",
    ...(existsSync(resolve(root, ".firebase/emulator-data/firebase-export-metadata.json"))
      ? ["--import", ".firebase/emulator-data"]
      : []),
    "--project",
    process.env._42GO_FIREBASE_PROJECT || "demo-42go",
  ]);
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => {
      watcher.kill(signal);
      child.kill(signal);
    });
  child.once("exit", (code) => {
    watcher.kill();
    process.exitCode = code || 0;
  });
});
