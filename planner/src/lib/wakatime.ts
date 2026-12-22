export interface HeartbeatContext {
	weekIdx?: number;
	dayIdx?: number;
	write: boolean;
}

const THROTTLE_MS = 30_000;

function defaultSend(courseId: string) {
	return (ctx: object): void => {
		try {
			void fetch('/api/wakatime/heartbeat', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ courseId, ...ctx }),
				keepalive: true
			}).catch(() => {});
		} catch {
			// tracking must never affect the app
		}
	};
}

/**
 * Returns a throttled heartbeat function: at most one send per 30 s per `write`
 * value, but a change of week/day (vs the last one sent) sends immediately.
 */
export function createHeartbeat(
	courseId: string,
	send: (body: object) => void = defaultSend(courseId),
	now: () => number = Date.now
): (ctx: HeartbeatContext) => void {
	const last = new Map<boolean, { at: number; weekIdx?: number; dayIdx?: number }>();
	return (ctx) => {
		const prev = last.get(ctx.write);
		const t = now();
		const moved = !prev || prev.weekIdx !== ctx.weekIdx || prev.dayIdx !== ctx.dayIdx;
		// a backwards clock jump counts as expired
		if (!moved && t >= prev!.at && t - prev!.at < THROTTLE_MS) return;
		last.set(ctx.write, { at: t, weekIdx: ctx.weekIdx, dayIdx: ctx.dayIdx });
		try {
			const r = send({ courseId, ...ctx }) as unknown;
			if (r && typeof (r as Promise<unknown>).catch === 'function')
				(r as Promise<unknown>).catch(() => {});
		} catch {
			// swallow
		}
	};
}
