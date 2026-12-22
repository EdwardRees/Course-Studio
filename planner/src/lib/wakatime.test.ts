import { describe, it, expect } from 'vitest';
import { createHeartbeat } from './wakatime.js';

function setup(send?: (b: object) => void) {
	let t = 1_000_000;
	const sent: Record<string, unknown>[] = [];
	const hb = createHeartbeat(
		'c1',
		send ?? ((b) => void sent.push(b as Record<string, unknown>)),
		() => t
	);
	return { hb, sent, advance: (ms: number) => (t += ms) };
}

describe('createHeartbeat', () => {
	it('sends the first call with the course id', () => {
		const { hb, sent } = setup();
		hb({ weekIdx: 0, dayIdx: 1, write: false });
		expect(sent).toEqual([{ courseId: 'c1', weekIdx: 0, dayIdx: 1, write: false }]);
	});
	it('second call within 30s is dropped', () => {
		const { hb, sent, advance } = setup();
		hb({ weekIdx: 0, dayIdx: 0, write: false });
		advance(29_999);
		hb({ weekIdx: 0, dayIdx: 0, write: false });
		expect(sent).toHaveLength(1);
	});
	it('call after 30s is sent', () => {
		const { hb, sent, advance } = setup();
		hb({ weekIdx: 0, dayIdx: 0, write: false });
		advance(30_000);
		hb({ weekIdx: 0, dayIdx: 0, write: false });
		expect(sent).toHaveLength(2);
	});
	it('changing day or week sends immediately', () => {
		const { hb, sent, advance } = setup();
		hb({ weekIdx: 0, dayIdx: 0, write: false });
		advance(10);
		hb({ weekIdx: 0, dayIdx: 1, write: false });
		advance(10);
		hb({ weekIdx: 1, dayIdx: 1, write: false });
		expect(sent).toHaveLength(3);
	});
	it('a dropped call does not move the last-sent position', () => {
		const { hb, sent, advance } = setup();
		hb({ weekIdx: 0, dayIdx: 0, write: false });
		advance(10);
		hb({ weekIdx: 0, dayIdx: 0, write: false }); // dropped
		advance(10);
		hb({ weekIdx: 0, dayIdx: 1, write: false }); // sent (differs)
		expect(sent).toHaveLength(2);
	});
	it('a clock that moves backwards counts as expired', () => {
		const { hb, sent, advance } = setup();
		hb({ weekIdx: 0, dayIdx: 0, write: false });
		advance(-60_000);
		hb({ weekIdx: 0, dayIdx: 0, write: false });
		expect(sent).toHaveLength(2);
	});
	it('write and browse throttle independently', () => {
		const { hb, sent, advance } = setup();
		hb({ weekIdx: 0, dayIdx: 0, write: false });
		advance(10);
		hb({ weekIdx: 0, dayIdx: 0, write: true });
		advance(10);
		hb({ weekIdx: 0, dayIdx: 0, write: true });
		advance(10);
		hb({ weekIdx: 0, dayIdx: 0, write: false });
		expect(sent.map((s) => s.write)).toEqual([false, true]);
	});
	it('send rejection is swallowed', async () => {
		const { hb } = setup(() => Promise.reject(new Error('net')) as never);
		const unhandled: unknown[] = [];
		const h = (e: unknown) => unhandled.push(e);
		process.on('unhandledRejection', h);
		expect(() => hb({ write: false })).not.toThrow();
		await new Promise((r) => setTimeout(r, 10));
		process.off('unhandledRejection', h);
		expect(unhandled).toEqual([]);
	});
	it('send throw is swallowed', () => {
		const { hb } = setup(() => {
			throw new Error('boom');
		});
		expect(() => hb({ write: true })).not.toThrow();
	});
	it('default send swallows fetch failures', async () => {
		const orig = globalThis.fetch;
		globalThis.fetch = (() => Promise.reject(new Error('offline'))) as never;
		try {
			const hb = createHeartbeat('c1');
			expect(() => hb({ write: false })).not.toThrow();
			await new Promise((r) => setTimeout(r, 10));
		} finally {
			globalThis.fetch = orig;
		}
	});
});
