import { definePlugin } from "@mailflare/plugin-sdk";
import { recordResult } from "./counts";
import { routes } from "./routes";
import { toSignals } from "./signals";

export default definePlugin({
	id: "email-spamml",
	version: "0.2.0",
	mailflare: ">=0.6.6",
	name: "Spam model (SpamML)",
	requires: ["app-email"],
	capabilities: ["messages:content", "settings", "storage"],
	// "score" (the default) adds to the spam score; "observe" only counts.
	settingsSchema: { mode: { type: "string", label: "Mode: observe or score", default: "score" } },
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
				return settings?.mode === "observe" ? [] : toSignals(result);
			},
		},
	},
});
