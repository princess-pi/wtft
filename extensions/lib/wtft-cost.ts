/** Pure cost calculation for model token pricing. */

// ---

export interface CostTier {
	inputTokensAbove: number;
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
}

/**
 * A dated rate window — applies when the interaction timestamp is strictly
 * before `effectiveBefore` (epoch ms). No timestamp, or no matching window,
 * falls back to the model's unconditioned rates. A missing or zero timestamp
 * is "unknown date" and returns the current card; this resolver never reads
 * the host clock.
 */
export interface DateTier {
	effectiveBefore: number;
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	/** Size tiers inside this window, in place of the model's own `tiers`; absent, none. */
	tiers?: CostTier[];
}

/**
 * Peak pricing for one model. Absent on a card means the multiplier is 1
 * at every instant. `windowsUtcMinutes` are minutes since UTC midnight,
 * half-open `[start, end)`.
 */
export interface SurgeSchedule {
	multiplier: number;
	windowsUtcMinutes: ReadonlyArray<readonly [number, number]>;
	/** At and after this instant, Saturday and Sunday stay at multiplier 1. */
	weekendOffPeakFrom?: number;
}

export interface ModelPricing {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	tiers?: CostTier[];
	dateTiers?: DateTier[];
	surge?: SurgeSchedule | null;
}

// ---

export const WEB_SEARCH_PRICE = 0.01;
export const WEB_FETCH_PRICE = 0;

/**
 * Per-request cost of server-side tool usage. Only Claude is billed today.
 *
 * "Is Claude" is a substring search for `claude` or `anthropic`, with any id
 * that also says `deepseek` excluded. Anchoring would miss mid-string forms
 * (`us.anthropic.claude-…`). A bare `opus`/`sonnet`/`haiku` alias is not
 * accepted: the same string is what a DeepSeek session records.
 */
export function calculateServerToolCost(
	model: string,
	webSearchRequests: number,
	webFetchRequests: number
): number {
	const m = (model || "").toLowerCase();
	if (m.includes("deepseek")) return 0;
	if (!m.includes("claude") && !m.includes("anthropic")) {
		return 0;
	}
	return (webSearchRequests * WEB_SEARCH_PRICE) + (webFetchRequests * WEB_FETCH_PRICE);
}

/**
 * The instant weekends stopped being peak.
 *
 * Not retroactive: a weekend session before this really was billed at the
 * surge rate. Peak windows sit inside one Beijing daytime, so Mon–Fri UTC
 * is Mon–Fri Beijing here.
 */
export const DEEPSEEK_WEEKEND_OFFPEAK_FROM = Date.UTC(2026, 7, 23, 0, 0, 0);

/**
 * The instant the DeepSeek rate card changed. Interactions strictly before
 * this price at the old card, which the V4 names carry as their earliest
 * `dateTiers` window.
 */
export const DEEPSEEK_RATE_CARD_FROM = Date.UTC(2026, 7, 16, 16, 0, 0);

/**
 * The instant V4.1 Flash shipped. From here `deepseek-v4-flash` and
 * `deepseek-v4-flash-vision-exp` route to V4.1 Flash and bill at its card,
 * which is why both keep their old card as a `dateTiers` window.
 */
export const DEEPSEEK_V41_FLASH_FROM = Date.UTC(2026, 8, 10, 4, 0, 0);
export const GPT_56_CUT_FROM = Date.UTC(2026, 6, 30, 7, 0, 0);
export const GPT_56_SOL_PROMO_FROM = Date.UTC(2026, 7, 21, 7, 0, 0);
export const GPT_56_SOL_PROMO_UNTIL = Date.UTC(2026, 11, 1, 8, 0, 0);

// ---

/** The schedule DeepSeek's four cards share. */
const peakSchedule: SurgeSchedule = {
	multiplier: 2,
	windowsUtcMinutes: [
		[60, 240],
		[360, 600],
	],
	weekendOffPeakFrom: DEEPSEEK_WEEKEND_OFFPEAK_FROM,
};

/**
 * Prices are per-1M tokens. Tiers apply when total input tokens
 * (input + cacheRead + cacheWrite) exceed inputTokensAbove.
 */
export const MODEL_PRICING: Record<string, ModelPricing> = {
	// Claude — list rates per MTok. cacheWrite is the 5-min-TTL rate
	// (1.25x input); the 1h-TTL rate is derived as 2x input by the cw1h
	// handling in calculateClaudeCost.
	"claude-fable-5-2":  { input: 8.00, output: 40.00, cacheRead: 0.20, cacheWrite: 10.00 },
	"claude-mythos-5-2": { input: 8.00, output: 40.00, cacheRead: 0.20, cacheWrite: 10.00 },
	"claude-fable-5-1":  { input: 10.00, output: 50.00, cacheRead: 0.25, cacheWrite: 12.50 },
	"claude-mythos-5-1": { input: 10.00, output: 50.00, cacheRead: 0.25, cacheWrite: 12.50 },
	"claude-fable-5":    { input: 10.00, output: 50.00, cacheRead: 1.00, cacheWrite: 12.50 },
	"claude-mythos-5":   { input: 10.00, output: 50.00, cacheRead: 1.00, cacheWrite: 12.50 },
	"claude-opus-5":     { input: 5.00, output: 25.00, cacheRead: 0.50, cacheWrite: 6.25 },
	"claude-opus-5-5":   { input: 4.00, output: 20.00, cacheRead: 0.20, cacheWrite: 5.00 },
	"claude-opus-4-8":   { input: 5.00, output: 25.00, cacheRead: 0.50, cacheWrite: 6.25 },
	"claude-opus-4-7":   { input: 5.00, output: 25.00, cacheRead: 0.50, cacheWrite: 6.25 },
	"claude-opus-4-6":   { input: 5.00, output: 25.00, cacheRead: 0.50, cacheWrite: 6.25 },
	"claude-opus-4-5":   { input: 5.00, output: 25.00, cacheRead: 0.50, cacheWrite: 6.25 },
	"claude-opus-4-1":   { input: 15.00, output: 75.00, cacheRead: 1.50, cacheWrite: 18.75 },
	"claude-sonnet-5-5": { input: 2.00, output: 10.00, cacheRead: 0.10, cacheWrite: 2.50 },
	"claude-sonnet-5":   { input: 2.00, output: 10.00, cacheRead: 0.20, cacheWrite: 2.50 },
	"claude-sonnet-4-6": { input: 3.00, output: 15.00, cacheRead: 0.30, cacheWrite: 3.75 },
	"claude-sonnet-4-5": { input: 3.00, output: 15.00, cacheRead: 0.30, cacheWrite: 3.75 },
	"claude-haiku-5-5": {
		input: 0.10, output: 0.50, cacheRead: 0.01, cacheWrite: 0.125,
		tiers: [{ inputTokensAbove: 100000, input: 0.50, output: 2.50, cacheRead: 0.05, cacheWrite: 0.625 }],
	},
	"claude-haiku-4-5":  { input: 1.00, output: 5.00, cacheRead: 0.10, cacheWrite: 1.25 },
	// Base rates are OFF-PEAK, which is the card DeepSeek publishes as "half of
	// the peak rates". `input` is the CACHE-MISS rate and `cacheRead` the
	// CACHE-HIT rate, because DeepSeek's Anthropic-format endpoint reports
	// cache_creation_input_tokens: 0 on every turn and bills a miss as plain
	// input_tokens. `cacheWrite: 0` is therefore
	// correct and must stay.
	//
	// The dateTiers windows carry every superseded card so historical sessions
	// still report what they actually cost.
	"deepseek-v4-flash-vision-exp": {
		surge: peakSchedule,
		input: 0.15, output: 0.60, cacheRead: 0.003, cacheWrite: 0,
		// The standard row is the V4.1 FLASH card, not this model's own: from
		// 2026-09-10T04:00Z the name routes to V4.1 Flash. Its real card
		// is the 0.22 window below.
		dateTiers: [
			{ effectiveBefore: DEEPSEEK_RATE_CARD_FROM /* 2026-08-16T16:00:00Z */,
			  input: 0.14, output: 0.28, cacheRead: 0.0028, cacheWrite: 0 },
			{ effectiveBefore: DEEPSEEK_V41_FLASH_FROM /* 2026-09-10T04:00:00Z */,
			  input: 0.22, output: 0.66, cacheRead: 0.007, cacheWrite: 0 },
		],
	},
	"deepseek-v4-flash": {
		surge: peakSchedule,
		// Standard row is the V4.1 Flash card — the name routes there from
		// 2026-09-10T04:00Z.
		input: 0.15, output: 0.60, cacheRead: 0.003, cacheWrite: 0,
		dateTiers: [
			{ effectiveBefore: DEEPSEEK_RATE_CARD_FROM /* 2026-08-16T16:00:00Z */,
			  input: 0.14, output: 0.28, cacheRead: 0.0028, cacheWrite: 0 },
			{ effectiveBefore: DEEPSEEK_V41_FLASH_FROM /* 2026-09-10T04:00:00Z */,
			  input: 0.22, output: 0.66, cacheRead: 0.007, cacheWrite: 0 },
		],
	},
	"deepseek-v4-pro": {
		surge: peakSchedule,
		input: 0.66, output: 1.98, cacheRead: 0.022, cacheWrite: 0,
		dateTiers: [
			{ effectiveBefore: DEEPSEEK_RATE_CARD_FROM /* 2026-08-16T16:00:00Z */,
			  input: 1.74, output: 3.48, cacheRead: 0.0145, cacheWrite: 0 },
		],
	},
	"deepseek-flash": {
		surge: peakSchedule,
		input: 0.15, output: 0.60, cacheRead: 0.003, cacheWrite: 0,
	},
	"z-ai/glm-5.3": { input: 1.40, output: 4.40, cacheRead: 0.26, cacheWrite: 0 },
	"z-ai/glm-5.3-prime": { input: 2.80, output: 8.80, cacheRead: 0.56, cacheWrite: 0 },
	"z-ai/glm-5.3-flashx": { input: 0.37, output: 1.25, cacheRead: 0.075, cacheWrite: 0 },
	"z-ai/glm-5.3-flash": { input: 0.15, output: 0.50, cacheRead: 0.03, cacheWrite: 0 },
	// GPT-5.x — tiered pricing (short-context ≤272K, long-context >272K total input)
	"gpt-5.4": {
		input: 2.50, output: 15.00, cacheRead: 0.25, cacheWrite: 0,
		tiers: [{ inputTokensAbove: 272000, input: 5.00, output: 22.50, cacheRead: 0.50, cacheWrite: 0 }],
	},
	"gpt-5.5": {
		input: 5.00, output: 30.00, cacheRead: 0.50, cacheWrite: 0,
		tiers: [{ inputTokensAbove: 272000, input: 10.00, output: 45.00, cacheRead: 1.00, cacheWrite: 0 }],
	},
	"gpt-5.6-sol": {
		input: 5.00, output: 30.00, cacheRead: 0.50, cacheWrite: 6.25,
		tiers: [{ inputTokensAbove: 272000, input: 10.00, output: 45.00, cacheRead: 1.00, cacheWrite: 12.50 }],
		dateTiers: [
			{ effectiveBefore: GPT_56_SOL_PROMO_FROM /* 2026-08-21T07:00:00Z */, input: 5.00, output: 30.00, cacheRead: 0.50, cacheWrite: 6.25,
			  tiers: [{ inputTokensAbove: 272000, input: 10.00, output: 45.00, cacheRead: 1.00, cacheWrite: 12.50 }] },
			{ effectiveBefore: GPT_56_SOL_PROMO_UNTIL /* 2026-12-01T08:00:00Z */, input: 4.00, output: 20.00, cacheRead: 0.40, cacheWrite: 5.00,
			  tiers: [{ inputTokensAbove: 272000, input: 8.00, output: 30.00, cacheRead: 0.80, cacheWrite: 10.00 }] },
		],
	},
	"gpt-5.6-terra": {
		input: 2.00, output: 12.00, cacheRead: 0.20, cacheWrite: 2.50,
		tiers: [{ inputTokensAbove: 272000, input: 4.00, output: 18.00, cacheRead: 0.40, cacheWrite: 5.00 }],
		dateTiers: [
			{ effectiveBefore: GPT_56_CUT_FROM /* 2026-07-30T07:00:00Z */, input: 2.50, output: 15.00, cacheRead: 0.25, cacheWrite: 3.125,
			  tiers: [{ inputTokensAbove: 272000, input: 5.00, output: 22.50, cacheRead: 0.50, cacheWrite: 6.25 }] },
		],
	},
	"gpt-5.6-luna": {
		input: 0.20, output: 1.20, cacheRead: 0.02, cacheWrite: 0.25,
		tiers: [{ inputTokensAbove: 272000, input: 0.40, output: 1.80, cacheRead: 0.04, cacheWrite: 0.50 }],
		dateTiers: [
			{ effectiveBefore: GPT_56_CUT_FROM /* 2026-07-30T07:00:00Z */, input: 1.00, output: 6.00, cacheRead: 0.10, cacheWrite: 1.25,
			  tiers: [{ inputTokensAbove: 272000, input: 2.00, output: 9.00, cacheRead: 0.20, cacheWrite: 2.50 }] },
		],
	},
};

/**
 * Resolve the active tier for a usage snapshot.
 * When total input (input + cacheRead + cacheWrite) exceeds a tier's
 * inputTokensAbove, that tier's rates replace the base rates for the
 * entire request. When multiple tiers match, the highest threshold wins.
 *
 * A dated window is resolved FIRST, before size tiering: when
 * `timestamp` is supplied and falls before one of `pricing.dateTiers`'
 * `effectiveBefore` cutoffs (earliest matching cutoff wins), that window's
 * quad becomes the base, and the window's own `tiers` (none when absent)
 * replace the model's. No timestamp, or no
 * matching window, leaves `pricing`'s own four fields as the base — this
 * function never reads the host clock.
 */
export function resolveTieredRates(
	pricing: ModelPricing,
	usage: { input_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number },
	timestamp?: number,
): { input: number; output: number; cacheRead: number; cacheWrite: number } {
	const totalInput =
		(usage.input_tokens || 0) +
		(usage.cache_read_input_tokens || 0) +
		(usage.cache_creation_input_tokens || 0);

	let sizeTiers = pricing.tiers;
	let base = {
		input: pricing.input,
		output: pricing.output,
		cacheRead: pricing.cacheRead,
		cacheWrite: pricing.cacheWrite,
	};

	if (pricing.dateTiers && timestamp) {
		const sortedByEarliestCutoff = [...pricing.dateTiers].sort(
			(a, b) => a.effectiveBefore - b.effectiveBefore
		);
		for (const dateTier of sortedByEarliestCutoff) {
			if (timestamp < dateTier.effectiveBefore) {
				base = {
					input: dateTier.input,
					output: dateTier.output,
					cacheRead: dateTier.cacheRead,
					cacheWrite: dateTier.cacheWrite,
				};
				sizeTiers = dateTier.tiers;
				break;
			}
		}
	}

	let rates = { ...base };

	if (sizeTiers) {
		const sorted = [...sizeTiers].sort((a, b) => b.inputTokensAbove - a.inputTokensAbove);
		for (const tier of sorted) {
			if (totalInput > tier.inputTokensAbove) {
				rates = {
					input: tier.input,
					output: tier.output,
					cacheRead: tier.cacheRead,
					cacheWrite: tier.cacheWrite,
				};
				break;
			}
		}
	}

	return rates;
}

function finiteNumber(value: unknown): value is number {
	return typeof value === "number" && isFinite(value);
}

/** Multiplier above 1, and each window satisfies 0 <= start < end <= 1440. */
function surgeRejection(surge: unknown): string | null {
	if (!surge || typeof surge !== "object") return "surge must be an object";
	const schedule = surge as SurgeSchedule;
	if (!finiteNumber(schedule.multiplier) || schedule.multiplier <= 1) {
		return "multiplier must be a finite number above 1";
	}
	if (!Array.isArray(schedule.windowsUtcMinutes)) return "windowsUtcMinutes must be a list of windows";
	for (const pair of schedule.windowsUtcMinutes) {
		if (!Array.isArray(pair) || !finiteNumber(pair[0]) || !finiteNumber(pair[1])) {
			return "each window is a pair of minute numbers";
		}
		if (pair[0] > pair[1]) {
			return "a window that wraps past midnight is two windows, each with start < end";
		}
		if (!(pair[0] >= 0 && pair[0] < pair[1] && pair[1] <= 1440)) {
			return "each window must satisfy 0 <= start < end <= 1440";
		}
	}
	if (schedule.weekendOffPeakFrom !== undefined && !finiteNumber(schedule.weekendOffPeakFrom)) {
		return "weekendOffPeakFrom must be a finite number";
	}
	return null;
}

export type PricingRejection = { key: string; reason: string };

const BUILT_IN_PRICING: Record<string, ModelPricing> = structuredClone(MODEL_PRICING);

/** Drops every user entry applied so far, restoring the built-in table. */
export function resetUserPricing(): void {
	for (const id of Object.keys(MODEL_PRICING)) if (!(id in BUILT_IN_PRICING)) delete MODEL_PRICING[id];
	Object.assign(MODEL_PRICING, structuredClone(BUILT_IN_PRICING));
}

/**
 * Pure merge — reading the pricing file from disk lives in
 * wtft-pricing-config.ts so this module stays fs-free.
 * Returns one entry per card that could not be stored, and one per surge
 * schedule that could not be walked. A bad rate stores nothing. A bad surge
 * keeps the rates and drops the schedule.
 */
export function applyUserPricing(overrides: Record<string, ModelPricing>): PricingRejection[] {
	const rejected: PricingRejection[] = [];
	const borrowLater: string[] = [];
	for (const [key, pricing] of Object.entries(overrides)) {
		if (!pricing || typeof pricing !== "object") continue;
		const { input, output, cacheRead, cacheWrite } = pricing;
		// Why validate: a malformed JSON entry must not poison cost math with NaN.
		if ([input, output, cacheRead, cacheWrite].some(v => typeof v !== "number" || !isFinite(v))) {
			rejected.push({ key, reason: "input, output, cacheRead and cacheWrite must be finite numbers" });
			continue;
		}
		const id = key.toLowerCase().trim();
		if (pricing.surge !== undefined && pricing.surge !== null) {
			const reason = surgeRejection(pricing.surge);
			if (reason) {
				rejected.push({ key, reason });
				const stored: ModelPricing = { ...pricing };
				delete stored.surge;
				MODEL_PRICING[id] = stored;
				continue;
			}
		}
		const stored: ModelPricing = { ...pricing };
		if (pricing.surge === null) delete stored.surge;
		else if (stored.surge === undefined) {
			const own = MODEL_PRICING[id]?.surge;
			if (own) stored.surge = own;
			else if (id.includes("deepseek")) borrowLater.push(id);
		}
		MODEL_PRICING[id] = stored;
	}
	for (const id of borrowLater) {
		const card = MODEL_PRICING[id];
		if (!card || card.surge !== undefined) continue;
		const carried = MODEL_PRICING[deepSeekSiblingKey(id)]?.surge;
		if (carried) card.surge = carried;
	}
	return rejected;
}

/**
 * Whether a model resolves to REAL pricing — a (user-merged) registry
 * entry, or one of the legacy hardcoded rate branches in calculateClaudeCost.
 * False means the cost for this model is a fallback figure, and the caller
 * marks it: the renderer appends "?" to the cost cell and the CLI prints one
 * stderr warning per distinct model.
 *
 * The `deepseek` test comes FIRST and returns false, mirroring the branch order
 * in calculateClaudeCost. An id containing both — say
 * `deepseek-opus` — takes the sibling-guess branch there, because that branch is
 * tested first; checking `opus` first here would call it priced while it is
 * charged from the flash card rather than the $5.00 the `opus` branch would
 * charge.
 * The two functions must agree on which branch a model reaches, so they
 * ask in the same order.
 *
 */
export function isModelPriced(model: string): boolean {
	if (!model) return false;
	if (lookupModelPricing(model)) return true;
	const m = model.toLowerCase();
	if (m.includes("deepseek") || isPointRelease(m)) return false;
	return m.includes("haiku") || m.includes("opus");
}

/**
 * The registry key calculateClaudeCost borrows when a DeepSeek id matches
 * nothing — the "Guess" branch, named once so the warning text and the branch
 * cannot disagree. Both call this; neither re-types the condition.
 */
export function deepSeekSiblingKey(model: string): "deepseek-v4-pro" | "deepseek-v4-flash" {
	return (model || "").toLowerCase().includes("v4-pro") ? "deepseek-v4-pro" : "deepseek-v4-flash";
}

export function describeFallbackPricing(model: string): string {
	const m = (model || "").toLowerCase();
	if (m.includes("deepseek")) {
		const note = surgeScheduleFor(model) ? " (surge multiplier applied)" : "";
		return `guessing with the ${deepSeekSiblingKey(m)} rate card${note}`;
	}
	return "using default $3/$15 rates";
}

/**
 *
 * Three rules, in order: an EXACT (lower-cased, trimmed) key wins outright;
 * otherwise the LONGEST registry key that is a substring of the ID wins, unless
 * the ID is a point release of it (see isPointRelease), which resolves to null.
 * Longest-first is load-bearing, not a tidiness preference — `deepseek-v4-flash`
 * is a substring of `deepseek-v4-flash-vision-exp`, so insertion order would
 * otherwise decide which card the longer model is priced with.
 *
 */
export function lookupModelPricing(model: string): ModelPricing | null {
	if (!model) return null;
	const m = model.toLowerCase().trim();
	if (MODEL_PRICING[m]) return MODEL_PRICING[m];
	// Fuzzy: the model ID contains a registry key (a provider prefix, a date
	// suffix). LONGEST KEY WINS.
	const hit = longestKeyIn(m);
	return hit && !hit.pointRelease ? MODEL_PRICING[hit.key] : null;
}

function longestKeyIn(m: string): { key: string; pointRelease: boolean } | null {
	const keysLongestFirst = Object.keys(MODEL_PRICING).sort((a, b) => b.length - a.length);
	for (const key of keysLongestFirst) {
		const at = m.indexOf(key);
		if (at < 0) continue;
		return { key, pointRelease: /^(-\d{1,2}(?!\d)|\d)/.test(m.slice(at + key.length)) };
	}
	return null;
}

/** True when the longest registry key inside `model` is followed by a release number
 *  (`claude-opus-5-6`, `claude-opus-4-10`): a model the registry has no row for, which no
 *  family card prices. */
export function isPointRelease(model: string): boolean {
	const m = (model || "").toLowerCase().trim();
	return !MODEL_PRICING[m] && (longestKeyIn(m)?.pointRelease ?? false);
}

/**
 * The card's surge schedule, or null when the card has none.
 *
 * An id that matches no card and contains `deepseek` borrows
 * {@link deepSeekSiblingKey}'s schedule, the same borrow
 * {@link calculateClaudeCost} uses for the rates.
 */
export function surgeScheduleFor(model: string | undefined): SurgeSchedule | null {
	if (!model) return null;
	const found = lookupModelPricing(model);
	if (found) return found.surge ?? null;
	const m = model.toLowerCase();
	if (!m.includes("deepseek")) return null;
	return MODEL_PRICING[deepSeekSiblingKey(model)]?.surge ?? null;
}

/**
 * The card's surge multiplier at `timestamp`, or 1 when the card has no
 * surge schedule.
 *
 * Reads the passed instant, never the host clock, except when the argument
 * is omitted (live callers). Zero means "unknown date" and returns 1.
 */
export function getPeakMultiplier(model: string | undefined, timestamp?: number): number {
	const surge = surgeScheduleFor(model);
	if (!surge) return 1;
	if (timestamp === 0) return 1;
	const ts = timestamp === undefined ? Date.now() : timestamp;
	const d = new Date(ts);
	if (surge.weekendOffPeakFrom !== undefined && ts >= surge.weekendOffPeakFrom) {
		const utcDay = d.getUTCDay();
		if (utcDay === 0 || utcDay === 6) return 1;
	}
	const utcTime = d.getUTCHours() * 60 + d.getUTCMinutes();
	for (const [start, end] of surge.windowsUtcMinutes) {
		if (utcTime >= start && utcTime < end) return surge.multiplier;
	}
	return 1;
}

export function calculateClaudeCost(model: string, usage: any, timestamp?: number): number {
	if (!usage) return 0;
	
	// Default to Claude Sonnet 4.6 pricing ($3/$15 per 1M tokens)
	// Cache write: 1.25x input (5-min TTL), 2.00x input (1-hour TTL)
	// Cache read: 0.10x input (Anthropic standard)
	let inputPrice = 3.00;
	let unpeakedInput = inputPrice;
	let outputPrice = 15.00;
	let cacheReadPrice = 0.30;
	let cacheWritePrice = 3.75; // 1.25x input for 5-min TTL
	
	const m = (model || "").toLowerCase();

	const registryPricing = lookupModelPricing(model);
	if (registryPricing) {
		const rates = resolveTieredRates(registryPricing, usage, timestamp);
		unpeakedInput = rates.input;
		const peak = getPeakMultiplier(model, timestamp);
		rates.input *= peak;
		rates.output *= peak;
		rates.cacheRead *= peak;
		inputPrice = rates.input;
		outputPrice = rates.output;
		cacheReadPrice = rates.cacheRead;
		cacheWritePrice = rates.cacheWrite; // already the per-1M 5-min TTL rate
	} else if (m.includes("deepseek")) {
		// A DeepSeek id no registry key matched — a model newer than this
		// registry. Guess with the closest sibling's entry, read FROM the
		// registry.
		const sibling = MODEL_PRICING[deepSeekSiblingKey(m)];
		const rates = resolveTieredRates(sibling, usage, timestamp);
		const peak = getPeakMultiplier(model, timestamp);
		inputPrice = rates.input * peak;
		outputPrice = rates.output * peak;
		cacheReadPrice = rates.cacheRead * peak;
		cacheWritePrice = 0;
	} else if (isPointRelease(m)) {
	} else if (m.includes("haiku")) {
		inputPrice = 1.00;
		outputPrice = 5.00;
		cacheReadPrice = 0.10;
		cacheWritePrice = 1.25;
	} else if (m.includes("opus")) {
		inputPrice = 5.00;
		outputPrice = 25.00;
		cacheReadPrice = 0.50;
		cacheWritePrice = 6.25;
	}
	
	let cacheWriteCost = 0;
	const cc = usage.cache_creation || {};
	const cw5m = cc.ephemeral_5m_input_tokens ?? 0;
	const cw1h = cc.ephemeral_1h_input_tokens ?? 0;
	const cwFlat = Math.max(0, (usage.cache_creation_input_tokens || 0) - cw5m - cw1h);
	
	// Registry models: use cacheWrite rate from pricing config (0 for models
	// that don't charge for cache writes, e.g. GPT-5.x via OpenAI Responses).
	// Non-registry models: use the legacy 1.25x/2.00x input-price heuristic.
	if (registryPricing) {
		// 1h-TTL writes bill at 2x BASE INPUT (API rule), not 2x the 5m rate —
		// Free-cache-write models stay free.
		const cw1hPrice = cacheWritePrice === 0 ? 0 : unpeakedInput * 2.00;
		cacheWriteCost =
			cw5m * (cacheWritePrice / 1000000) +
			cw1h * (cw1hPrice / 1000000) +
			cwFlat * (cacheWritePrice / 1000000);
	} else if (m.includes("deepseek")) {
		cacheWriteCost = 0;
	} else {
		cacheWriteCost =
			cw5m * (inputPrice * 1.25 / 1000000) +
			cw1h * (inputPrice * 2.00 / 1000000) +
			cwFlat * (inputPrice * 1.25 / 1000000);
	}
	
	const cost = 
		((usage.input_tokens || 0) * (inputPrice / 1000000)) +
		((usage.output_tokens || 0) * (outputPrice / 1000000)) +
		((usage.reasoning_tokens || usage.reasoning || 0) * (outputPrice / 1000000)) +
		cacheWriteCost +
		((usage.cache_read_input_tokens || 0) * (cacheReadPrice / 1000000));
		
	return cost;
}
