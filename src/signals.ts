import type { PluginSpamSignal } from "@mailflare/plugin-sdk";
import type { SpamModelResult } from "./model/spam-model.js";

export type Band = "flagged" | "suspicious" | "unsure" | "ordinary";

export function bandOf({ probability, flagged }: SpamModelResult): Band {
	if (flagged) return "flagged";
	if (probability >= 0.5) return "suspicious";
	return probability <= 0.02 ? "ordinary" : "unsure";
}

/** A flagged message scores 90, above every spam threshold: the model can move it to Spam on its own. */
export function toSignals(result: SpamModelResult): PluginSpamSignal[] {
	const band = bandOf(result);
	if (band === "unsure") return [];
	const metadata = { probability: Number(result.probability.toFixed(3)), kind: result.kind };
	if (band === "ordinary") return [{ id: "model_ham", score: -8, reason: "Content looks like ordinary mail", metadata }];
	const reason = result.reasons[0] ?? "Content looks like unwanted mail";
	return [band === "flagged" ? { id: "model_spam", score: 90, reason, metadata } : { id: "model_suspicious", score: 45, reason, metadata }];
}
