import assert from "node:assert/strict";
import test from "node:test";
import { createSessionRecordProtection, hashSessionToken } from "./session-crypto.ts";
import { createFirestoreSessionPersistence } from "./session-firestore.ts";

const testSecret = "cd".repeat(32);
process.env._42GO_SESSION_SECRET = testSecret;

function firestore(seed = {}) {
  const documents = new Map(Object.entries(seed));
  const db = {
    collection: () => ({
      doc: (id) => id,
      get: async () => ({
        docs: [...documents].map(([id, data]) => ({ id, data: () => structuredClone(data) })),
      }),
    }),
    bulkWriter: () => ({
      set: async (id, data) => documents.set(id, structuredClone(data)),
      delete: async (id) => documents.delete(id),
      close: async () => {},
    }),
  };
  return { db, documents };
}

const bearer = `portal_${"c".repeat(64)}`;

test("the Firestore provider migrates active records in place and never saves plaintext credentials", async () => {
  const legacy = {
    nativeDoc: {
      collection: "native",
      payload: JSON.stringify({ key: bearer, access_token: "upstream-access" }),
    },
    refreshDoc: {
      collection: "refresh",
      payload: JSON.stringify({ key: "refresh-handle", refreshToken: "upstream-refresh" }),
    },
    cookieDoc: {
      collection: "calendar",
      payload: JSON.stringify({ key: "calendar-hash", cookies: [{ value: "upstream-cookie" }] }),
    },
    browserDoc: {
      collection: "transactions",
      payload: JSON.stringify({
        id: "transaction-id",
        session: { accessToken: bearer },
        code: "one-use-code",
      }),
    },
  };
  const { db, documents } = firestore(legacy);
  const persistence = createFirestoreSessionPersistence(db);
  const snapshot = await persistence.load();
  assert.equal(snapshot.native[0].key, hashSessionToken(bearer));
  assert.notEqual(hashSessionToken(bearer, "review"), snapshot.native[0].key);
  assert.equal(snapshot.native[0].access_token, "upstream-access");
  assert.equal(snapshot.transactions[0].session.accessToken, bearer);
  assert.equal(snapshot.refresh[0].refreshToken, "upstream-refresh");
  assert.equal(snapshot.calendar[0].cookies[0].value, "upstream-cookie");
  assert.deepEqual([...documents.keys()], Object.keys(legacy));
  for (const record of documents.values()) {
    assert.deepEqual(Object.keys(record).sort(), [
      "ciphertext",
      "collection",
      "iv",
      "tag",
      "version",
    ]);
    assert.equal(record.version, 1);
    for (const value of [
      bearer,
      "upstream-access",
      "upstream-refresh",
      "upstream-cookie",
      "one-use-code",
    ])
      assert.ok(!JSON.stringify(record).includes(value));
  }
  const reloaded = createFirestoreSessionPersistence(db);
  assert.deepEqual(await reloaded.load(), snapshot);
  const renewed = { ...snapshot.native[0], access_token: "rotated-upstream-access" };
  await reloaded.save({ ...snapshot, native: [renewed], transactions: [] });
  assert.ok(documents.has("nativeDoc"));
  assert.ok(!documents.has("browserDoc"));
  assert.deepEqual((await reloaded.load()).native, [renewed]);
  await assert.rejects(reloaded.save({ native: [{ key: bearer }] }), /must use a token hash/);
  assert.deepEqual((await reloaded.load()).native, [renewed]);
});

test("protected payloads reject a wrong secret, tampering, and document swaps", async () => {
  const protection = createSessionRecordProtection();
  const record = protection.seal("native", "original", { key: hashSessionToken(bearer) });
  assert.throws(() => protection.open("refresh", "original", record));
  assert.throws(() => protection.open("native", "different", record));
  const ciphertext = Buffer.from(record.ciphertext, "base64");
  ciphertext[0] ^= 1;
  assert.throws(() =>
    protection.open("native", "original", { ...record, ciphertext: ciphertext.toString("base64") }),
  );
  const { db, documents } = firestore({ original: record });
  process.env._42GO_SESSION_SECRET = "fe".repeat(32);
  try {
    await assert.rejects(createFirestoreSessionPersistence(db).load());
    assert.deepEqual(documents.get("original"), record);
  } finally {
    process.env._42GO_SESSION_SECRET = testSecret;
  }
});
