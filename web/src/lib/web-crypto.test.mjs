import {
  AES_GCM_IV_BYTES,
  deriveAesGcmKey,
  MAX_PBKDF2_ITERATIONS,
  MIN_PBKDF2_ITERATIONS,
  openStringWithPassphrase,
  openWithPassphrase,
  PBKDF2_SALT_BYTES,
  sealStringWithPassphrase,
  sealWithPassphrase,
  secureRandomBytes,
  secureRandomHex,
  secureRandomUUID,
  WebCryptoError,
} from "./web-crypto.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(LIB_DIR, "..");

function listProductionSourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listProductionSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name) && !/\.(test|bench)\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test("CSPRNG generates exact lengths, unique outputs, and valid RFC 9562 v4 UUIDs", () => {
  const a = secureRandomBytes(PBKDF2_SALT_BYTES);
  const b = secureRandomBytes(PBKDF2_SALT_BYTES);
  assert.equal(a.byteLength, 16);
  assert.equal(b.byteLength, 16);
  assert.notDeepEqual(a, b);

  const hex = secureRandomHex(16);
  assert.match(hex, /^[0-9a-f]{32}$/);

  const uuid = secureRandomUUID();
  assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

  for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 65537]) {
    assert.throws(
      () => secureRandomBytes(bad),
      (err) => err instanceof WebCryptoError && err.code === "INVALID_PARAMETER",
    );
  }
});

test("secureRandomUUID falls back to crypto.getRandomValues when crypto.randomUUID is absent and fails closed without CSPRNG", () => {
  const fakeCryptoOnlyBytes = {
    getRandomValues(buf) {
      return globalThis.crypto.getRandomValues(buf);
    },
  };
  const uuid = secureRandomUUID(fakeCryptoOnlyBytes);
  assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

  assert.throws(
    () => secureRandomBytes(16, null),
    (err) => err instanceof WebCryptoError && err.code === "CSPRNG_UNAVAILABLE",
  );
  assert.throws(
    () => secureRandomUUID({}),
    (err) => err instanceof WebCryptoError && err.code === "CSPRNG_UNAVAILABLE",
  );
});

test("web/src production code contains zero Math.random calls", () => {
  const offenders = [];
  for (const file of listProductionSourceFiles(SRC_DIR)) {
    const content = fs.readFileSync(file, "utf8");
    if (/\bMath\.random\b/.test(content)) {
      offenders.push(path.relative(SRC_DIR, file).replace(/\\/g, "/"));
    }
  }
  assert.deepEqual(offenders, [], `Forbidden Math.random found in: ${offenders.join(", ")}`);
});

test("deriveAesGcmKey produces a non-extractable 256-bit AES-GCM CryptoKey", async () => {
  const salt = secureRandomBytes(PBKDF2_SALT_BYTES);
  const key = await deriveAesGcmKey("correct-horse-battery-staple", salt, MIN_PBKDF2_ITERATIONS);
  assert.equal(key.type, "secret");
  assert.equal(key.extractable, false);
  assert.equal(key.algorithm.name, "AES-GCM");
  assert.equal(key.algorithm.length, 256);
  assert.deepEqual([...key.usages].sort(), ["decrypt", "encrypt"]);

  await assert.rejects(() => globalThis.crypto.subtle.exportKey("raw", key));
});

test("AES-256-GCM + PBKDF2 seals and opens UTF-8 payloads with fresh random Salt and IV per call", async () => {
  const plaintext = "機密メモ: API鍵=sk-test-12345 / <script>alert(1)</script> 🔐";
  const pass = "Passphrase!2027#Liminwall";

  const env1 = await sealWithPassphrase(plaintext, pass, { aad: "storage:secret-note" });
  const env2 = await sealWithPassphrase(plaintext, pass, { aad: "storage:secret-note" });

  assert.equal(env1.v, 1);
  assert.equal(env1.alg, "AES-256-GCM");
  assert.equal(env1.kdf, "PBKDF2-SHA-256");
  assert.equal(env1.iter, MIN_PBKDF2_ITERATIONS);
  assert.notEqual(env1.salt, env2.salt);
  assert.notEqual(env1.iv, env2.iv);
  assert.notEqual(env1.ct, env2.ct);

  assert.equal(Buffer.from(env1.salt, "base64url").byteLength, PBKDF2_SALT_BYTES);
  assert.equal(Buffer.from(env1.iv, "base64url").byteLength, AES_GCM_IV_BYTES);
  assert.ok(Buffer.from(env1.ct, "base64url").byteLength >= Buffer.byteLength(plaintext, "utf8") + 16);

  const opened = await openWithPassphrase(env1, pass, { aad: "storage:secret-note" });
  assert.equal(opened, plaintext);

  const serialized = await sealStringWithPassphrase("", pass);
  assert.equal(await openStringWithPassphrase(serialized, pass), "");
});

test("AES-GCM rejects wrong passphrase, tampered salt/iv/ciphertext, and mismatched AAD without leaking secrets", async () => {
  const secretPlaintext = "TOP_SECRET_VALUE_998877";
  const pass = "MasterSecretPassphrase!99";
  const env = await sealWithPassphrase(secretPlaintext, pass, { aad: "slot:alpha" });

  await assert.rejects(
    () => openWithPassphrase(env, "WrongPassphrase!00", { aad: "slot:alpha" }),
    (err) => {
      assert.ok(err instanceof WebCryptoError);
      assert.equal(err.code, "DECRYPT_FAILED");
      assert.ok(!err.message.includes(secretPlaintext));
      assert.ok(!err.message.includes("WrongPassphrase!00"));
      return true;
    },
  );

  await assert.rejects(
    () => openWithPassphrase(env, pass, { aad: "slot:beta" }),
    (err) => err instanceof WebCryptoError && err.code === "DECRYPT_FAILED",
  );
  await assert.rejects(
    () => openWithPassphrase(env, pass),
    (err) => err instanceof WebCryptoError && err.code === "DECRYPT_FAILED",
  );

  for (const field of ["ct", "iv", "salt"]) {
    const raw = Buffer.from(env[field], "base64url");
    raw[0] ^= 0x01;
    const tampered = { ...env, [field]: raw.toString("base64url") };
    await assert.rejects(
      () => openWithPassphrase(tampered, pass, { aad: "slot:alpha" }),
      (err) => err instanceof WebCryptoError && err.code === "DECRYPT_FAILED",
    );
  }
});

test("fail-closed validation rejects weak/DoS iteration counts, malformed envelopes, empty passphrases, and missing SubtleCrypto", async () => {
  const env = await sealWithPassphrase("hello", "ValidPassphrase123!");

  await assert.rejects(
    () => sealWithPassphrase("hello", ""),
    (err) => err instanceof WebCryptoError && err.code === "INVALID_PARAMETER",
  );
  await assert.rejects(
    () => sealWithPassphrase("hello", "ValidPassphrase123!", { iterations: MIN_PBKDF2_ITERATIONS - 1 }),
    (err) => err instanceof WebCryptoError && err.code === "INVALID_PARAMETER",
  );
  await assert.rejects(
    () => sealWithPassphrase("hello", "ValidPassphrase123!", { iterations: MAX_PBKDF2_ITERATIONS + 1 }),
    (err) => err instanceof WebCryptoError && err.code === "INVALID_PARAMETER",
  );

  const badEnvelopes = [
    { ...env, v: 2 },
    { ...env, alg: "AES-CBC" },
    { ...env, kdf: "SHA-256" },
    { ...env, iter: 1000 },
    { ...env, iter: MAX_PBKDF2_ITERATIONS + 1 },
    { ...env, iter: Number.NaN },
    { ...env, salt: Buffer.alloc(15).toString("base64url") },
    { ...env, iv: Buffer.alloc(11).toString("base64url") },
    { ...env, ct: Buffer.alloc(15).toString("base64url") },
    { ...env, ct: "!!!not_base64url!!!" },
  ];

  for (const bad of badEnvelopes) {
    await assert.rejects(
      () => openWithPassphrase(bad, "ValidPassphrase123!"),
      (err) => err instanceof WebCryptoError && err.code === "INVALID_ENVELOPE",
    );
  }

  await assert.rejects(
    () => openStringWithPassphrase("{not-json", "ValidPassphrase123!"),
    (err) => err instanceof WebCryptoError && err.code === "INVALID_ENVELOPE",
  );

  const noSubtleCrypto = {
    getRandomValues(buf) {
      return globalThis.crypto.getRandomValues(buf);
    },
  };
  await assert.rejects(
    () => sealWithPassphrase("hello", "ValidPassphrase123!", { cryptoProvider: noSubtleCrypto }),
    (err) => err instanceof WebCryptoError && err.code === "SUBTLE_CRYPTO_UNAVAILABLE",
  );
});
