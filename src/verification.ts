/**
 * Zero-dependency offline Ed25519 cryptographic response verification.
 *
 * Uses Node.js built-in `node:crypto` (Node 18+) to verify OilPriceAPI signed
 * HTTP responses without adding any third-party runtime dependencies.
 *
 * Wire contract:
 * - Public JWKS: `GET https://api.oilpriceapi.com/.well-known/jwks.json` (no auth)
 * - Headers (case-insensitive):
 *   - `X-OilPriceAPI-Key-Id` (`kid`)
 *   - `X-OilPriceAPI-Signature-Algorithm` (`Ed25519`)
 *   - `X-OilPriceAPI-Signature-Timestamp` (string timestamp)
 *   - `X-OilPriceAPI-Content-SHA256` (lowercase hex SHA-256 of raw response bytes)
 *   - `X-OilPriceAPI-Signature` (`v1=<base64url>`)
 *   - `X-OilPriceAPI-Verify-URL` (`https://www.oilpriceapi.com/verify`)
 * - Canonical message (UTF-8): `${timestamp}.${computedSha256Hex}`
 */

import {
  createHash,
  createPublicKey,
  timingSafeEqual,
  verify as cryptoVerify,
} from "node:crypto";
import { OilPriceAPIError } from "./errors.js";

/** Default public JWKS endpoint serving OilPriceAPI Ed25519 verification keys. */
export const DEFAULT_JWKS_URL = "https://api.oilpriceapi.com/.well-known/jwks.json";

/** Default public receipt verification URL. */
export const DEFAULT_VERIFY_URL = "https://www.oilpriceapi.com/verify";

/** Default in-memory JWKS cache TTL: 1 hour (3,600,000 ms). */
export const DEFAULT_JWKS_CACHE_TTL_MS = 60 * 60 * 1000;

/** Default JWKS fetch timeout in milliseconds. */
const DEFAULT_JWKS_TIMEOUT_MS = 10_000;

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;
const ED25519_SIGNATURE_LENGTH = 64;

/** RFC 8037 OKP Ed25519 public JWK entry from OilPriceAPI JWKS. */
export interface Ed25519Jwk {
  kty: "OKP";
  crv: "Ed25519";
  kid: string;
  /** Base64url-encoded 32-byte Ed25519 public key. */
  x: string;
  alg?: string;
  use?: string;
}

/** JWKS document returned by `GET /.well-known/jwks.json`. */
export interface JwksDocument {
  keys: Ed25519Jwk[];
}

/** Accepted header container types (all lookups are case-insensitive). */
export type HeaderInput =
  | Headers
  | Record<string, string | string[] | undefined>
  | Map<string, string>;

/**
 * Cryptographic provenance receipt extracted from (and optionally verified
 * against) OilPriceAPI response headers and raw body bytes.
 */
export interface SignatureReceipt {
  /**
   * Verification outcome:
   * - `true`: raw body SHA-256 and Ed25519 signature both verified.
   * - `false`: verification failed (see `reason`).
   * - `undefined`: headers were extracted from the response, not yet verified.
   */
  verified?: boolean;
  /** Signing key ID from `X-OilPriceAPI-Key-Id`. */
  keyId: string;
  /** Signature algorithm from `X-OilPriceAPI-Signature-Algorithm` (e.g. `Ed25519`). */
  algorithm: string;
  /** Signature timestamp from `X-OilPriceAPI-Signature-Timestamp`. */
  timestamp: string;
  /** Declared SHA-256 hex digest from `X-OilPriceAPI-Content-SHA256`. */
  contentSha256: string;
  /** Computed lowercase SHA-256 hex digest of the raw response bytes. */
  computedSha256?: string;
  /** Raw signature header value (e.g. `v1=<base64url>`). */
  signature: string;
  /** Public verification page URL from `X-OilPriceAPI-Verify-URL`. */
  verifyUrl: string;
  /** Failure explanation when `verified === false`. */
  reason?: string;
  /** ISO 8601 timestamp when verification completed. */
  verifiedAt?: string;
  /** Raw response body bytes captured for offline verification without JSON re-serialization. */
  rawBody?: Buffer;
}

/** Options for {@link verifyOilPriceResponse}. */
export interface VerifyResponseOptions {
  /** Override JWKS URL (defaults to {@link DEFAULT_JWKS_URL}). */
  jwksUrl?: string;
  /** Provide JWKS keys directly (skips network fetch for air-gapped environments/tests). */
  jwks?: JwksDocument | Ed25519Jwk[];
  /** Provide a single Ed25519 JWK directly. */
  publicKeyJwk?: Ed25519Jwk;
  /** In-memory JWKS cache TTL in milliseconds (default: 3,600,000 ms / 1 hour). */
  jwksCacheTtlMs?: number;
  /** Custom `fetch` implementation (defaults to global `fetch`). */
  fetch?: typeof fetch;
  /** Network timeout in milliseconds when fetching JWKS (default: 10,000 ms). */
  timeoutMs?: number;
  /** When true, throw {@link OilPriceAPIError} on verification failure instead of returning `verified: false`. */
  throwOnFailure?: boolean;
}

/** Request payload for online verification via `POST /v1/verify`. */
export interface OnlineVerifyRequest {
  /** Timestamp from `X-OilPriceAPI-Signature-Timestamp`. */
  timestamp: string;
  /** Signature from `X-OilPriceAPI-Signature` (`v1=<base64url>`). */
  signature: string;
  /** Raw response body string (provide either `body` or `contentSha256`). */
  body?: string;
  /** Hex SHA-256 digest of the raw response body bytes. */
  contentSha256?: string;
  /** Optional signing key ID (`X-OilPriceAPI-Key-Id`). */
  keyId?: string;
}

/** Response returned by `POST /v1/verify`. */
export interface OnlineVerifyResult {
  valid: boolean;
  key_id?: string;
  algorithm?: string;
  content_sha256?: string;
  timestamp?: string;
  verified_at?: string;
  reason?: string;
}

interface CachedJwks {
  keys: Ed25519Jwk[];
  expiresAt: number;
}

const jwksCache = new Map<string, CachedJwks>();

/** Clear the in-memory JWKS cache (useful for tests or manual key refresh). */
export function clearJwksCache(jwksUrl?: string): void {
  if (jwksUrl) {
    jwksCache.delete(jwksUrl);
  } else {
    jwksCache.clear();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeHeaders(headers: HeaderInput): Record<string, string> {
  const result: Record<string, string> = {};
  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      result[key.toLowerCase()] = value;
    });
    return result;
  }
  if (headers instanceof Map) {
    headers.forEach((value, key) => {
      result[key.toLowerCase()] = value;
    });
    return result;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    result[key.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
  }
  return result;
}

function toRawBuffer(rawBody: Buffer | Uint8Array | string): Buffer {
  if (Buffer.isBuffer(rawBody)) return rawBody;
  if (rawBody instanceof Uint8Array) {
    return Buffer.from(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
  }
  return Buffer.from(rawBody, "utf8");
}

function isEd25519Jwk(value: unknown): value is Ed25519Jwk {
  return (
    isRecord(value) &&
    value.kty === "OKP" &&
    value.crv === "Ed25519" &&
    typeof value.kid === "string" &&
    value.kid.trim().length > 0 &&
    typeof value.x === "string" &&
    value.x.trim().length > 0
  );
}

function parseJwksKeys(payload: unknown): Ed25519Jwk[] {
  if (Array.isArray(payload)) {
    return payload.filter(isEd25519Jwk);
  }
  if (isRecord(payload) && Array.isArray(payload.keys)) {
    return payload.keys.filter(isEd25519Jwk);
  }
  return [];
}

async function fetchJwksKeys(
  jwksUrl: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<Ed25519Jwk[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(jwksUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`JWKS fetch failed with HTTP ${response.status} from ${jwksUrl}`);
    }
    const text = await response.text();
    const parsed: unknown = JSON.parse(text);
    return parseJwksKeys(parsed);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function resolvePublicKeyJwk(
  kid: string,
  options: VerifyResponseOptions,
): Promise<Ed25519Jwk | undefined> {
  if (options.publicKeyJwk) {
    if (!options.publicKeyJwk.kid || options.publicKeyJwk.kid === kid) {
      return options.publicKeyJwk;
    }
    return undefined;
  }

  if (options.jwks) {
    const keys = parseJwksKeys(options.jwks);
    return keys.find((key) => key.kid === kid);
  }

  const jwksUrl = options.jwksUrl ?? DEFAULT_JWKS_URL;
  const ttlMs = options.jwksCacheTtlMs ?? DEFAULT_JWKS_CACHE_TTL_MS;
  const fetchImpl = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_JWKS_TIMEOUT_MS;
  const now = Date.now();

  const cached = jwksCache.get(jwksUrl);
  if (cached && cached.expiresAt > now) {
    const found = cached.keys.find((key) => key.kid === kid);
    if (found) return found;
    // Unknown kid while cache is still warm: auto-refresh once to support seamless key rotation.
  }

  const freshKeys = await fetchJwksKeys(jwksUrl, fetchImpl, timeoutMs);
  if (ttlMs > 0) {
    jwksCache.set(jwksUrl, { keys: freshKeys, expiresAt: Date.now() + ttlMs });
  }
  return freshKeys.find((key) => key.kid === kid);
}

/**
 * Extract signature receipt metadata from OilPriceAPI HTTP response headers.
 *
 * Returns `null` when the response does not carry OilPriceAPI signature headers.
 */
export function extractSignatureReceipt(
  headers: HeaderInput,
  rawBody?: Buffer | Uint8Array | string,
): SignatureReceipt | null {
  const normalized = normalizeHeaders(headers);
  const keyId = normalized["x-oilpriceapi-key-id"]?.trim() ?? "";
  const algorithm = normalized["x-oilpriceapi-signature-algorithm"]?.trim() ?? "";
  const timestamp = normalized["x-oilpriceapi-signature-timestamp"]?.trim() ?? "";
  const contentSha256 = normalized["x-oilpriceapi-content-sha256"]?.trim() ?? "";
  const signature = normalized["x-oilpriceapi-signature"]?.trim() ?? "";
  const verifyUrl = normalized["x-oilpriceapi-verify-url"]?.trim() || DEFAULT_VERIFY_URL;

  if (!keyId && !signature && !contentSha256 && !timestamp) {
    return null;
  }

  const receipt: SignatureReceipt = {
    keyId,
    algorithm,
    timestamp,
    contentSha256,
    signature,
    verifyUrl,
  };

  if (rawBody !== undefined) {
    receipt.rawBody = toRawBuffer(rawBody);
  }

  return receipt;
}

function finalizeFailure(
  receipt: SignatureReceipt,
  reason: string,
  throwOnFailure?: boolean,
): SignatureReceipt {
  const failed: SignatureReceipt = {
    ...receipt,
    verified: false,
    reason,
    verifiedAt: new Date().toISOString(),
  };
  if (throwOnFailure) {
    throw new OilPriceAPIError(
      `Ed25519 response signature verification failed: ${reason}`,
      undefined,
      "SIGNATURE_VERIFICATION_FAILED",
      { rawBody: failed },
    );
  }
  return failed;
}

/**
 * Verify an OilPriceAPI HTTP response offline using Node's built-in `node:crypto` Ed25519 implementation.
 *
 * Pass the exact raw response body bytes (NEVER re-serialized JSON) and the HTTP
 * response headers. Public keys are fetched from `/.well-known/jwks.json`, cached
 * in memory for 1 hour, and refreshed automatically when an unknown `kid` appears
 * during key rotation.
 *
 * @example
 * ```typescript
 * import { verifyOilPriceResponse } from "oilpriceapi";
 *
 * const res = await fetch("https://api.oilpriceapi.com/v1/prices/latest?by_code=BRENT_CRUDE_USD", {
 *   headers: { Authorization: `Token ${process.env.OILPRICEAPI_KEY}` },
 * });
 * const rawBody = Buffer.from(await res.arrayBuffer());
 * const receipt = await verifyOilPriceResponse(rawBody, res.headers);
 * if (!receipt.verified) throw new Error(receipt.reason);
 * ```
 */
export async function verifyOilPriceResponse(
  rawBody: Buffer | Uint8Array | string,
  headers: HeaderInput,
  options: VerifyResponseOptions = {},
): Promise<SignatureReceipt> {
  const bodyBuffer = toRawBuffer(rawBody);
  const computedSha256 = createHash("sha256").update(bodyBuffer).digest("hex");
  const extracted = extractSignatureReceipt(headers, bodyBuffer);

  const baseReceipt: SignatureReceipt = extracted
    ? { ...extracted, computedSha256 }
    : {
        keyId: "",
        algorithm: "",
        timestamp: "",
        contentSha256: "",
        computedSha256,
        signature: "",
        verifyUrl: DEFAULT_VERIFY_URL,
        rawBody: bodyBuffer,
      };

  if (!baseReceipt.keyId) {
    return finalizeFailure(baseReceipt, "Missing X-OilPriceAPI-Key-Id header", options.throwOnFailure);
  }
  if (!baseReceipt.algorithm) {
    return finalizeFailure(
      baseReceipt,
      "Missing X-OilPriceAPI-Signature-Algorithm header",
      options.throwOnFailure,
    );
  }
  if (baseReceipt.algorithm.toLowerCase() !== "ed25519") {
    return finalizeFailure(
      baseReceipt,
      `Unsupported signature algorithm: ${baseReceipt.algorithm}`,
      options.throwOnFailure,
    );
  }
  if (!baseReceipt.timestamp) {
    return finalizeFailure(
      baseReceipt,
      "Missing X-OilPriceAPI-Signature-Timestamp header",
      options.throwOnFailure,
    );
  }
  if (!baseReceipt.contentSha256) {
    return finalizeFailure(
      baseReceipt,
      "Missing X-OilPriceAPI-Content-SHA256 header",
      options.throwOnFailure,
    );
  }
  if (!baseReceipt.signature) {
    return finalizeFailure(
      baseReceipt,
      "Missing X-OilPriceAPI-Signature header",
      options.throwOnFailure,
    );
  }

  // Timing-safe comparison of declared vs computed SHA-256 body digest.
  const declaredSha256 = baseReceipt.contentSha256.toLowerCase();
  if (!SHA256_HEX_PATTERN.test(declaredSha256)) {
    return finalizeFailure(
      baseReceipt,
      "Malformed X-OilPriceAPI-Content-SHA256 header (expected 64 lowercase hex characters)",
      options.throwOnFailure,
    );
  }

  const declaredDigest = Buffer.from(declaredSha256, "hex");
  const computedDigest = Buffer.from(computedSha256, "hex");
  if (
    declaredDigest.length !== computedDigest.length ||
    !timingSafeEqual(declaredDigest, computedDigest)
  ) {
    return finalizeFailure(
      baseReceipt,
      "Content SHA-256 mismatch: raw response body does not match X-OilPriceAPI-Content-SHA256",
      options.throwOnFailure,
    );
  }

  // Parse v1=<base64url> signature header.
  if (!baseReceipt.signature.startsWith("v1=")) {
    return finalizeFailure(
      baseReceipt,
      "Unsupported signature format (expected v1=<base64url>)",
      options.throwOnFailure,
    );
  }
  const encodedSignature = baseReceipt.signature.slice(3);
  if (!encodedSignature || !BASE64URL_PATTERN.test(encodedSignature)) {
    return finalizeFailure(
      baseReceipt,
      "Malformed base64url signature in X-OilPriceAPI-Signature",
      options.throwOnFailure,
    );
  }
  const signatureBytes = Buffer.from(encodedSignature, "base64url");
  if (signatureBytes.length !== ED25519_SIGNATURE_LENGTH) {
    return finalizeFailure(
      baseReceipt,
      `Invalid Ed25519 signature length: expected ${ED25519_SIGNATURE_LENGTH} bytes, got ${signatureBytes.length}`,
      options.throwOnFailure,
    );
  }

  let jwk: Ed25519Jwk | undefined;
  try {
    jwk = await resolvePublicKeyJwk(baseReceipt.keyId, options);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return finalizeFailure(
      baseReceipt,
      `Failed to resolve JWKS key ${baseReceipt.keyId}: ${message}`,
      options.throwOnFailure,
    );
  }

  if (!jwk) {
    return finalizeFailure(
      baseReceipt,
      `Signing key '${baseReceipt.keyId}' not found in JWKS`,
      options.throwOnFailure,
    );
  }

  let verified = false;
  try {
    const publicKey = createPublicKey({
      key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x },
      format: "jwk",
    });
    const canonicalMessage = Buffer.from(`${baseReceipt.timestamp}.${computedSha256}`, "utf8");
    verified = cryptoVerify(null, canonicalMessage, publicKey, signatureBytes);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return finalizeFailure(
      baseReceipt,
      `Ed25519 verification error: ${message}`,
      options.throwOnFailure,
    );
  }

  if (!verified) {
    return finalizeFailure(
      baseReceipt,
      "Ed25519 signature verification failed",
      options.throwOnFailure,
    );
  }

  return {
    ...baseReceipt,
    verified: true,
    verifiedAt: new Date().toISOString(),
  };
}
