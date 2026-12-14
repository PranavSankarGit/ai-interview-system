const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./auth');

const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'ai_interview.db');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Candidate',
  plan TEXT NOT NULL DEFAULT 'Free Plan',
  target_role TEXT NOT NULL DEFAULT 'Software Engineer',
  experience_level TEXT NOT NULL DEFAULT '2-5 Years',
  avatar_personality TEXT NOT NULL DEFAULT 'Professional Mentor',
  voice_name TEXT NOT NULL DEFAULT '',
  ai_provider TEXT NOT NULL DEFAULT 'auto',
  gemini_api_key TEXT NOT NULL DEFAULT '',
  openai_api_key TEXT NOT NULL DEFAULT '',
  groq_api_key TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS interviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  role TEXT NOT NULL,
  experience_level TEXT NOT NULL,
  interview_type TEXT NOT NULL,
  custom_topic TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'completed',
  score INTEGER NOT NULL DEFAULT 0,
  clarity_score INTEGER NOT NULL DEFAULT 0,
  technical_score INTEGER NOT NULL DEFAULT 0,
  confidence_score INTEGER NOT NULL DEFAULT 0,
  duration_minutes INTEGER NOT NULL DEFAULT 15,
  strengths_json TEXT NOT NULL DEFAULT '[]',
  improvements_json TEXT NOT NULL DEFAULT '[]',
  summary TEXT NOT NULL DEFAULT '',
  scheduled_for TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT DEFAULT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS interview_answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  interview_id INTEGER NOT NULL,
  question_index INTEGER NOT NULL,
  question_text TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  user_answer TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  clarity_score INTEGER NOT NULL DEFAULT 0,
  technical_score INTEGER NOT NULL DEFAULT 0,
  confidence_score INTEGER NOT NULL DEFAULT 0,
  strengths_json TEXT NOT NULL DEFAULT '[]',
  improvements_json TEXT NOT NULL DEFAULT '[]',
  ai_feedback TEXT NOT NULL DEFAULT '',
  ideal_answer TEXT NOT NULL DEFAULT '',
  duration_seconds INTEGER NOT NULL DEFAULT 60,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (interview_id) REFERENCES interviews(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  question_id TEXT NOT NULL,
  question_text TEXT NOT NULL,
  domain TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, question_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS resume_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  target_role TEXT NOT NULL,
  resume_text TEXT NOT NULL,
  ats_score INTEGER NOT NULL,
  analysis_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
`);

function seedDemoData() {
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get('akash');
  if (existing) return;

  const passwordHash = hashPassword('Demo@123');
  const insertUser = db.prepare(`
    INSERT INTO users (name, email, username, password_hash, role, plan, target_role, experience_level)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = insertUser.run(
    'Akash',
    'akash@aiinterview.demo',
    'akash',
    passwordHash,
    'Candidate',
    'Free Plan',
    'Software Engineer',
    '2-5 Years'
  );
  const userId = Number(info.lastInsertRowid);

  const sampleInterviews = [
    {
      role: 'Software Engineer',
      exp: '2-5 Years',
      type: 'Technical',
      status: 'completed',
      score: 85,
      clarity: 84,
      tech: 87,
      conf: 84,
      dur: 40,
      strengths: ['Clear explanation of memory isolation', 'Strong hash table collision handling', 'Good time complexity analysis'],
      improvements: ['Mention distributed rate limiting edge cases', 'Provide concrete metrics in examples'],
      summary: 'Strong technical grasp of OS and data structure fundamentals with articulate pacing.',
      daysAgo: 2,
    },
    {
      role: 'Frontend Developer',
      exp: '2-5 Years',
      type: 'Technical',
      status: 'completed',
      score: 72,
      clarity: 76,
      tech: 71,
      conf: 70,
      dur: 45,
      strengths: ['Solid event loop breakdown', 'Good awareness of Core Web Vitals'],
      improvements: ['Elaborate on microtask starvation', 'Include ARIA keyboard navigation details'],
      summary: 'Good practical frontend intuition; sharpen accessibility and rendering pipeline depth.',
      daysAgo: 5,
    },
    {
      role: 'HR Interview',
      exp: '2-5 Years',
      type: 'Behavioral',
      status: 'completed',
      score: 68,
      clarity: 72,
      tech: 65,
      conf: 67,
      dur: 30,
      strengths: ['Authentic ownership of past mistake', 'Polite collaborative tone'],
      improvements: ['Quantify outcomes in STAR Result step', 'Keep intro under 90 seconds'],
      summary: 'Relatable stories; tighten structure using measurable STAR outcomes.',
      daysAgo: 7,
    },
    {
      role: 'Software Engineer',
      exp: '2-5 Years',
      type: 'System Design',
      status: 'completed',
      score: 81,
      clarity: 80,
      tech: 83,
      conf: 80,
      dur: 35,
      strengths: ['Effective Redis caching strategy', 'Clean Base62 key generation'],
      improvements: ['Discuss database replication lag and failover'],
      summary: 'Well-structured architecture thinking with clear read/write tradeoff reasoning.',
      daysAgo: 10,
    },
    {
      role: 'Data Scientist',
      exp: '2-5 Years',
      type: 'Technical',
      status: 'completed',
      score: 79,
      clarity: 78,
      tech: 82,
      conf: 77,
      dur: 32,
      strengths: ['Accurate precision-recall tradeoff for imbalanced datasets'],
      improvements: ['Explain power calculation for A/B testing duration'],
      summary: 'Good statistical intuition; strengthen experimentation guardrail details.',
      daysAgo: 14,
    },
    {
      role: 'Product Manager',
      exp: '2-5 Years',
      type: 'Mixed',
      status: 'completed',
      score: 83,
      clarity: 86,
      tech: 80,
      conf: 84,
      dur: 38,
      strengths: ['Structured RICE prioritization', 'Clear stakeholder alignment communication'],
      improvements: ['Define counter-metrics earlier when diagnosing DAU drops'],
      summary: 'Confident product framing and strong user empathy.',
      daysAgo: 18,
    },
  ];

  const insertInterview = db.prepare(`
    INSERT INTO interviews (
      user_id, role, experience_level, interview_type, status, score,
      clarity_score, technical_score, confidence_score, duration_minutes,
      strengths_json, improvements_json, summary, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?), datetime('now', ?))
  `);

  for (const item of sampleInterviews) {
    const offset = `-${item.daysAgo} days`;
    const res = insertInterview.run(
      userId,
      item.role,
      item.exp,
      item.type,
      item.status,
      item.score,
      item.clarity,
      item.tech,
      item.conf,
      item.dur,
      JSON.stringify(item.strengths),
      JSON.stringify(item.improvements),
      item.summary,
      offset,
      offset
    );

    if (item.daysAgo === 2) {
      db.prepare(`
        INSERT INTO interview_answers (
          interview_id, question_index, question_text, category, user_answer,
          score, clarity_score, technical_score, confidence_score,
          strengths_json, improvements_json, ai_feedback, ideal_answer, duration_seconds
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        Number(res.lastInsertRowid),
        0,
        'Explain the difference between a process and a thread, and how memory sharing works between them.',
        'Operating Systems',
        'A process runs in its own isolated virtual memory space, whereas threads belong to the same process and share the heap and code segments while keeping separate stacks and registers.',
        85,
        84,
        87,
        84,
        JSON.stringify(['Accurately distinguished virtual address space vs shared heap', 'Mentioned separate stacks and registers']),
        JSON.stringify(['Mention synchronization primitives like mutexes to prevent race conditions']),
        'Great structured response! You nailed memory isolation and shared heap concepts. Adding a quick note on mutexes/semaphores would make it a 95+ answer.',
        'A process has its own isolated virtual address space, while threads share the heap and code with separate stacks, requiring synchronization primitives for shared state.',
        72
      );
    }
  }

  // Upcoming scheduled interviews matching mockup
  const insertScheduled = db.prepare(`
    INSERT INTO interviews (
      user_id, role, experience_level, interview_type, status, scheduled_for, duration_minutes
    ) VALUES (?, ?, ?, ?, 'scheduled', ?, 30)
  `);
  insertScheduled.run(userId, 'Frontend Developer', '2-5 Years', 'Technical', 'Tomorrow, 10:00 AM');
  insertScheduled.run(userId, 'Product Manager', '2-5 Years', 'Mixed', 'Next Monday, 02:00 PM');

  // Seed 2 bookmarks
  db.prepare(`
    INSERT INTO bookmarks (user_id, question_id, question_text, domain, note)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    userId,
    'se-3',
    'How would you design a URL shortener service like bit.ly to handle millions of daily redirects with low latency?',
    'Software Engineer',
    'Review Base62 + Redis read-through caching.'
  );
}

// Safe migration for existing databases
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('groq_api_key')) {
  db.exec("ALTER TABLE users ADD COLUMN groq_api_key TEXT NOT NULL DEFAULT ''");
}

seedDemoData();

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    username: user.username,
    role: user.role,
    plan: user.plan,
    targetRole: user.target_role,
    experienceLevel: user.experience_level,
    avatarPersonality: user.avatar_personality,
    voiceName: user.voice_name,
    aiProvider: user.ai_provider,
    hasGeminiKey: Boolean(user.gemini_api_key || process.env.GEMINI_API_KEY),
    hasOpenAiKey: Boolean(user.openai_api_key || process.env.OPENAI_API_KEY),
    hasGroqKey: Boolean(user.groq_api_key || process.env.GROQ_API_KEY),
    createdAt: user.created_at,
  };
}

module.exports = {
  db,
  sanitizeUser,
};
