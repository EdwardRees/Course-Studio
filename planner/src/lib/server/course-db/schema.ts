import type { Db } from './types';

export const SCHEMA_VERSION = 2;

const DDL = `
CREATE TABLE IF NOT EXISTS course (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	name TEXT NOT NULL,
	code TEXT NOT NULL,
	weeks_count INTEGER NOT NULL,
	start_date TEXT,
	meeting_days TEXT,
	enduring_understanding_bank TEXT,
	essential_question_bank TEXT,
	-- presence flags: child-table arrays can't tell [] from absent on their own
	has_holidays INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS holidays (
	id TEXT PRIMARY KEY,
	start_date TEXT NOT NULL,
	end_date TEXT,
	label TEXT NOT NULL,
	position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS topic_bank (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS weeks (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	position INTEGER NOT NULL,
	enduring_understandings TEXT,
	essential_questions TEXT,
	performance_tasks TEXT,
	other_evidence TEXT,
	multilingual_support TEXT
);
CREATE TABLE IF NOT EXISTS days (
	id TEXT PRIMARY KEY,
	week_id TEXT NOT NULL REFERENCES weeks(id) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	title TEXT NOT NULL,
	learning_objectives TEXT,
	differentiation TEXT,
	multilingual_support TEXT,
	slide_link TEXT,
	slide_resource_name TEXT,
	-- presence flags for optional child-table arrays ([] vs absent)
	has_itinerary INTEGER NOT NULL DEFAULT 0,
	has_activities INTEGER NOT NULL DEFAULT 0,
	has_quizzes INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_days_week ON days(week_id, position);
CREATE TABLE IF NOT EXISTS topics (
	id TEXT PRIMARY KEY,
	day_id TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	title TEXT NOT NULL,
	done INTEGER NOT NULL,
	expanded INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_topics_day ON topics(day_id, position);
CREATE TABLE IF NOT EXISTS subtopics (
	id TEXT PRIMARY KEY,
	topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	title TEXT NOT NULL,
	done INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subtopics_topic ON subtopics(topic_id, position);
CREATE TABLE IF NOT EXISTS activities (
	id TEXT PRIMARY KEY,
	day_id TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	title TEXT NOT NULL,
	type TEXT NOT NULL,
	duration TEXT,
	notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_activities_day ON activities(day_id, position);
CREATE TABLE IF NOT EXISTS itinerary_items (
	id TEXT PRIMARY KEY,
	day_id TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	duration TEXT NOT NULL,
	label TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_itinerary_day ON itinerary_items(day_id, position);
CREATE TABLE IF NOT EXISTS quizzes (
	id TEXT PRIMARY KEY,
	day_id TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	title TEXT NOT NULL,
	link TEXT,
	resource_name TEXT,
	expanded INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quizzes_day ON quizzes(day_id, position);
CREATE TABLE IF NOT EXISTS questions (
	id TEXT PRIMARY KEY,
	quiz_id TEXT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	type TEXT NOT NULL,
	data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_id, position);
CREATE TABLE IF NOT EXISTS assignments (
	id TEXT PRIMARY KEY,
	day_id TEXT NOT NULL REFERENCES days(id) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	type TEXT NOT NULL,
	title TEXT NOT NULL,
	expanded INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assignments_day ON assignments(day_id, position);
CREATE TABLE IF NOT EXISTS assignment_files (
	id TEXT PRIMARY KEY,
	assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
	position INTEGER NOT NULL,
	name TEXT NOT NULL,
	language TEXT NOT NULL,
	content TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assignment_files_assignment ON assignment_files(assignment_id, position);
CREATE TABLE IF NOT EXISTS concept_edges (
	from_topic TEXT NOT NULL REFERENCES topic_bank(id) ON DELETE CASCADE,
	to_topic TEXT NOT NULL REFERENCES topic_bank(id) ON DELETE CASCADE,
	PRIMARY KEY (from_topic, to_topic)
);
CREATE INDEX IF NOT EXISTS idx_concept_edges_to ON concept_edges(to_topic);
CREATE TABLE IF NOT EXISTS concept_node_positions (
	topic_id TEXT PRIMARY KEY REFERENCES topic_bank(id) ON DELETE CASCADE,
	x REAL NOT NULL,
	y REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS prerequisites (
	course_id TEXT NOT NULL PRIMARY KEY,
	position INTEGER NOT NULL
);
`;

/** DDL only; no pragmas, so it is safe inside a transaction. */
export function createTables(db: Db): void {
	db.exec(DDL);
}

/**
 * Idempotent. Callers opening a DB must enable foreign keys outside any
 * transaction (a no-op inside one); done here first for convenience.
 */
export function ensureSchema(db: Db): void {
	db.exec('PRAGMA foreign_keys = ON');
	db.transaction(() => {
		createTables(db);
		db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
	})();
}
