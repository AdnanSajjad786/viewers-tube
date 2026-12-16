import test from "node:test";
import assert from "node:assert/strict";
import { checkRateLimit, getApiCache, setApiCache } from "../src/lib/api-protection";

test("allows requests within the configured limit", () => {
  const bucket = "test-allow-" + Date.now();
  const headers = new Headers({ "cf-connecting-ip": "192.0.2.10" });

  assert.equal(checkRateLimit(headers, bucket, 2).allowed, true);
  assert.equal(checkRateLimit(headers, bucket, 2).allowed, true);
});

test("blocks requests after the configured limit", () => {
  const bucket = "test-block-" + Date.now();
  const headers = new Headers({ "cf-connecting-ip": "192.0.2.11" });

  assert.equal(checkRateLimit(headers, bucket, 2).allowed, true);
  assert.equal(checkRateLimit(headers, bucket, 2).allowed, true);

  const result = checkRateLimit(headers, bucket, 2);

  assert.equal(result.allowed, false);
  assert.ok(result.retryAfter >= 1);
});

test("isolates valid client IP addresses", () => {
  const bucket = "test-ip-isolation-" + Date.now();

  const first = new Headers({ "cf-connecting-ip": "192.0.2.12" });
  const second = new Headers({ "cf-connecting-ip": "192.0.2.13" });

  assert.equal(checkRateLimit(first, bucket, 1).allowed, true);
  assert.equal(checkRateLimit(second, bucket, 1).allowed, true);
  assert.equal(checkRateLimit(first, bucket, 1).allowed, false);
});

test("uses the fallback identity for invalid client IP values", () => {
  const bucket = "test-invalid-ip-" + Date.now();

  const first = new Headers({ "cf-connecting-ip": "invalid address" });
  const second = new Headers({ "cf-connecting-ip": "192.0.2.14, 192.0.2.15" });

  assert.equal(checkRateLimit(first, bucket, 1).allowed, true);
  assert.equal(checkRateLimit(second, bucket, 1).allowed, false);
});

test("does not allow a client-supplied edge header to bypass rate limits", () => {
  const headers = new Headers({
    "cf-connecting-ip": "192.0.2.30",
    "x-viewers-tube-edge-rate-limited": "1"
  });
  const bucket = "test-edge-header-spoof-" + Date.now();

  assert.equal(checkRateLimit(headers, bucket, 1).allowed, true);
  assert.equal(checkRateLimit(headers, bucket, 1).allowed, false);
});


test("keeps rate-limit buckets independent for the same client", () => {
  const suffix = Date.now() + "-" + Math.random();
  const headers = new Headers({ "cf-connecting-ip": "192.0.2.21" });

  assert.equal(checkRateLimit(headers, `test-bucket-a-${suffix}`, 1).allowed, true);
  assert.equal(checkRateLimit(headers, `test-bucket-b-${suffix}`, 1).allowed, true);
  assert.equal(checkRateLimit(headers, `test-bucket-a-${suffix}`, 1).allowed, false);
});

test("resets a rate-limit counter after its window expires", async () => {
  const bucket = "test-window-expiry-" + Date.now() + "-" + Math.random();
  const headers = new Headers({ "cf-connecting-ip": "192.0.2.22" });

  assert.equal(checkRateLimit(headers, bucket, 1, 20).allowed, true);
  assert.equal(checkRateLimit(headers, bucket, 1, 20).allowed, false);
  await new Promise(resolve => setTimeout(resolve, 35));
  assert.equal(checkRateLimit(headers, bucket, 1, 20).allowed, true);
});

test("stores and retrieves API cache values", () => {
  const key = "test-cache-value-" + Date.now() + "-" + Math.random();
  const value = { status: "ready", count: 3 };

  setApiCache(key, value, 1000);
  assert.deepEqual(getApiCache<typeof value>(key), value);
});

test("does not return API cache values after their TTL expires", async () => {
  const key = "test-cache-expiry-" + Date.now() + "-" + Math.random();

  setApiCache(key, { privateData: true }, 10);
  assert.deepEqual(getApiCache<{ privateData: boolean }>(key), { privateData: true });
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(getApiCache(key), null);
});
