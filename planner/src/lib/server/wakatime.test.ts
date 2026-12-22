import { describe, it, expect, afterEach, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { buildHeartbeatArgs, sendHeartbeat, resolveWakatimeCli } from './wakatime.js';
vi.mock('node:child_process', () => ({ spawn: vi.fn() }));
import { spawn as mockedSpawn } from 'node:child_process';
import { POST } from '../../routes/api/wakatime/heartbeat/+server.js';

const base = { courseName: 'CS 101', write: false };
const get = (args: string[], key: string) =>
	args.find((a) => a.startsWith(`--${key}=`))?.slice(key.length + 3);

function fakeSpawn() {
	const calls: { cmd: string; args: string[]; opts: unknown }[] = [];
	const fn = ((cmd: string, args: string[], opts: unknown) => {
		calls.push({ cmd, args, opts });
		const ee = new EventEmitter() as EventEmitter & { unref: () => void };
		ee.unref = () => {};
		return ee;
	}) as never;
	return { fn, calls };
}

afterEach(() => {
	delete process.env.WAKATIME_DISABLED;
	vi.restoreAllMocks();
});

describe('buildHeartbeatArgs', () => {
	it('entity is "Week 3 · Day 2 · Loops" for idx 2/1', () => {
		const a = buildHeartbeatArgs({ ...base, weekIdx: 2, dayIdx: 1, dayTitle: 'Loops' });
		expect(get(a, 'entity')).toBe('Week 3 · Day 2 · Loops');
	});
	it('omits empty day title', () => {
		const a = buildHeartbeatArgs({ ...base, weekIdx: 0, dayIdx: 0, dayTitle: '' });
		expect(get(a, 'entity')).toBe('Week 1 · Day 1');
	});
	it('week-only entity', () => {
		expect(get(buildHeartbeatArgs({ ...base, weekIdx: 4 }), 'entity')).toBe('Week 5');
	});
	it('course name entity when neither', () => {
		expect(get(buildHeartbeatArgs(base), 'entity')).toBe('CS 101');
	});
	it('empty course name -> Untitled course', () => {
		const a = buildHeartbeatArgs({ courseName: '', write: false });
		expect(get(a, 'project')).toBe('Untitled course');
		expect(get(a, 'entity')).toBe('Untitled course');
	});
	it('hostile names stay inside a single --key=value arg', () => {
		const a = buildHeartbeatArgs({
			courseName: '--write "x" \'y\' 日本語\n--key=evil',
			weekIdx: 0,
			dayIdx: 0,
			dayTitle: '-rf $(x)\r\n--entity=bad',
			write: false
		});
		expect(a.every((x) => x.startsWith('--'))).toBe(true);
		expect(a.filter((x) => x.startsWith('--entity='))).toHaveLength(1);
		expect(a.filter((x) => x.startsWith('--project='))).toHaveLength(1);
		expect(a).not.toContain('--write');
		expect(a.some((x) => /[\r\n]/.test(x))).toBe(false);
		expect(get(a, 'project')).toContain('日本語');
		expect(a).toHaveLength(5);
	});
	it('truncates long values', () => {
		const a = buildHeartbeatArgs({ courseName: 'x'.repeat(1000), write: false });
		expect(get(a, 'project')!.length).toBeLessThanOrEqual(200);
	});
	it('write adds --write and designing, else planning', () => {
		const w = buildHeartbeatArgs({ ...base, write: true });
		expect(w).toContain('--write');
		expect(w).toContain('--category=designing');
		const r = buildHeartbeatArgs(base);
		expect(r).not.toContain('--write');
		expect(r).toContain('--category=planning');
	});
	it('has entity-type and plugin', () => {
		const a = buildHeartbeatArgs(base);
		expect(a).toContain('--entity-type=app');
		expect(a).toContain('--plugin=Course Studio/1.0.0 course-studio-wakatime/1.0.0');
	});
});

describe('sendHeartbeat', () => {
	it('spawns wakatime-cli detached with ignored stdio', () => {
		const s = fakeSpawn();
		sendHeartbeat(['--a=b'], s.fn);
		expect(s.calls).toEqual([
			{
				cmd: resolveWakatimeCli(),
				args: ['--a=b'],
				opts: { detached: true, stdio: 'ignore' }
			}
		]);
	});
	it('does not throw when the binary is missing (error event)', () => {
		const emitter = new EventEmitter() as EventEmitter & { unref: () => void };
		emitter.unref = () => {};
		const spawnFn = (() => emitter) as never;
		expect(() => sendHeartbeat(['--a=b'], spawnFn)).not.toThrow();
		expect(() => emitter.emit('error', new Error('ENOENT'))).not.toThrow();
	});
	it('does not throw when spawn throws synchronously', () => {
		const spawnFn = (() => {
			throw new Error('boom');
		}) as never;
		expect(() => sendHeartbeat([], spawnFn)).not.toThrow();
	});
	it('does nothing when WAKATIME_DISABLED=1', () => {
		process.env.WAKATIME_DISABLED = '1';
		const s = fakeSpawn();
		sendHeartbeat(['--a=b'], s.fn);
		expect(s.calls).toHaveLength(0);
	});
});

describe('resolveWakatimeCli', () => {
	const home = '/home/u';
	const none = () => false;
	it('prefers WAKATIME_CLI when set and non-empty', () => {
		expect(resolveWakatimeCli({ WAKATIME_CLI: '/x/wk' }, () => true, home)).toBe('/x/wk');
	});
	it('ignores an empty WAKATIME_CLI', () => {
		expect(resolveWakatimeCli({ WAKATIME_CLI: '' }, none, home)).toBe('wakatime-cli');
	});
	it('uses ~/.wakatime/wakatime-cli first', () => {
		expect(resolveWakatimeCli({}, () => true, home)).toBe('/home/u/.wakatime/wakatime-cli');
	});
	it('then /opt/homebrew/bin', () => {
		const ex = (p: string) => p !== '/home/u/.wakatime/wakatime-cli';
		expect(resolveWakatimeCli({}, ex, home)).toBe('/opt/homebrew/bin/wakatime-cli');
	});
	it('then /usr/local/bin', () => {
		const ex = (p: string) => p === '/usr/local/bin/wakatime-cli';
		expect(resolveWakatimeCli({}, ex, home)).toBe('/usr/local/bin/wakatime-cli');
	});
	it('falls back to PATH lookup', () => {
		expect(resolveWakatimeCli({}, none, home)).toBe('wakatime-cli');
	});
});

describe('POST /api/wakatime/heartbeat', () => {
	const call = (body: string) =>
		POST({
			request: new Request('http://x/api/wakatime/heartbeat', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body
			})
		} as never);

	it.each([
		['invalid json', '{nope'],
		['array', '[]'],
		['null', 'null'],
		['missing course', '{}'],
		['bad course id', '{"courseId":"../etc"}'],
		['non-string course', '{"courseId":5}'],
		['unknown course', '{"courseId":"no-such-course-zzz","weekIdx":-1,"dayIdx":"a","write":"yes"}']
	])('returns 204 without spawning for %s', async (_n, body) => {
		const res = await call(body);
		expect(res.status).toBe(204);
		expect(mockedSpawn).not.toHaveBeenCalled();
	});
});

describe('POST /api/wakatime/heartbeat (content-type)', () => {
	it('returns 204 without spawning for text/plain', async () => {
		vi.mocked(mockedSpawn).mockClear();
		const res = await POST({
			request: new Request('http://x/api/wakatime/heartbeat', {
				method: 'POST',
				headers: { 'content-type': 'text/plain' },
				body: JSON.stringify({ courseId: 'waka' })
			})
		} as never);
		expect(res.status).toBe(204);
		expect(mockedSpawn).not.toHaveBeenCalled();
	});
});

describe('POST /api/wakatime/heartbeat (saved course)', () => {
	let dataDir: string;
	let post: typeof POST;
	let spawnMock: ReturnType<typeof vi.fn>;

	beforeAll(async () => {
		dataDir = mkdtempSync(join(tmpdir(), 'planner-wakatime-'));
		process.env.PLANNER_DATA_DIR = dataDir;
		vi.resetModules();
		const db = await import('../db.server.js');
		db.saveCourse('waka', {
			name: 'Intro to CS',
			code: 'CS101',
			weeksCount: 1,
			topicBank: [],
			enduringUnderstandingBank: [],
			essentialQuestionBank: [],
			weeks: [
				{
					id: 'w1',
					title: 'Week 1',
					days: [{ id: 'd1', title: 'Loops', topics: [], assignments: [] }]
				}
			]
		} as never);
		post = (await import('../../routes/api/wakatime/heartbeat/+server.js')).POST;
		spawnMock = (await import('node:child_process')).spawn as never;
	});
	afterAll(() => {
		rmSync(dataDir, { recursive: true, force: true });
		delete process.env.PLANNER_DATA_DIR;
	});
	beforeEach(() => spawnMock.mockClear());

	async function run(body: object): Promise<string[]> {
		const res = await post({
			request: new Request('http://x/api/wakatime/heartbeat', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			})
		} as never);
		expect(res.status).toBe(204);
		expect(spawnMock).toHaveBeenCalledTimes(1);
		return spawnMock.mock.calls[0][1] as string[];
	}

	it('write:true -> designing, --write, week/day entity and course project', async () => {
		const a = await run({ courseId: 'waka', weekIdx: 0, dayIdx: 0, write: true });
		expect(a).toContain('--category=designing');
		expect(a).toContain('--write');
		expect(a).toContain('--project=Intro to CS');
		expect(a).toContain('--entity=Week 1 · Day 1 · Loops');
	});
	it('write:false -> planning without --write', async () => {
		const a = await run({ courseId: 'waka', weekIdx: 0, dayIdx: 0, write: false });
		expect(a).toContain('--category=planning');
		expect(a).not.toContain('--write');
	});
	it('out-of-range dayIdx degrades to the week entity', async () => {
		const a = await run({ courseId: 'waka', weekIdx: 0, dayIdx: 9, write: false });
		expect(a).toContain('--entity=Week 1');
	});
	it('out-of-range weekIdx degrades to the course name', async () => {
		const a = await run({ courseId: 'waka', weekIdx: 7, dayIdx: 0, write: false });
		expect(a).toContain('--entity=Intro to CS');
	});
});
