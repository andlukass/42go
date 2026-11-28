import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const source = (await readFile(new URL("./dev.mjs", import.meta.url), "utf8"))
  .replace(/^import .*;\n/gm, "")
  .replaceAll("import.meta.url", JSON.stringify(import.meta.url))
  .split("run().catch")[0];

for (const configured of ["https://example.test/42go", "", undefined]) {
  test(`dev:all selects the app URL independently of local backend startup (${configured ?? "unset"})`, () => {
    const env = configured === undefined ? {} : { EXPO_PUBLIC_42GO_OAUTH_URL: configured };
    let banner, services;
    runInNewContext(source, {
      process: { argv: ["node", "dev.mjs", "--all"], env, platform: "darwin", once() {} },
      createRequire: () => () => {},
      createDevTerminal: (text, names) => {
        banner = text;
        services = Array.from(names);
      },
    });
    assert.equal(env.EXPO_PUBLIC_42GO_OAUTH_URL, configured || "http://127.0.0.1:8787");
    assert.ok(banner.includes("Backend   http://127.0.0.1:8787"));
    assert.ok(banner.includes("3  Web       http://127.0.0.1:5173"));
    assert.deepEqual(services, ["Metro", "Backend", "Web"]);
    assert.ok(banner.includes(`App API   ${env.EXPO_PUBLIC_42GO_OAUTH_URL}`));
  });
}

test("dev:all launches Vite from the web workspace and stops its siblings on failure", async () => {
  const launched = [];
  const stopped = [];
  const env = {};
  const project = { argv: ["node", "dev.mjs", "--all"], env, platform: "darwin", once() {} };
  project.kill = (pid, signal) => stopped.push([pid, signal]);
  let healthChecks = 0;
  await runInNewContext(`${source}\nrun()`, {
    process: project,
    URL,
    fileURLToPath,
    dirname,
    join,
    AbortSignal,
    console: { log() {}, error() {} },
    createRequire: () => ({ resolve: (module) => `/repo/node_modules/${module}` }),
    createDevTerminal: () => ({ watch() {}, close() {}, recent() {} }),
    fetch: async () => ({
      ok: ++healthChecks > 1,
      json: async () => ({ service: "42go-sign-in" }),
    }),
    spawn: (_command, args, options) => {
      const child = Object.assign(new EventEmitter(), {
        pid: launched.length + 1,
        exitCode: null,
        signalCode: null,
        kill: (signal) => stopped.push([child.pid, signal]),
      });
      launched.push({ args: Array.from(args), options, child });
      return child;
    },
  });
  assert.deepEqual(
    launched.map(({ child }) => child.devService),
    ["Backend", "Web", "Metro"],
  );
  assert.deepEqual(launched[0].args, ["../../scripts/dev-functions.mjs"]);
  const web = launched[1];
  assert.equal(web.options.cwd, fileURLToPath(new URL("../../web/", import.meta.url)));
  assert.deepEqual(web.args, [
    "/repo/node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "5173",
    "--strictPort",
  ]);
  web.child.exitCode = 1;
  web.child.emit("exit", 1);
  assert.equal(project.exitCode, 1);
  assert.deepEqual(stopped, [
    [1, "SIGTERM"],
    [-3, "SIGTERM"],
  ]);
});
