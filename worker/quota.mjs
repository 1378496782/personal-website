const DAY_MS = 86_400_000;
const BEIJING_OFFSET_MS = 8 * 3_600_000;
const WINDOW_MS = 60_000;
const TICKET_TTL_MS = 180_000;
const DAILY_LIMIT = 100;
const SOURCE_LIMIT = 3;

// Use one shared Durable Object and wrap reserve() in storage.transactionSync().
export class Quota {
	constructor(sql) {
		this.sql = sql;
		sql.exec(`CREATE TABLE IF NOT EXISTS santa_daily (
			id INTEGER PRIMARY KEY CHECK (id = 1),
			day INTEGER NOT NULL,
			used INTEGER NOT NULL
		)`);
		sql.exec(`CREATE TABLE IF NOT EXISTS santa_reservations (
			source_hash TEXT NOT NULL,
			reserved_ms INTEGER NOT NULL,
			ticket TEXT UNIQUE
		)`);
	}

	reserve(sourceHash, ticket, nowMs) {
		const day = Math.floor((nowMs + BEIJING_OFFSET_MS) / DAY_MS);
		const [today] = this.sql
			.exec("SELECT used FROM santa_daily WHERE day = ?", day)
			.toArray();
		const used = today?.used ?? 0;
		if (used >= DAILY_LIMIT) return "daily";

		// The rolling window includes consumed reservations and spans midnight.
		const [recent] = this.sql
			.exec(
				`SELECT COUNT(*) AS total FROM santa_reservations
				 WHERE source_hash = ? AND reserved_ms > ?`,
				sourceHash,
				nowMs - WINDOW_MS,
			)
			.toArray();
		if (recent.total >= SOURCE_LIMIT) return "minute";

		this.sql.exec(
			"INSERT INTO santa_reservations (source_hash, reserved_ms, ticket) VALUES (?, ?, ?)",
			sourceHash,
			nowMs,
			ticket,
		);
		this.sql.exec(
			"INSERT OR REPLACE INTO santa_daily (id, day, used) VALUES (1, ?, ?)",
			day,
			used + 1,
		);
		return "ok";
	}

	consume(sourceHash, ticket, nowMs) {
		const rows = this.sql
			.exec(
				`UPDATE santa_reservations SET ticket = NULL
				 WHERE source_hash = ? AND ticket = ? AND reserved_ms > ? AND reserved_ms <= ?
				 RETURNING 1`,
				sourceHash,
				ticket,
				nowMs - TICKET_TTL_MS,
				nowMs,
			)
			.toArray();
		return rows.length === 1;
	}

	cleanup(nowMs) {
		this.sql.exec(
			`DELETE FROM santa_reservations
			 WHERE reserved_ms <= ? OR (ticket IS NULL AND reserved_ms <= ?)`,
			nowMs - TICKET_TTL_MS,
			nowMs - WINDOW_MS,
		);
	}
}
