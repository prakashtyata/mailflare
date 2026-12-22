/**
 * SoftART Email fork: stay inside Cloudflare's Free plan while self-hosting on Workers.
 *
 * The Free plan never bills — passing a cap just errors — so these soft cutoffs (default 80% of
 * the published free caps) make the app stop gracefully before Cloudflare's hard limits trip:
 * Workers requests (100k/day), Queues operations (10k/day, ~3 ops per message). Email Sending
 * has a conservative, account-specific daily quota on Free, so its cap is opt-in: set
 * MAILFLARE_FREE_TIER_SENDS_PER_DAY (e.g. 80) when sending through Cloudflare Email Sending.
 *
 * Counters are per-isolate in-memory approximations: counting in D1 would burn the 100k
 * rows-written/day free quota on the counter itself. The 80% margin absorbs isolates that
 * this process has not counted.
 *
 * MAILFLARE_FREE_TIER_GUARD=off disables everything. A cap of 0 disables just that cap.
 */

export type FreeTierEnv = Record<string, unknown>;

const DEFAULT_REQUESTS_PER_DAY = 80_000;
const DEFAULT_QUEUE_OPS_PER_DAY = 8_000;
const OPERATIONS_PER_QUEUE_MESSAGE = 3;
const QUEUE_RETRY_MAX_DELAY_SECONDS = 43_200;

const state = { day: "", requests: 0, queueOps: 0, sends: 0 };

function todayUtc(): string {
	return new Date().toISOString().slice(0, 10);
}

function rollDay(): void {
	const day = todayUtc();
	if (state.day !== day) {
		state.day = day;
		state.requests = 0;
		state.queueOps = 0;
		state.sends = 0;
	}
}

function envLimit(env: FreeTierEnv | undefined, key: string, fallback: number): number {
	const parsed = Number(env?.[key]);
	return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function freeTierLimits(env: FreeTierEnv | undefined) {
	return {
		requestsPerDay: envLimit(env, "MAILFLARE_FREE_TIER_REQUESTS_PER_DAY", DEFAULT_REQUESTS_PER_DAY),
		queueOpsPerDay: envLimit(env, "MAILFLARE_FREE_TIER_QUEUE_OPS_PER_DAY", DEFAULT_QUEUE_OPS_PER_DAY),
		sendsPerDay: envLimit(env, "MAILFLARE_FREE_TIER_SENDS_PER_DAY", 0),
	};
}

export function freeTierStatus(env: FreeTierEnv | undefined) {
	rollDay();
	return { day: state.day, requests: state.requests, queueOps: state.queueOps, sends: state.sends, limits: freeTierLimits(env) };
}

export function freeTierDisabled(env: FreeTierEnv | undefined): boolean {
	return String(env?.MAILFLARE_FREE_TIER_GUARD ?? "").toLowerCase() === "off";
}

/** Counts one Worker request. Returns true when the daily free-tier budget is exhausted. */
export function hitRequest(env: FreeTierEnv | undefined): boolean {
	if (freeTierDisabled(env)) return false;
	rollDay();
	state.requests += 1;
	const limit = freeTierLimits(env).requestsPerDay;
	return limit > 0 && state.requests > limit;
}

/** Counts Queue operations for one message. Returns true when the daily budget is exhausted. */
export function hitQueueOps(env: FreeTierEnv | undefined, operations: number = OPERATIONS_PER_QUEUE_MESSAGE): boolean {
	if (freeTierDisabled(env)) return false;
	rollDay();
	state.queueOps += operations;
	const limit = freeTierLimits(env).queueOpsPerDay;
	return limit > 0 && state.queueOps > limit;
}

/** Counts one outbound send. Returns true only when a send cap is configured and exhausted. */
export function hitSend(env: FreeTierEnv | undefined): boolean {
	if (freeTierDisabled(env)) return false;
	rollDay();
	state.sends += 1;
	const limit = freeTierLimits(env).sendsPerDay;
	return limit > 0 && state.sends > limit;
}

export function secondsUntilUtcMidnight(now: Date = new Date()): number {
	const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
	return Math.max(1, Math.ceil((midnight - now.getTime()) / 1000));
}

/** Queue retry delay until the daily counters reset, capped at the Queues maximum (12h). */
export function freeTierRetryDelaySeconds(now: Date = new Date()): number {
	return Math.min(secondsUntilUtcMidnight(now), QUEUE_RETRY_MAX_DELAY_SECONDS);
}
