import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";

const cwd = new URL("../", import.meta.url);
async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}
async function launch(origin) {
  const child = spawn(process.execPath, ["scripts/dev.mjs", "--help"], {
    cwd,
    env: {
      ...process.env,
      EXPO_PUBLIC_42GO_OAUTH_URL: origin,
      EXPO_PUBLIC_42GO_DEMO: "0",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (data) => {
    output += data;
  });
  child.stderr.on("data", (data) => {
    output += data;
  });
  const timeout = setTimeout(() => child.kill("SIGKILL"), 15000);
  const [code] = await once(child, "exit");
  clearTimeout(timeout);
  return { code, output };
}

test("mobile start requires the Firebase Hosting port when starting a local API", async () => {
  const reserve = createServer();
  const origin = await listen(reserve);
  await new Promise((resolve) => reserve.close(resolve));
  const { code, output } = await launch(origin);
  assert.equal(code, 1, output);
  assert.match(output, /Use port 8787 to start the local Firebase API/);
  assert.ok(!output.includes("Usage"), output);
});

test("mobile start reuses a healthy backend and leaves that independently started server running", async () => {
  const server = createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ service: "42go-sign-in" }));
  });
  const origin = await listen(server);
  try {
    const { code, output } = await launch(origin);
    assert.equal(code, 0, output);
    assert.ok(!output.includes("Sign-in service listening"), output);
    assert.equal((await fetch(`${origin}/health`)).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("an occupied port that is not our backend fails before starting Metro", async () => {
  const server = createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ service: "another-app" }));
  });
  const origin = await listen(server);
  try {
    const { code, output } = await launch(origin);
    assert.equal(code, 1, output);
    assert.match(output, /Use port 8787 to start the local Firebase API/);
    assert.ok(!output.includes("Usage"), output);
    assert.equal((await fetch(`${origin}/health`)).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
