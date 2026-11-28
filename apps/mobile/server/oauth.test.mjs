import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("./oauth.mjs", import.meta.url), "utf8")
  .replace(/^import .*;\n/gm, "")
  .replace("export async function handle", "async function handle");
const cdn = "https://cdn.intra.42.fr";
const photo = `${cdn}/users/hash/student.jpg`;
const auth = "Bearer portal_session";

function broker({ profileId = 42, profileStatus = 200 } = {}) {
  const calls = [];
  const handle = runInNewContext(`${source}\nhandle`, {
    process: { env: {} },
    URL,
    Buffer,
    handlePortal: async () => false,
    portalIdentity: (req) =>
      req.headers.authorization === auth
        ? { id: 42, accessToken: "web-token", cookieSession: "web-cookies" }
        : undefined,
    readWebProfile: async (session, id) => {
      calls.push({ id });
      assert.equal(session.accessToken, "web-token");
      return Response.json(
        { id: profileId },
        { status: profileStatus, headers: { "Retry-After": "7" } },
      );
    },
    webProfileImage: () => ({ link: photo }),
    readPortalImage: async (session, url) => {
      calls.push({ url: url.href });
      assert.equal(session, "web-cookies");
      return {
        body: Buffer.from("image"),
        contentType: /\.gif$/i.test(url.pathname)
          ? "image/gif"
          : url.pathname.endsWith(".svg")
            ? "image/svg+xml"
            : "image/jpeg",
        status: 200,
      };
    },
  });
  return {
    calls,
    async request(url, authorization = auth) {
      const result = { headers: {} };
      await handle(
        { url, method: "GET", headers: { authorization } },
        {
          setHeader(name, value) {
            result.headers[name] = value;
          },
          writeHead(status) {
            result.status = status;
          },
          end(raw) {
            result.body = JSON.parse(raw);
          },
        },
      );
      return result;
    },
  };
}
test("search photos use the exact CDN source and the signed-in portal cookie session", async () => {
  const service = broker();
  const sourcePath = `/search-photo?${new URLSearchParams({ source: photo })}`;
  const response = await service.request(sourcePath);
  assert.equal(response.status, 200);
  assert.equal(response.body.source, photo);
  assert.match(response.body.uri, /^data:image\/jpeg;base64,/);
  assert.deepEqual(service.calls, [{ url: photo }]);
  assert.equal((await service.request(sourcePath, "Bearer foreign-token")).status, 401);
});

test("GIF avatars pass through the authenticated image broker unchanged", async () => {
  const service = broker();
  for (const extension of ["gif", "GIF"]) {
    const source = `${cdn}/users/hash/carolsan.${extension}`;
    const response = await service.request(`/search-photo?${new URLSearchParams({ source })}`);
    assert.equal(response.status, 200);
    assert.equal(
      response.body.uri,
      `data:image/gif;base64,${Buffer.from("image").toString("base64")}`,
    );
    assert.equal(service.calls.at(-1).url, source);
  }
});

test("search photos accept uppercase file extensions without changing the CDN URL", async () => {
  const service = broker();
  for (const extension of ["JPG", "JPEG", "PNG", "WEBP"]) {
    const source = `${cdn}/users/hash/student-.${extension}`;
    const response = await service.request(`/search-photo?${new URLSearchParams({ source })}`);
    assert.equal(response.status, 200);
    assert.equal(response.body.source, source);
    assert.equal(service.calls.at(-1).url, source);
  }
});

test("search photos reject arbitrary hosts, paths and duplicate sources", async () => {
  const service = broker();
  for (const source of [
    "https://evil.example/users/photo.jpg",
    "http://cdn.intra.42.fr/users/photo.jpg",
    "https://user@cdn.intra.42.fr/users/photo.jpg",
    `${cdn}/private/photo.jpg`,
    `${cdn}/users/photo.jpg?secret=1`,
  ]) {
    assert.equal(
      (await service.request(`/search-photo?${new URLSearchParams({ source })}`)).status,
      400,
    );
  }
  assert.equal((await service.request("/search-photo?source=a&source=b")).status, 400);
  assert.equal(service.calls.length, 0);
});

test("avatars resolve through the signed-in web identity and reject another user's photo", async () => {
  const service = broker({ profileId: 2 });
  const response = await service.request("/avatar?userId=2&size=full");
  assert.equal(response.status, 200);
  assert.equal(response.body.userId, 2);
  assert.equal(response.body.size, "full");
  assert.deepEqual(service.calls, [{ id: "2" }, { url: photo }]);
  assert.equal((await service.request("/avatar?userId=3")).status, 502);
  const limited = await broker({ profileStatus: 429 }).request("/avatar");
  assert.equal(limited.status, 429);
  assert.equal(limited.headers["Retry-After"], "7");
});

test("achievement images use the same cookie session and legacy application OAuth is gone", async () => {
  const service = broker();
  const response = await service.request("/achievement-icon?path=/achievement/image/1/badge.svg");
  assert.equal(response.status, 200);
  assert.match(response.body.uri, /^data:image\/svg\+xml;base64,/);
  assert.equal((await service.request("/authorize")).status, 404);
});
