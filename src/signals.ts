import type { PluginSpamSignal } from "@mailflare/plugin-sdk";
import type { SpamModelResult } from "./model/spam-model.js";

export type Band = "flagged" | "suspicious" | "unsure" | "ordinary";

export function bandOf({ probability, flagged }: SpamModelResult): Band {
	if (flagged) return "flagged";
	if (probability >= 0.5) return "suspicious";
	return probability <= 0.02 ? "ordinary" : "unsure";
}

/**
 * 40 keeps the model alone below the strict spam threshold (55): it can mark mail suspicious, and needs one more sign
 * to move it to Spam.
 */
export function toSignals(result: SpamModelResult): PluginSpamSignal[] {
	const band = bandOf(result);
	if (band === "unsure") return [];
	const metadata = { probability: Number(result.probability.toFixed(3)), kind: result.kind };
	if (band === "ordinary") return [{ id: "model_ham", score: -8, reason: "Content looks like ordinary mail", metadata }];
	const reason = result.reasons[0] ?? "Content looks like unwanted mail";
	return [band === "flagged" ? { id: "model_spam", score: 40, reason, metadata } : { id: "model_suspicious", score: 25, reason, metadata }];
}
