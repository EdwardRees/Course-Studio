import type { Db } from './types';

export function getConceptEdges(db: Db): Array<{ from: string; to: string }> {
	return (
		db.prepare('SELECT from_topic, to_topic FROM concept_edges ORDER BY rowid').all() as Array<{
			from_topic: string;
			to_topic: string;
		}>
	).map((r) => ({ from: r.from_topic, to: r.to_topic }));
}

function bankIds(db: Db): Set<string> {
	return new Set(
		(db.prepare('SELECT id FROM topic_bank').all() as Array<{ id: string }>).map((r) => r.id)
	);
}

export function setConceptEdges(db: Db, edges: Array<{ from: string; to: string }>): void {
	db.transaction(() => {
		const ids = bankIds(db);
		const seen = new Set<string>();
		db.prepare('DELETE FROM concept_edges').run();
		const ins = db.prepare('INSERT INTO concept_edges (from_topic, to_topic) VALUES (?, ?)');
		for (const e of edges) {
			if (!ids.has(e.from) || !ids.has(e.to)) {
				console.warn(`Dropping concept edge ${e.from} -> ${e.to}: topic not in topic bank`);
				continue;
			}
			const key = JSON.stringify([e.from, e.to]);
			if (seen.has(key)) continue;
			seen.add(key);
			ins.run(e.from, e.to);
		}
	})();
}

export function getConceptNodePositions(db: Db): Record<string, { x: number; y: number }> {
	const out: Record<string, { x: number; y: number }> = {};
	for (const r of db
		.prepare('SELECT topic_id, x, y FROM concept_node_positions ORDER BY rowid')
		.all() as Array<{ topic_id: string; x: number; y: number }>)
		out[r.topic_id] = { x: r.x, y: r.y };
	return out;
}

export function setConceptNodePositions(
	db: Db,
	positions: Record<string, { x: number; y: number }>
): void {
	db.transaction(() => {
		const ids = bankIds(db);
		db.prepare('DELETE FROM concept_node_positions').run();
		const ins = db.prepare('INSERT INTO concept_node_positions (topic_id, x, y) VALUES (?, ?, ?)');
		for (const [topicId, p] of Object.entries(positions)) {
			if (!ids.has(topicId)) {
				console.warn(`Dropping node position for ${topicId}: topic not in topic bank`);
				continue;
			}
			ins.run(topicId, p.x, p.y);
		}
	})();
}

export function getPrerequisites(db: Db): string[] {
	return (
		db.prepare('SELECT course_id FROM prerequisites ORDER BY position').all() as Array<{
			course_id: string;
		}>
	).map((r) => r.course_id);
}

export function setPrerequisites(db: Db, ids: string[]): void {
	db.transaction(() => {
		db.prepare('DELETE FROM prerequisites').run();
		const ins = db.prepare('INSERT INTO prerequisites (course_id, position) VALUES (?, ?)');
		let position = 0;
		for (const id of new Set(ids)) ins.run(id, position++);
	})();
}
