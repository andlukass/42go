import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

export const nativeSessionToken = /^portal_[a-f0-9]{64}$/;

function key(purpose: string) {
  const secret = process.env._42GO_SESSION_SECRET ?? "";
  if (!/^[a-fA-F0-9]{64}$/.test(secret))
    throw new Error("Configure _42GO_SESSION_SECRET as a 32-byte hexadecimal secret.");
  return Buffer.from(
    hkdfSync("sha256", Buffer.from(secret, "hex"), "42go sessions v1", purpose, 32),
  );
}

export function hashSessionToken(token: string, audience: "native" | "review" = "native") {
  return createHmac("sha256", key(`bearer:${audience}`))
    .update(token)
    .digest("hex");
}

export function createSessionRecordProtection() {
  const encryptionKey = key("record encryption");
  const indexKey = key("record index");
  return {
    id(collection: string, identifier: string) {
      return createHmac("sha256", indexKey).update(`${collection}:${identifier}`).digest("hex");
    },
    seal(collection: string, id: string, record: unknown) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
      cipher.setAAD(Buffer.from(`1:${collection}:${id}`));
      const ciphertext = Buffer.concat([
        cipher.update(JSON.stringify(record), "utf8"),
        cipher.final(),
      ]);
      return {
        version: 1,
        collection,
        iv: iv.toString("base64"),
        tag: cipher.getAuthTag().toString("base64"),
        ciphertext: ciphertext.toString("base64"),
      };
    },
    open(collection: string, id: string, document: Record<string, unknown>): unknown {
      const { version, iv, tag, ciphertext } = document;
      if (
        version !== 1 ||
        typeof iv !== "string" ||
        typeof tag !== "string" ||
        typeof ciphertext !== "string" ||
        Buffer.from(iv, "base64").length !== 12
      )
        throw new Error("Invalid protected session record.");
      const decipher = createDecipheriv("aes-256-gcm", encryptionKey, Buffer.from(iv, "base64"), {
        authTagLength: 16,
      });
      decipher.setAAD(Buffer.from(`1:${collection}:${id}`));
      decipher.setAuthTag(Buffer.from(tag, "base64"));
      return JSON.parse(
        Buffer.concat([
          decipher.update(Buffer.from(ciphertext, "base64")),
          decipher.final(),
        ]).toString("utf8"),
      );
    },
  };
}
