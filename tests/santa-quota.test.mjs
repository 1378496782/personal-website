import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { Quota } from "../worker/quota.mjs";

const midnight = Date.parse("2026-12-25T00:00:00+08:00");

function setup(t) {
	const db = new DatabaseSync(":memory:");
	t.after(() => db.close());
	const sql = {
		exec(query, ...args) {
			const rows = db.prepare(query).all(...args);
			return { toArray: () => rows };
		},
	};
	return { db, sql, quota: new Quota(sql) };
}

test("the site-wide cap survives cleanup and restarts, then resets at Beijing midnight", (t) => {
	const { sql, quota } = setup(t);
	const now = midnight - 300_000;
	for (let i = 0; i < 3; i++) {
		assert.equal(quota.reserve("a", `a-${i}`, now), "ok");
	}
	assert.equal(quota.reserve("a", "denied", now), "minute");
	for (let i = 3; i < 100; i++) {
		assert.equal(quota.reserve(`source-${i}`, `ticket-${i}`, now), "ok");
	}
	quota.cleanup(midnight - 1);
	const restarted = new Quota(sql);
	assert.equal(restarted.reserve("b", "over", midnight - 1), "daily");
	assert.equal(restarted.reserve("b", "new", midnight), "ok");
	assert.equal(restarted.consume("b", "over", midnight), false);
});

test("the rolling limit spans midnight and expires each reservation separately", (t) => {
	const { quota } = setup(t);
	const start = midnight - 30_000;
	for (let i = 0; i < 3; i++) {
		assert.equal(quota.reserve("a", `a-${i}`, start + i * 1000), "ok");
	}
	assert.equal(quota.consume("a", "a-0", midnight), true);
	quota.cleanup(midnight);
	assert.equal(quota.reserve("a", "blocked", midnight), "minute");
	assert.equal(quota.consume("a", "blocked", midnight), false);
	assert.equal(quota.reserve("b", "other", midnight), "ok");
	assert.equal(quota.reserve("a", "early", start + 59_999), "minute");
	assert.equal(quota.reserve("a", "next", start + 60_000), "ok");
	assert.equal(quota.reserve("a", "extra", start + 60_000), "minute");
});

test("only the original source can consume a ticket once within 180 seconds", (t) => {
	const { quota } = setup(t);
	assert.equal(quota.reserve("a", "first", midnight), "ok");
	assert.equal(quota.reserve("a", "second", midnight), "ok");
	assert.equal(quota.consume("b", "first", midnight), false);
	assert.equal(quota.consume("a", "unknown", midnight), false);
	assert.equal(quota.consume("a", "first", midnight + 179_999), true);
	assert.equal(quota.consume("a", "first", midnight + 179_999), false);
	assert.equal(quota.consume("a", "second", midnight + 180_000), false);
});

test("cleanup removes consumed records after 60 seconds and unused ones after 180", (t) => {
	const { db, quota } = setup(t);
	quota.reserve("a", "used", midnight);
	quota.reserve("b", "unused", midnight);
	quota.consume("a", "used", midnight);
	const tickets = () =>
		db
			.prepare("SELECT ticket FROM santa_reservations ORDER BY source_hash")
			.all()
			.map((row) => row.ticket);
	quota.cleanup(midnight + 59_999);
	assert.deepEqual(tickets(), [null, "unused"]);
	quota.cleanup(midnight + 60_000);
	assert.deepEqual(tickets(), ["unused"]);
	quota.cleanup(midnight + 179_999);
	assert.deepEqual(tickets(), ["unused"]);
	quota.cleanup(midnight + 180_000);
	assert.deepEqual(tickets(), []);
});
