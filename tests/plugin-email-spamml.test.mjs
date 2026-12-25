import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

/* The plugin with a stand-in model; the real one is checked too when it is installed. */

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(plugin, "../..");
const manifest = JSON.parse(readFileSync(join(plugin, "package.json"), "utf8"));
const outDir = mkdtempSync(join(tmpdir(), "plugin-email-spamml-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

async function load(name, entry, plugins = []) {
	const outfile = join(outDir, `${name}.mjs`);
	await build({ entryPoints: [entry], outfile, bundle: true, platform: "node", format: "esm", target: "node20", tsconfig: join(root, "tsconfig.json"), logLevel: "silent", plugins });
	return import(pathToFileURL(outfile).href);
}

const fakeModel = {
	name: "fake-model",
	setup(builder) {
		builder.onResolve({ filter: /^spamml$/ }, () => ({ path: "spamml", namespace: "fake" }));
		builder.onLoad({ filter: /.*/, namespace: "fake" }, () => ({ contents: "export const score = (email) => { globalThis.__seen = email; return globalThis.__result; };" }));
	},
};
const entry = join(plugin, "src", "index.ts");
const { default: definition } = await load("fake", entry, [fakeModel]);

const result = (probability, extra = {}) => ({ probability, flagged: probability >= 0.99, kind: probability >= 0.99 ? "spam" : "ham", threshold: 0.99, reasons: probability >= 0.99 ? ["Contains a form"] : [], ...extra });
const event = { subject: "Secret subject", from: "a@b.example", replyTo: null, text: "Secret body", html: null, attachments: [{ filename: "a.txt", type: "text/plain" }] };

function context(mode) {
	const records = new Map();
	let settings = mode ? { mode } : {};
	return {
		records,
		log: () => {},
		settings: { get: async () => ({ mode: "observe", ...settings }), set: async (patch) => { settings = { ...settings, ...patch }; } },
		storage: {
			get: async (_collection, id) => (records.has(id) ? { id, data: records.get(id) } : null),
			put: async (_collection, id, data) => { records.set(id, structuredClone(data)); },
			list: async () => [...records].map(([id, data]) => ({ id, data })),
		},
	};
}

const handle = (ctx) => definition.hooks["email:spamSignals"].handler(event, ctx);
const route = (method) => definition.routes.find((item) => item.method === method);

test("the definition matches the manifest", () => {
	const meta = manifest.mailflare;
	assert.equal(definition.id, meta.id);
	assert.equal(definition.version, manifest.version);
	assert.equal(definition.mailflare, meta.mailflare);
	assert.deepEqual(definition.capabilities, meta.capabilities);
	assert.deepEqual(definition.requires, Object.keys(meta.requires));
	assert.match(manifest.dependencies.spamml, /^github:coworkinc\/spamml#v\d/);
});

test("observe is the default: no score, and only numbers are kept", async () => {
	const ctx = context();
	for (const probability of [0.999, 0.7, 0.3, 0.001]) {
		globalThis.__result = result(probability);
		assert.deepEqual(await handle(ctx), []);
	}
	assert.deepEqual([...ctx.records.values()], [{ total: 4, flagged: 1, suspicious: 1, unsure: 1, ordinary: 1, phishing: 0 }]);
	assert.ok(!JSON.stringify([...ctx.records]).includes("Secret"));
	assert.equal(globalThis.__seen.fromAddr, "a@b.example");
});

test("score mode gives the agreed points", async () => {
	const ctx = context("score");
	const points = async (probability, extra) => {
		globalThis.__result = result(probability, extra);
		return (await handle(ctx)).map((signal) => [signal.id, signal.score]);
	};
	assert.deepEqual(await points(0.999), [["model_spam", 40]]);
	assert.deepEqual(await points(0.5), [["model_suspicious", 25]]);
	assert.deepEqual(await points(0.499), []);
	assert.deepEqual(await points(0.021), []);
	assert.deepEqual(await points(0.02), [["model_ham", -8]]);
});

test("a count that cannot be saved does not stop the score", async () => {
	const ctx = context("score");
	ctx.storage.put = async () => { throw new Error("database away"); };
	globalThis.__result = result(0.999);
	assert.equal((await handle(ctx))[0].score, 40);
});

test("the primary admin can read the counts and change the mode", async () => {
	const ctx = context();
	const put = (body) => route("PUT").handler({ request: new Request("http://x/", { method: "PUT", body }) }, ctx);
	assert.equal(route("GET").permission, "primary");
	assert.equal(route("PUT").permission, "primary");
	assert.equal((await put('{"mode":"delete"}')).status, 400);
	assert.equal((await put("not json")).status, 400);
	assert.equal((await (await put('{"mode":"score"}')).json()).mode, "score");
	assert.equal((await (await route("GET").handler({}, ctx)).json()).mode, "score");
});

const core = join(root, "src", "lib", "plugins", "spam-signals-utils.ts");
test("core accepts the plugin's signals", { skip: !existsSync(core) && "this Mailflare has no email:spamSignals hook" }, async () => {
	const { runSpamSignalHook } = await load("core", core);
	globalThis.__result = result(0.999);
	const signals = await runSpamSignalHook([definition], event, () => context("score"), (_id, error) => assert.fail(error));
	assert.deepEqual(signals.map((signal) => [signal.id, signal.score]), [["email-spamml:model_spam", 40]]);
});

const installed = await import("spamml").then(() => true, () => false);
test("the installed model scores an obvious phish", { skip: !installed && "spamml is not installed" }, async () => {
	const { default: real } = await load("real", entry);
	const signals = await real.hooks["email:spamSignals"].handler({
		...event,
		subject: "Urgent: your account has been suspended",
		from: "PayPal Security <service@secure-update-center.top>",
		text: null,
		html: '<p>Dear customer,</p><p>Verify your password within 24 hours or your account will be closed.</p><p><a href="http://192.0.2.7/paypal/login">https://www.paypal.com/verify</a></p>',
		attachments: [],
	}, context("score"));
	assert.equal(signals[0]?.score, 40);
});
