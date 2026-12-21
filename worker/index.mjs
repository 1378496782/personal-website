import { DurableObject } from "cloudflare:workers";
import { handle } from "./api.mjs";
import { Quota } from "./quota.mjs";

export class SantaQuota extends DurableObject {
	constructor(ctx, env) {
		super(ctx, env);
		this.quota = new Quota(ctx.storage.sql);
	}

	async reserve(source, ticket) {
		const now = Date.now();
		const result = this.ctx.storage.transactionSync(() => {
			this.quota.cleanup(now);
			return this.quota.reserve(source, ticket, now);
		});
		// Purge even if this was the last visitor of the season.
		if (result === "ok") await this.ctx.storage.setAlarm(now + 181000);
		return result;
	}

	consume(source, ticket) {
		return this.quota.consume(source, ticket, Date.now());
	}

	alarm() {
		this.quota.cleanup(Date.now());
	}
}

export default {
	fetch(request, env) {
		if (new URL(request.url).pathname.startsWith("/api/santa/")) {
			return handle(request, env);
		}
		return env.ASSETS.fetch(request);
	},
};
