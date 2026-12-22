import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import { createTables, ensureSchema, SCHEMA_VERSION } from './schema';

const TABLES = [
	'activities',
	'assignment_files',
	'assignments',
	'concept_edges',
	'concept_node_positions',
	'course',
	'days',
	'holidays',
	'itinerary_items',
	'prerequisites',
	'questions',
	'quizzes',
	'subtopics',
	'topic_bank',
	'topics',
	'weeks'
];

function open() {
	const db = new Database(':memory:');
	ensureSchema(db);
	return db;
}

const count = (db: Database.Database, t: string) =>
	(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

describe('schema', () => {
	it('creates all tables and sets user_version 2', () => {
		const db = open();
		const names = (
			db
				.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
				.all() as { name: string }[]
		)
			.map((r) => r.name)
			.sort();
		expect(names).toEqual(TABLES);
		expect(SCHEMA_VERSION).toBe(2);
		expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(
			2
		);
	});

	it('ensureSchema is idempotent', () => {
		const db = open();
		db.prepare(
			"INSERT INTO holidays (id, start_date, label, position) VALUES ('h','2026-01-01','x',0)"
		).run();
		ensureSchema(db);
		createTables(db);
		expect(count(db, 'holidays')).toBe(1);
		expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(
			2
		);
	});

	it('deleting a week cascades to descendants', () => {
		const db = open();
		const ins = (sql: string) => db.exec(sql);
		ins("INSERT INTO weeks (id, title, position) VALUES ('w','W',0)");
		ins("INSERT INTO days (id, week_id, position, title) VALUES ('d','w',0,'D')");
		ins(
			"INSERT INTO topics (id, day_id, position, title, done, expanded) VALUES ('t','d',0,'T',0,1)"
		);
		ins("INSERT INTO subtopics (id, topic_id, position, title, done) VALUES ('s','t',0,'S',0)");
		ins("INSERT INTO activities (id, day_id, position, title, type) VALUES ('a','d',0,'A','demo')");
		ins(
			"INSERT INTO itinerary_items (id, day_id, position, duration, label) VALUES ('i','d',0,'5','L')"
		);
		ins("INSERT INTO quizzes (id, day_id, position, title, expanded) VALUES ('q','d',0,'Q',1)");
		ins(
			"INSERT INTO questions (id, quiz_id, position, type, data) VALUES ('qq','q',0,'true-false','{}')"
		);
		ins(
			"INSERT INTO assignments (id, day_id, position, type, title, expanded) VALUES ('as','d',0,'lab','A',1)"
		);
		ins(
			"INSERT INTO assignment_files (id, assignment_id, position, name, language, content) VALUES ('f','as',0,'a.py','python','')"
		);
		db.prepare('DELETE FROM weeks WHERE id = ?').run('w');
		for (const t of [
			'days',
			'topics',
			'subtopics',
			'activities',
			'itinerary_items',
			'quizzes',
			'questions',
			'assignments',
			'assignment_files'
		])
			expect(count(db, t), t).toBe(0);
	});

	it('deleting a topic_bank row cascades to concept_edges and concept_node_positions', () => {
		const db = open();
		db.exec(`INSERT INTO topic_bank (id, title, position) VALUES ('a','A',0),('b','B',1);
			INSERT INTO concept_edges (from_topic, to_topic) VALUES ('a','b');
			INSERT INTO concept_node_positions (topic_id, x, y) VALUES ('a',1,2),('b',3,4);`);
		db.prepare('DELETE FROM topic_bank WHERE id = ?').run('a');
		expect(count(db, 'concept_edges')).toBe(0);
		expect(count(db, 'concept_node_positions')).toBe(1);
	});

	it('prerequisites.course_id is NOT NULL', () => {
		const db = open();
		expect(() =>
			db.prepare('INSERT INTO prerequisites (course_id, position) VALUES (NULL, 0)').run()
		).toThrow(/NOT NULL/);
	});
});
