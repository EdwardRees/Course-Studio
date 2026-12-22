export interface Subtopic {
	id: string;
	title: string;
	done: boolean;
}

export interface Topic {
	id: string;
	title: string;
	done: boolean;
	expanded: boolean;
	subtopics: Subtopic[];
}

export interface AssignmentFile {
	id: string;
	name: string;
	language: string;
	content: string;
}

export interface Assignment {
	id: string;
	type: 'in-class' | 'lab' | 'project' | 'extra-credit';
	title: string;
	files: AssignmentFile[];
	expanded: boolean;
}

export interface Differentiation {
	engagement?: string;
	representation?: string;
	expression?: string;
}

export interface VocabTerm {
	id: string;
	term: string;
	definition: string;
}

export interface Holiday {
	id: string;
	startDate: string;
	endDate?: string;
	label: string;
}

export interface MultilingualSupport {
	languageObjectives?: string[];
	keyVocabulary?: VocabTerm[];
	languageScaffolds?: string;
	homeLanguageConnections?: string;
}

export interface WeekMultilingualSupport {
	languageDemands?: string;
	unitVocabulary?: VocabTerm[];
}

export interface Activity {
	id: string;
	title: string;
	type: string;
	duration?: string;
	notes?: string;
}

export interface ItineraryItem {
	id: string;
	duration: string;
	label: string;
}

export interface MultipleChoiceQuestion {
	id: string;
	type: 'multiple-choice';
	question: string;
	codeSnippet?: string;
	codeLanguage?: string;
	choices: string[];
	correctIndex: number;
}

export interface TrueFalseQuestion {
	id: string;
	type: 'true-false';
	statement: string;
	isTrue: boolean;
	explanation?: string;
}

export interface FillInBlanksQuestion {
	id: string;
	type: 'fill-in-blanks';
	question: string;
	template: string;
	answers: string[];
}

export interface FindTheErrorQuestion {
	id: string;
	type: 'find-the-error';
	question: string;
	code: string;
	language: string;
	explanation: string;
}

export interface FreeResponseQuestion {
	id: string;
	type: 'free-response';
	prompt: string;
	starterCode: string;
	language: string;
	sampleSolution: string;
}

export type QuizQuestion =
	| MultipleChoiceQuestion
	| FillInBlanksQuestion
	| FindTheErrorQuestion
	| FreeResponseQuestion
	| TrueFalseQuestion;

export interface Quiz {
	id: string;
	title: string;
	questions: QuizQuestion[];
	link?: string;
	resourceName?: string;
	expanded: boolean;
}

export interface Day {
	id: string;
	title: string;
	topics: Topic[];
	assignments: Assignment[];
	itinerary?: ItineraryItem[];
	learningObjectives?: string[];
	activities?: Activity[];
	differentiation?: Differentiation;
	multilingualSupport?: MultilingualSupport;
	slideLink?: string;
	slideResourceName?: string;
	quizzes?: Quiz[];
}

export interface Week {
	id: string;
	title: string;
	days: Day[];
	enduringUnderstandings?: string[];
	essentialQuestions?: string[];
	performanceTasks?: string;
	otherEvidence?: string;
	multilingualSupport?: WeekMultilingualSupport;
}

export interface BankTopic {
	id: string;
	title: string;
}

export interface CourseInfo {
	id: string;
	name: string;
	code: string;
	prerequisites?: string[];
}

export interface Course {
	name: string;
	code: string;
	weeksCount: number;
	weeks: Week[];
	topicBank: BankTopic[];
	enduringUnderstandingBank?: string[];
	essentialQuestionBank?: string[];
	startDate?: string;
	meetingDays?: number[];
	holidays?: Holiday[];
}

export const ACTIVITY_TYPES = [
	{ id: 'discussion', label: 'Discussion' },
	{ id: 'think-pair-share', label: 'Think-Pair-Share' },
	{ id: 'pair-programming', label: 'Pair Programming' },
	{ id: 'problem-solving', label: 'Problem Solving' },
	{ id: 'demo', label: 'Demo / Walkthrough' },
	{ id: 'mini-lecture', label: 'Mini-Lecture' },
	{ id: 'quiz', label: 'Quiz / Poll' },
	{ id: 'group-work', label: 'Group Work' },
	{ id: 'individual', label: 'Individual Practice' },
	{ id: 'other', label: 'Other' }
] as const;

export const ASSIGNMENT_TYPES = [
	{ id: 'in-class' as const, label: 'In-Class', short: 'In-class assignment' },
	{ id: 'lab' as const, label: 'Lab', short: 'Lab' },
	{ id: 'project' as const, label: 'Project', short: 'Project' },
	{ id: 'extra-credit' as const, label: 'Extra Credit', short: 'Extra Credit' }
];

export const WEEKDAYS = [
	{ id: 0, label: 'Sun' },
	{ id: 1, label: 'Mon' },
	{ id: 2, label: 'Tue' },
	{ id: 3, label: 'Wed' },
	{ id: 4, label: 'Thu' },
	{ id: 5, label: 'Fri' },
	{ id: 6, label: 'Sat' }
] as const;

export const LANGUAGES = [
	'markdown',
	'python',
	'java',
	'javascript',
	'typescript',
	'c',
	'cpp',
	'csharp',
	'go',
	'rust',
	'ruby',
	'kotlin',
	'swift',
	'haskell',
	'racket',
	'sql',
	'shell',
	'html',
	'text'
];

export const LANGUAGE_EXT: Record<string, string> = {
	markdown: 'md',
	python: 'py',
	java: 'java',
	javascript: 'js',
	typescript: 'ts',
	c: 'c',
	cpp: 'cpp',
	csharp: 'cs',
	go: 'go',
	rust: 'rs',
	ruby: 'rb',
	kotlin: 'kt',
	swift: 'swift',
	haskell: 'hs',
	racket: 'rkt',
	sql: 'sql',
	shell: 'sh',
	html: 'html',
	text: 'txt'
};
