import { definePlugin } from "@mailflare/plugin-sdk";
import { recordResult } from "./counts";
import { routes } from "./routes";
import { toSignals } from "./signals";

export default definePlugin({
	id: "email-spamml",
	version: "0.1.0",
	mailflare: ">=0.6.6",
	name: "Spam model (SpamML)",
	requires: ["app-email"],
	capabilities: ["messages:content", "settings", "storage"],
	// "observe" (the default) only counts; "score" also adds to the spam score.
	settingsSchema: { mode: { type: "string", label: "Mode: observe or score", default: "observe" } },
	routes,
	hooks: {
		"email:spamSignals": {
			timeout: 5000,
			handler: async ({ subject, from, replyTo, text, html, attachments }, ctx) => {
				// Loaded on the first message, not when the server starts.
				const { score } = await import("./model/spam-model.js");
				const result = score({ subject, text, html, fromAddr: from, replyTo, attachments });
				await recordResult(ctx, result).catch((error) => ctx.log("Could not record the count", error));
				const settings = await ctx.settings?.get();
				return settings?.mode === "score" ? toSignals(result) : [];
			},
		},
	},
});
