import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const MAX_LEN = 200;

export interface HeartbeatInput {
	courseName: string;
	weekIdx?: number;
	dayIdx?: number;
	dayTitle?: string;
	write: boolean;
}

/** Strip control characters / newlines, collapse whitespace, truncate. */
function clean(s: string | undefined): string {
	// eslint-disable-next-line no-control-regex
	const t = (s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim();
	return Array.from(t).slice(0, MAX_LEN).join('').trim();
}

/** Every argument uses --key=value so user text can never become a separate flag. */
export function buildHeartbeatArgs(i: HeartbeatInput): string[] {
	const course = clean(i.courseName) || 'Untitled course';
	let entity = course;
	if (i.weekIdx !== undefined) {
		entity = `Week ${i.weekIdx + 1}`;
		if (i.dayIdx !== undefined) {
			entity += ` · Day ${i.dayIdx + 1}`;
			const title = clean(i.dayTitle);
			if (title) entity += ` · ${title}`;
		}
	}
	entity = Array.from(entity).slice(0, MAX_LEN).join('');
	return [
		`--entity=${entity}`,
		'--entity-type=app',
		`--project=${course}`,
		`--category=${i.write ? 'designing' : 'planning'}`,
		'--plugin=Course Studio/1.0.0 course-studio-wakatime/1.0.0',
		...(i.write ? ['--write'] : [])
	];
}

/**
 * A desktop app launched from Finder has a minimal PATH, so look in the usual
 * install locations before falling back to a PATH lookup.
 */
export function resolveWakatimeCli(
	env: NodeJS.ProcessEnv = process.env,
	exists: (p: string) => boolean = existsSync,
	home: string = homedir()
): string {
	if (env.WAKATIME_CLI) return env.WAKATIME_CLI;
	const candidates = [
		join(home, '.wakatime', 'wakatime-cli'),
		'/opt/homebrew/bin/wakatime-cli',
		'/usr/local/bin/wakatime-cli'
	];
	return candidates.find((c) => exists(c)) ?? 'wakatime-cli';
}

export function sendHeartbeat(
	args: string[],
	spawnFn: typeof spawn = spawn,
	cli: string = resolveWakatimeCli()
): void {
	if (process.env.WAKATIME_DISABLED === '1') return;
	try {
		const child = spawnFn(cli, args, { detached: true, stdio: 'ignore' });
		child.on('error', () => {});
		child.unref();
	} catch {
		// never let tracking affect the app
	}
}
