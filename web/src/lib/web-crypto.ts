export const PBKDF2_SALT_BYTES = 16;
export const AES_GCM_IV_BYTES = 12;
export const AES_GCM_TAG_BITS = 128;
export const AES_GCM_TAG_BYTES = 16;
export const MIN_PBKDF2_ITERATIONS = 600_000;
export const MAX_PBKDF2_ITERATIONS = 10_000_000;
const MAX_CSPRNG_BYTES = 65_536;

export type WebCryptoErrorCode =
  | "CSPRNG_UNAVAILABLE"
  | "SUBTLE_CRYPTO_UNAVAILABLE"
  | "INVALID_PARAMETER"
  | "INVALID_ENVELOPE"
  | "ENCRYPT_FAILED"
  | "DECRYPT_FAILED";

export class WebCryptoError extends Error {
  readonly code: WebCryptoErrorCode;

  constructor(code: WebCryptoErrorCode, message: string) {
    super(message);
    this.name = "WebCryptoError";
    this.code = code;
  }
}

export interface CryptoProviderLike {
  getRandomValues?: <T extends ArrayBufferView>(array: T) => T;
  randomUUID?: () => string;
  subtle?: SubtleCrypto;
}

export interface SealedWebPayloadV1 {
  v: 1;
  alg: "AES-256-GCM";
  kdf: "PBKDF2-SHA-256";
  iter: number;
  salt: string;
  iv: string;
  ct: string;
}

export interface SealOptions {
  aad?: string;
  iterations?: number;
  cryptoProvider?: CryptoProviderLike | null;
}

export interface OpenOptions {
  aad?: string;
  cryptoProvider?: CryptoProviderLike | null;
}

const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function toOwnedBytes(view: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let out = "";
  const len = bytes.byteLength;
  let i = 0;
  while (i + 2 < len) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out +=
      BASE64URL_ALPHABET[(n >>> 18) & 63] +
      BASE64URL_ALPHABET[(n >>> 12) & 63] +
      BASE64URL_ALPHABET[(n >>> 6) & 63] +
      BASE64URL_ALPHABET[n & 63];
    i += 3;
  }
  const rem = len - i;
  if (rem === 1) {
    const n = bytes[i];
    out += BASE64URL_ALPHABET[(n >>> 2) & 63] + BASE64URL_ALPHABET[(n & 3) << 4];
  } else if (rem === 2) {
    const n = (bytes[i] << 8) | bytes[i + 1];
    out += BASE64URL_ALPHABET[(n >>> 10) & 63] + BASE64URL_ALPHABET[(n >>> 4) & 63] + BASE64URL_ALPHABET[(n & 15) << 2];
  }
  return out;
}

function decodeBase64UrlChar(code: number): number {
  if (code >= 65 && code <= 90) return code - 65;
  if (code >= 97 && code <= 122) return code - 71;
  if (code >= 48 && code <= 57) return code + 4;
  if (code === 45) return 62;
  if (code === 95) return 63;
  return -1;
}

function decodeBase64Url(encoded: string): Uint8Array<ArrayBuffer> | null {
  if (typeof encoded !== "string") return null;
  const len = encoded.length;
  const mod = len % 4;
  if (mod === 1) return null;

  const fullGroups = Math.floor(len / 4);
  let extraBytes = 0;
  if (mod === 2) {
    extraBytes = 1;
  } else if (mod === 3) {
    extraBytes = 2;
  }
  const out = new Uint8Array(fullGroups * 3 + extraBytes);

  let inIdx = 0;
  let outIdx = 0;
  for (let g = 0; g < fullGroups; g++) {
    const a = decodeBase64UrlChar(encoded.charCodeAt(inIdx++));
    const b = decodeBase64UrlChar(encoded.charCodeAt(inIdx++));
    const c = decodeBase64UrlChar(encoded.charCodeAt(inIdx++));
    const d = decodeBase64UrlChar(encoded.charCodeAt(inIdx++));
    if ((a | b | c | d) < 0) return null;
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    out[outIdx++] = (triple >>> 16) & 0xff;
    out[outIdx++] = (triple >>> 8) & 0xff;
    out[outIdx++] = triple & 0xff;
  }

  if (mod === 2) {
    const a = decodeBase64UrlChar(encoded.charCodeAt(inIdx++));
    const b = decodeBase64UrlChar(encoded.charCodeAt(inIdx++));
    if ((a | b) < 0 || (b & 0x0f) !== 0) return null;
    out[outIdx] = ((a << 2) | (b >>> 4)) & 0xff;
  } else if (mod === 3) {
    const a = decodeBase64UrlChar(encoded.charCodeAt(inIdx++));
    const b = decodeBase64UrlChar(encoded.charCodeAt(inIdx++));
    const c = decodeBase64UrlChar(encoded.charCodeAt(inIdx++));
    if ((a | b | c) < 0 || (c & 0x03) !== 0) return null;
    const pair = (a << 10) | (b << 4) | (c >>> 2);
    out[outIdx++] = (pair >>> 8) & 0xff;
    out[outIdx] = pair & 0xff;
  }

  return out;
}

function requireSubtleCrypto(provider: CryptoProviderLike | null | undefined): SubtleCrypto {
  if (!provider || typeof provider !== "object" || !provider.subtle) {
    throw new WebCryptoError(
      "SUBTLE_CRYPTO_UNAVAILABLE",
      "Web Crypto SubtleCrypto API requires a secure context (HTTPS or localhost).",
    );
  }
  return provider.subtle;
}

function validateIterations(iterations: number, errorCode: "INVALID_PARAMETER" | "INVALID_ENVELOPE"): void {
  if (
    typeof iterations !== "number" ||
    !Number.isInteger(iterations) ||
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new WebCryptoError(
      errorCode,
      `PBKDF2 iterations must be an integer between ${MIN_PBKDF2_ITERATIONS} and ${MAX_PBKDF2_ITERATIONS}.`,
    );
  }
}

function validatePassphrase(passphrase: string): void {
  if (typeof passphrase !== "string" || passphrase.length === 0) {
    throw new WebCryptoError("INVALID_PARAMETER", "Passphrase must be a non-empty string.");
  }
}

export function secureRandomBytes(
  byteLength: number,
  provider: CryptoProviderLike | null | undefined = globalThis.crypto,
): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(byteLength) || byteLength < 1 || byteLength > MAX_CSPRNG_BYTES) {
    throw new WebCryptoError("INVALID_PARAMETER", "Random byte length must be an integer between 1 and 65536.");
  }
  if (!provider || typeof provider !== "object" || typeof provider.getRandomValues !== "function") {
    throw new WebCryptoError(
      "CSPRNG_UNAVAILABLE",
      "Cryptographically secure random number generator (crypto.getRandomValues) is unavailable.",
    );
  }
  const buffer = new Uint8Array(byteLength);
  provider.getRandomValues(buffer);
  return buffer;
}

export function secureRandomHex(
  byteLength: number,
  provider: CryptoProviderLike | null | undefined = globalThis.crypto,
): string {
  const bytes = secureRandomBytes(byteLength, provider);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function secureRandomUUID(provider: CryptoProviderLike | null | undefined = globalThis.crypto): string {
  if (provider && typeof provider === "object" && typeof provider.randomUUID === "function") {
    return provider.randomUUID();
  }
  const bytes = secureRandomBytes(16, provider);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations = MIN_PBKDF2_ITERATIONS,
  provider: CryptoProviderLike | null | undefined = globalThis.crypto,
): Promise<CryptoKey> {
  validatePassphrase(passphrase);
  if (!(salt instanceof Uint8Array) || salt.byteLength !== PBKDF2_SALT_BYTES) {
    throw new WebCryptoError("INVALID_PARAMETER", `PBKDF2 salt must be exactly ${PBKDF2_SALT_BYTES} bytes.`);
  }
  validateIterations(iterations, "INVALID_PARAMETER");
  const subtle = requireSubtleCrypto(provider);

  const passphraseBytes = toOwnedBytes(new TextEncoder().encode(passphrase));
  try {
    const baseKey = await subtle.importKey("raw", passphraseBytes, "PBKDF2", false, ["deriveKey"]);
    return await subtle.deriveKey(
      {
        name: "PBKDF2",
        salt,
        iterations,
        hash: "SHA-256",
      },
      baseKey,
      {
        name: "AES-GCM",
        length: 256,
      },
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    passphraseBytes.fill(0);
  }
}

export async function sealWithPassphrase(
  plaintext: string,
  passphrase: string,
  options?: SealOptions,
): Promise<SealedWebPayloadV1> {
  if (typeof plaintext !== "string") {
    throw new WebCryptoError("INVALID_PARAMETER", "Plaintext must be a string.");
  }
  const provider = options?.cryptoProvider === undefined ? globalThis.crypto : options.cryptoProvider;
  const iterations = options?.iterations ?? MIN_PBKDF2_ITERATIONS;
  validatePassphrase(passphrase);
  validateIterations(iterations, "INVALID_PARAMETER");
  const subtle = requireSubtleCrypto(provider);

  const salt = secureRandomBytes(PBKDF2_SALT_BYTES, provider);
  const iv = secureRandomBytes(AES_GCM_IV_BYTES, provider);
  const key = await deriveAesGcmKey(passphrase, salt, iterations, provider);
  const plainBytes = toOwnedBytes(new TextEncoder().encode(plaintext));
  const aadBytes = options?.aad !== undefined ? toOwnedBytes(new TextEncoder().encode(options.aad)) : undefined;

  const params: AesGcmParams = aadBytes
    ? { name: "AES-GCM", iv, tagLength: AES_GCM_TAG_BITS, additionalData: aadBytes }
    : { name: "AES-GCM", iv, tagLength: AES_GCM_TAG_BITS };

  try {
    const cipherBuffer = await subtle.encrypt(params, key, plainBytes);
    return {
      v: 1,
      alg: "AES-256-GCM",
      kdf: "PBKDF2-SHA-256",
      iter: iterations,
      salt: encodeBase64Url(salt),
      iv: encodeBase64Url(iv),
      ct: encodeBase64Url(new Uint8Array(cipherBuffer)),
    };
  } catch (err) {
    if (err instanceof WebCryptoError) throw err;
    throw new WebCryptoError("ENCRYPT_FAILED", "Failed to encrypt payload.");
  } finally {
    plainBytes.fill(0);
  }
}

export async function openWithPassphrase(
  envelope: unknown,
  passphrase: string,
  options?: OpenOptions,
): Promise<string> {
  const provider = options?.cryptoProvider === undefined ? globalThis.crypto : options.cryptoProvider;
  validatePassphrase(passphrase);
  const subtle = requireSubtleCrypto(provider);

  if (!envelope || typeof envelope !== "object") {
    throw new WebCryptoError("INVALID_ENVELOPE", "Encrypted payload envelope must be an object.");
  }
  const candidate = envelope as Partial<SealedWebPayloadV1>;
  if (candidate.v !== 1 || candidate.alg !== "AES-256-GCM" || candidate.kdf !== "PBKDF2-SHA-256") {
    throw new WebCryptoError("INVALID_ENVELOPE", "Unsupported envelope version or algorithm.");
  }
  if (typeof candidate.iter !== "number") {
    throw new WebCryptoError("INVALID_ENVELOPE", "Missing envelope PBKDF2 iteration count.");
  }
  validateIterations(candidate.iter, "INVALID_ENVELOPE");

  if (typeof candidate.salt !== "string" || typeof candidate.iv !== "string" || typeof candidate.ct !== "string") {
    throw new WebCryptoError("INVALID_ENVELOPE", "Envelope salt, iv, and ciphertext must be strings.");
  }

  const salt = decodeBase64Url(candidate.salt);
  const iv = decodeBase64Url(candidate.iv);
  const ct = decodeBase64Url(candidate.ct);
  if (
    !salt ||
    salt.byteLength !== PBKDF2_SALT_BYTES ||
    !iv ||
    iv.byteLength !== AES_GCM_IV_BYTES ||
    !ct ||
    ct.byteLength < AES_GCM_TAG_BYTES
  ) {
    throw new WebCryptoError("INVALID_ENVELOPE", "Malformed Base64URL or invalid salt/iv/ciphertext byte length.");
  }

  const key = await deriveAesGcmKey(passphrase, salt, candidate.iter, provider);
  const aadBytes = options?.aad !== undefined ? toOwnedBytes(new TextEncoder().encode(options.aad)) : undefined;
  const params: AesGcmParams = aadBytes
    ? { name: "AES-GCM", iv, tagLength: AES_GCM_TAG_BITS, additionalData: aadBytes }
    : { name: "AES-GCM", iv, tagLength: AES_GCM_TAG_BITS };

  try {
    const plainBuffer = await subtle.decrypt(params, key, ct);
    return new TextDecoder("utf-8", { fatal: true }).decode(plainBuffer);
  } catch {
    throw new WebCryptoError("DECRYPT_FAILED", "Failed to authenticate or decrypt payload.");
  }
}

export async function sealStringWithPassphrase(
  plaintext: string,
  passphrase: string,
  options?: SealOptions,
): Promise<string> {
  const envelope = await sealWithPassphrase(plaintext, passphrase, options);
  return JSON.stringify(envelope);
}

export async function openStringWithPassphrase(
  serializedEnvelope: string,
  passphrase: string,
  options?: OpenOptions,
): Promise<string> {
  if (typeof serializedEnvelope !== "string" || serializedEnvelope.length === 0) {
    throw new WebCryptoError("INVALID_ENVELOPE", "Serialized envelope must be a non-empty JSON string.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(serializedEnvelope);
  } catch {
    throw new WebCryptoError("INVALID_ENVELOPE", "Serialized envelope is not valid JSON.");
  }
  return await openWithPassphrase(parsed, passphrase, options);
}
