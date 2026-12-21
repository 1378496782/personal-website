import assert from "node:assert/strict";
import test from "node:test";
import { handle } from "../worker/api.mjs";

const image =
	"data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAgACADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAYH/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AiwEy3EAAAAAB/9k=";
const origin = "https://xjtuzfw.top";
const variants = ["star", "badge"].map((style) => ({
	reason: "贴合耳朵",
	top: 0,
	hats: [{ style, x: 0.5, y: 0.37, width: 0.4, angle: -6, flip: false }],
}));
function setup() {
	const calls = [];
	const tickets = new Map();
	const quota = {
		reserve(source, ticket) {
			tickets.set(ticket, source);
			return "ok";
		},
		consume(source, ticket) {
			return tickets.get(ticket) === source && tickets.delete(ticket);
		},
	};
	const env = {
		SANTA_BIGMODEL_API_KEY: "fixture",
		SANTA_QUOTA: {
			getByName(name) {
				assert.equal(name, "global");
				return quota;
			},
		},
	};
	const mock = (_url, opts) => {
		calls.push(JSON.parse(opts.body));
		return Response.json({
			choices: [{ message: { content: JSON.stringify({ variants }) } }],
		});
	};
	function post(path = "plan", body = { image }, headers = {}, model = mock) {
		return handle(
			new Request(`${origin}/api/santa/${path}`, {
				method: "POST",
				headers: {
					Origin: origin,
					"CF-Connecting-IP": "192.0.2.1",
					"Content-Type": "application/json",
					...headers,
				},
				body: JSON.stringify(body),
			}),
			env,
			model,
		);
	}
	return { post, calls, tickets, quota, env };
}
test("one reservation covers one plan and one review of two previews", async () => {
	const { post, calls, tickets } = setup();
	const r = await post();
	assert.equal(r.status, 200);
	assert.equal(r.headers.get("Cache-Control"), "no-store");
	const data = await r.json();
	assert.deepEqual(data.variants, variants);
	assert.equal(tickets.size, 1);
	assert.notEqual(tickets.get(data.ticket), "192.0.2.1");
	const body = { ...data, image, previews: [image, image] };
	assert.equal(
		(await post("review", body, { "CF-Connecting-IP": "192.0.2.2" })).status,
		403,
	);
	assert.deepEqual(await (await post("review", body)).json(), { variants });
	assert.equal((await post("review", body)).status, 403);
	assert.equal(tickets.size, 0);
	assert.deepEqual(
		calls.map((c) => c.messages[1].content.length),
		[2, 4],
	);
	assert.ok(
		calls.every((c) => c.model === "glm-5.3-flash" && c.max_tokens === 1800),
	);
	assert.ok(!calls[1].messages[1].content[0].text.includes(variants[0].reason));
});
test("invalid input, origin and missing binding do not use quota", async () => {
	const { post, calls, tickets, env } = setup();
	assert.equal(
		(await post("plan", { image: "data:image/jpeg;base64,AAAA" })).status,
		400,
	);
	assert.equal(
		(await post("plan", { image, extra: "x".repeat(920000) })).status,
		400,
	);
	assert.equal(
		(await post("plan", { image }, { Origin: "https://example.com" })).status,
		403,
	);
	assert.equal(
		(await post("review", { image, variants, previews: [] })).status,
		400,
	);
	delete env.SANTA_BIGMODEL_API_KEY;
	assert.equal((await post()).status, 503);
	assert.equal(tickets.size, 0);
	assert.equal(calls.length, 0);
});
test("both caps and unavailable storage stop before inference", async () => {
	const { post, calls, quota } = setup();
	for (const error of ["minute", "daily"]) {
		quota.reserve = () => error;
		const r = await post();
		assert.equal(r.status, 429);
		assert.deepEqual(await r.json(), { error });
	}
	quota.reserve = () => {
		throw Error();
	};
	assert.equal((await post()).status, 503);
	assert.equal(calls.length, 0);
});
test("invalid plans and upstream errors are distinguished without raw content", async () => {
	const { post } = setup();
	const bad = { ...variants[0], hats: [{ ...variants[0].hats[0], width: 8 }] };
	for (const content of [
		"bad json",
		JSON.stringify({ variants: [bad, variants[1]] }),
		JSON.stringify({ variants: [] }),
		null,
	]) {
		const r = await post("plan", { image }, {}, () =>
			content === null
				? new Response("provider error", { status: 401 })
				: Response.json({ choices: [{ message: { content } }] }),
		);
		assert.equal(r.status, 502);
		assert.deepEqual(
			await r.json(),
			content === null
				? { error: "model", stage: "provider", status: 401 }
				: { error: "model", stage: "format" },
		);
	}
});

test("only numeric provider codes are forwarded, never upstream messages", async () => {
	const { post } = setup();
	for (const code of ["1210", 1305, "do not echo", ["1305"]]) {
		const r = await post("plan", { image }, {}, () =>
			Response.json({ error: { code, message: "private" } }, { status: 400 }),
		);
		const expected = { error: "model", stage: "provider", status: 400 };
		if (code === "1210" || code === 1305) expected.code = Number(code);
		assert.deepEqual(await r.json(), expected);
	}
});
test("network and timeout failures return distinct stages without error text", async () => {
	const { post } = setup();
	for (const name of ["TimeoutError", "TypeError"]) {
		const r = await post("plan", { image }, {}, () => {
			throw new DOMException("private", name);
		});
		assert.deepEqual(await r.json(), {
			error: "model",
			stage: name === "TimeoutError" ? "timeout" : "network",
		});
	}
});
test("Worker refuses redirects without requesting the next location", async () => {
	const { post } = setup();
	const modes = [];
	const response = await post("plan", { image }, {}, (_url, init) => {
		modes.push(init.redirect);
		return Response.redirect("https://example.invalid/next", 307);
	});
	assert.deepEqual(modes, ["manual"]);
	assert.equal(response.status, 502);
	assert.deepEqual(await response.json(), {
		error: "model",
		stage: "provider",
		status: 307,
	});
});
