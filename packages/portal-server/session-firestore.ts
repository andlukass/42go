import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  createSessionRecordProtection,
  hashSessionToken,
  nativeSessionToken,
} from "./session-crypto.ts";
import type { SessionPersistence, SessionSnapshot } from "./session-storage.ts";

function recordIdentifier(record: unknown) {
  const { key, id } = (record ?? {}) as { key?: unknown; id?: unknown };
  const identifier = key ?? id;
  if (typeof identifier !== "string" || !identifier)
    throw new Error("Invalid session record identifier.");
  return identifier;
}

export function sessionDatabase() {
  if (!getApps().length) initializeApp();
  return getFirestore();
}
export function createFirestoreSessionPersistence(db = sessionDatabase()): SessionPersistence {
  const protection = createSessionRecordProtection();
  const records = db.collection("42go_sessions");
  let previous = new Map<string, string>();
  return {
    description: "Private Firestore sessions",
    async load() {
      const snapshot: SessionSnapshot = {};
      const docs = await records.get();
      const known = new Map<string, string>();
      const migrations: { id: string; record: ReturnType<typeof protection.seal> }[] = [];
      for (const doc of docs.docs) {
        const data = doc.data();
        const name: unknown = data.collection;
        if (
          name !== "native" &&
          name !== "refresh" &&
          name !== "calendar" &&
          name !== "transactions"
        )
          continue;
        let record: unknown;
        if (data.version === undefined && typeof data.payload === "string") {
          // Migrate the old document in place, preserving active sessions and pending exchanges.
          record = JSON.parse(data.payload);
          if (name === "native" && record && typeof record === "object" && "key" in record) {
            const raw = record.key;
            if (typeof raw === "string" && nativeSessionToken.test(raw))
              record = { ...record, key: hashSessionToken(raw) };
          }
          migrations.push({ id: doc.id, record: protection.seal(name, doc.id, record) });
        } else {
          record = protection.open(name, doc.id, data);
        }
        known.set(protection.id(name, recordIdentifier(record)), doc.id);
        snapshot[name] ??= [];
        snapshot[name].push(record);
      }
      if (migrations.length) {
        const writer = db.bulkWriter();
        const writes = migrations.map(({ id, record }) => writer.set(records.doc(id), record));
        await Promise.all([writer.close(), ...writes]);
      }
      previous = known;
      return snapshot;
    },
    async save(snapshot) {
      const next = new Map<string, string>();
      const updates: { id: string; record: ReturnType<typeof protection.seal> }[] = [];
      for (const [collection, entries] of Object.entries(snapshot)) {
        for (const entry of entries) {
          const identifier = recordIdentifier(entry);
          if (collection === "native" && !/^[a-f0-9]{64}$/.test(identifier))
            throw new Error("Native session records must use a token hash.");
          const index = protection.id(collection, identifier);
          const id = previous.get(index) ?? index;
          next.set(index, id);
          updates.push({ id, record: protection.seal(collection, id, entry) });
        }
      }
      const writer = db.bulkWriter();
      const writes = updates.map(({ id, record }) => writer.set(records.doc(id), record));
      for (const [index, id] of previous)
        if (!next.has(index)) writes.push(writer.delete(records.doc(id)));
      await Promise.all([writer.close(), ...writes]);
      previous = next;
    },
  };
}
