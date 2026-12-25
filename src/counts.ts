import type { PluginContext } from "@mailflare/plugin-sdk";
import type { SpamModelResult } from "./model/spam-model.js";
import { bandOf, type Band } from "./signals";

export type DayCounts = Record<Band | "total" | "phishing", number>;

const COLLECTION = "counts";

/**
 * One record per UTC day holding numbers only: nothing about any message. Messages scored at the same moment can
 * overwrite each other's count, so treat the numbers as close, not exact.
 */
export async function recordResult(ctx: PluginContext, result: SpamModelResult, now = new Date()): Promise<void> {
	const day = now.toISOString().slice(0, 10);
	const counts: DayCounts = (await ctx.storage?.get<DayCounts>(COLLECTION, day))?.data ?? { total: 0, flagged: 0, suspicious: 0, unsure: 0, ordinary: 0, phishing: 0 };
	counts.total += 1;
	counts[bandOf(result)] += 1;
	if (result.kind === "phishing") counts.phishing += 1;
	await ctx.storage?.put(COLLECTION, day, counts, { sort: Number(day.replaceAll("-", "")) });
}

/** The last 30 days that had mail, newest first. */
export async function readCounts(ctx: PluginContext): Promise<(DayCounts & { day: string })[]> {
	const records = (await ctx.storage?.list<DayCounts>(COLLECTION, { limit: 30 })) ?? [];
	return records.map((record) => ({ day: record.id, ...record.data }));
}
