import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "mailflare-free-tier-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

const outfile = join(outDir, "free-tier-guard.mjs");
await build({
	entryPoints: [join(root, "src/lib/free-tier-guard.ts")],
	outfile,
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	logLevel: "silent",
});
const guard = await import(pathToFileURL(outfile).href);

test("requests stop at the configured daily cap", () => {
	const env = { MAILFLARE_FREE_TIER_REQUESTS_PER_DAY: "3" };
	assert.equal(guard.hitRequest(env), false);
	assert.equal(guard.hitRequest(env), false);
	assert.equal(guard.hitRequest(env), false);
	assert.equal(guard.hitRequest(env), true);
});

test("the guard can be switched off and caps can be disabled with 0", () => {
	const off = { MAILFLARE_FREE_TIER_GUARD: "off", MAILFLARE_FREE_TIER_REQUESTS_PER_DAY: "1" };
	assert.equal(guard.hitRequest(off), false);
	const disabled = { MAILFLARE_FREE_TIER_REQUESTS_PER_DAY: "0" };
	for (let i = 0; i < 5; i += 1) assert.equal(guard.hitRequest(disabled), false);
});

test("queue operations and sends count against their own caps", () => {
	const env = { MAILFLARE_FREE_TIER_QUEUE_OPS_PER_DAY: "6", MAILFLARE_FREE_TIER_SENDS_PER_DAY: "2" };
	assert.equal(guard.hitQueueOps(env), false);
	assert.equal(guard.hitQueueOps(env), false);
	assert.equal(guard.hitQueueOps(env), true);
	assert.equal(guard.hitSend(env), false);
	assert.equal(guard.hitSend(env), false);
	assert.equal(guard.hitSend(env), true);
	// Sends default to disabled (no cap configured): a Resend/SES install is never blocked by the send cap.
	for (let i = 0; i < 5; i += 1) assert.equal(guard.hitSend({}), false);
});

test("defaults stay under the Cloudflare free caps and the retry delay fits the queue maximum", () => {
	const limits = guard.freeTierLimits({});
	assert.ok(limits.requestsPerDay <= 80_000);
	assert.ok(limits.queueOpsPerDay <= 8_000);
	assert.equal(limits.sendsPerDay, 0);
	const beforeMidnight = new Date("2026-12-22T23:59:00.000Z");
	assert.equal(guard.secondsUntilUtcMidnight(beforeMidnight), 60);
	assert.ok(guard.freeTierRetryDelaySeconds(new Date("2026-12-22T00:00:00.000Z")) <= 43_200);
});
