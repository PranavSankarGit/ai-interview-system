const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { db, sanitizeUser } = require('./src/db');
const { hashPassword, verifyPassword, signToken, verifyToken } = require('./src/auth');
const {
  generateInterviewQuestions,
  generateNextLiveQuestion,
  evaluateAnswer,
  analyzeResume,
  transcribeAudio,
  testAiConnection,
} = require('./src/aiEngine');
const { QUESTION_BANK, KNOWLEDGE_BASE } = require('./src/questionBank');

loadDotEnv(path.join(__dirname, '.env'));

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function loadDotEnv(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function sendJson(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = decodeURIComponent(part.slice(idx + 1).trim());
    out[k] = v;
  }
  return out;
}

function getAuthUser(req) {
  const authHeader = req.headers.authorization || '';
  let token = '';
  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    token = parseCookies(req).ai_interview_token || '';
  }
  const payload = verifyToken(token);
  if (!payload?.userId) return null;
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
  return user || null;
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function setSessionCookie(token, remember = true) {
  const maxAge = remember ? 7 * 24 * 60 * 60 : 24 * 60 * 60;
  return `ai_interview_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

function parseJsonSafe(str, fallback = []) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function formatInterviewRow(row) {
  return {
    id: row.id,
    role: row.role,
    experienceLevel: row.experience_level,
    interviewType: row.interview_type,
    customTopic: row.custom_topic,
    status: row.status,
    score: row.score,
    clarityScore: row.clarity_score,
    technicalScore: row.technical_score,
    confidenceScore: row.confidence_score,
    durationMinutes: row.duration_minutes,
    strengths: parseJsonSafe(row.strengths_json, []),
    improvements: parseJsonSafe(row.improvements_json, []),
    summary: row.summary,
    scheduledFor: row.scheduled_for,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

function buildDashboardData(user) {
  const completed = db
    .prepare(`SELECT * FROM interviews WHERE user_id = ? AND status = 'completed' ORDER BY datetime(created_at) DESC`)
    .all(user.id);
  const scheduled = db
    .prepare(`SELECT * FROM interviews WHERE user_id = ? AND status = 'scheduled' ORDER BY id DESC`)
    .all(user.id);

  const totalInterviews = completed.length;
  const averageScore =
    totalInterviews > 0
      ? Math.round(completed.reduce((sum, r) => sum + (r.score || 0), 0) / totalInterviews)
      : 0;

  const allStrengths = new Set();
  const allImprovements = new Set();
  let strongCount = 0;
  let avgCount = 0;
  let needsCount = 0;

  for (const row of completed) {
    for (const s of parseJsonSafe(row.strengths_json, [])) allStrengths.add(s);
    for (const imp of parseJsonSafe(row.improvements_json, [])) allImprovements.add(imp);
    if (row.score >= 80) strongCount++;
    else if (row.score >= 65) avgCount++;
    else needsCount++;
  }

  const totalDist = Math.max(strongCount + avgCount + needsCount, 1);
  const performanceDistribution = {
    strongPct: Math.round((strongCount / totalDist) * 100),
    averagePct: Math.round((avgCount / totalDist) * 100),
    needsImprovementPct: Math.max(0, 100 - Math.round((strongCount / totalDist) * 100) - Math.round((avgCount / totalDist) * 100)),
  };

  const trend = completed
    .slice(0, 8)
    .reverse()
    .map((r, idx) => ({
      label: `#${idx + 1}`,
      role: r.role,
      score: r.score,
    }));

  const topImprovement = [...allImprovements][0] || 'Practice system design questions and STAR quantification.';
  const aiTip =
    totalInterviews === 0
      ? 'Start your first 3D AI Avatar mock interview to unlock tailored feedback and score analytics.'
      : `Focus tip: ${topImprovement}`;

  return {
    kpis: {
      mockInterviews: totalInterviews,
      averageScore,
      strengthsCount: allStrengths.size,
      areasToImproveCount: allImprovements.size,
    },
    performanceDistribution,
    trend,
    recentInterviews: completed.slice(0, 5).map(formatInterviewRow),
    upcomingInterviews: scheduled.slice(0, 5).map(formatInterviewRow),
    strengthsList: [...allStrengths],
    improvementsList: [...allImprovements],
    aiTip,
    recommendedTopics: KNOWLEDGE_BASE.map((k) => ({
      id: k.id,
      title: k.title,
      questionCount: k.questionCount,
      tag: k.tag,
    })),
  };
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method.toUpperCase();

  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, runtime: process.version });
  }

  // Auth routes
  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await readJsonBody(req);
    const name = (body.name || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const username = (body.username || email.split('@')[0] || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const password = body.password || '';
    const role = body.role === 'Interviewer' ? 'Interviewer' : 'Candidate';

    if (!name || !email || password.length < 6) {
      return sendJson(res, 400, { error: 'Please provide name, valid email, and password (6+ characters).' });
    }
    const dup = db.prepare('SELECT id FROM users WHERE email = ? OR username = ?').get(email, username);
    if (dup) {
      return sendJson(res, 409, { error: 'An account with this email or username already exists.' });
    }

    const passwordHash = hashPassword(password);
    const info = db
      .prepare(`INSERT INTO users (name, email, username, password_hash, role) VALUES (?, ?, ?, ?, ?)`)
      .run(name, email, username, passwordHash, role);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid));
    const token = signToken({ userId: user.id });

    return sendJson(
      res,
      201,
      { user: sanitizeUser(user), token },
      { 'Set-Cookie': setSessionCookie(token, true) }
    );
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readJsonBody(req);
    const identifier = (body.identifier || body.email || body.username || '').trim().toLowerCase();
    const password = body.password || '';
    const remember = body.remember !== false;

    const user = db
      .prepare('SELECT * FROM users WHERE lower(email) = ? OR lower(username) = ?')
      .get(identifier, identifier);

    if (!user || !verifyPassword(password, user.password_hash)) {
      return sendJson(res, 401, { error: 'Invalid email/username or password.' });
    }

    const token = signToken({ userId: user.id });
    return sendJson(
      res,
      200,
      { user: sanitizeUser(user), token },
      { 'Set-Cookie': setSessionCookie(token, remember) }
    );
  }

  if (pathname === '/api/auth/oauth-demo' && method === 'POST') {
    const body = await readJsonBody(req);
    const role = body.role === 'Interviewer' ? 'Interviewer' : 'Candidate';
    let user = db.prepare('SELECT * FROM users WHERE username = ?').get('akash');
    if (user && user.role !== role) {
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, user.id);
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    }
    const token = signToken({ userId: user.id });
    return sendJson(
      res,
      200,
      { user: sanitizeUser(user), token },
      { 'Set-Cookie': setSessionCookie(token, true) }
    );
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    return sendJson(
      res,
      200,
      { ok: true },
      { 'Set-Cookie': 'ai_interview_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' }
    );
  }

  // Protected routes below
  const user = getAuthUser(req);
  if (!user) {
    return sendJson(res, 401, { error: 'Authentication required.' });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    return sendJson(res, 200, { user: sanitizeUser(user) });
  }

  if (pathname === '/api/profile' && method === 'PUT') {
    const body = await readJsonBody(req);
    const name = (body.name ?? user.name).trim() || user.name;
    const role = body.role === 'Interviewer' ? 'Interviewer' : body.role === 'Candidate' ? 'Candidate' : user.role;
    const targetRole = (body.targetRole ?? user.target_role).trim() || user.target_role;
    const experienceLevel = (body.experienceLevel ?? user.experience_level).trim() || user.experience_level;
    const avatarPersonality = (body.avatarPersonality ?? user.avatar_personality).trim() || user.avatar_personality;
    const voiceName = body.voiceName !== undefined ? String(body.voiceName) : user.voice_name;
    const aiProvider = body.aiProvider || user.ai_provider;
    const geminiKey = body.geminiApiKey !== undefined ? String(body.geminiApiKey).trim() : user.gemini_api_key;
    const openaiKey = body.openaiApiKey !== undefined ? String(body.openaiApiKey).trim() : user.openai_api_key;
    const groqKey = body.groqApiKey !== undefined ? String(body.groqApiKey).trim() : user.groq_api_key;

    db.prepare(`
      UPDATE users
      SET name = ?, role = ?, target_role = ?, experience_level = ?,
          avatar_personality = ?, voice_name = ?, ai_provider = ?,
          gemini_api_key = ?, openai_api_key = ?, groq_api_key = ?
      WHERE id = ?
    `).run(name, role, targetRole, experienceLevel, avatarPersonality, voiceName, aiProvider, geminiKey, openaiKey, groqKey, user.id);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    return sendJson(res, 200, { user: sanitizeUser(updated) });
  }

  if (pathname === '/api/dashboard' && method === 'GET') {
    return sendJson(res, 200, buildDashboardData(user));
  }

  if (pathname === '/api/ai/test' && method === 'POST') {
    const body = await readJsonBody(req);
    const provider = ['groq', 'gemini', 'openai'].includes(body.provider) ? body.provider : 'groq';
    const fallbackKey =
      provider === 'groq' ? user.groq_api_key : provider === 'gemini' ? user.gemini_api_key : user.openai_api_key;
    const apiKey = (body.apiKey || '').trim() || fallbackKey;
    const result = await testAiConnection({ provider, apiKey });
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  if (pathname === '/api/audio/transcribe' && method === 'POST') {
    const body = await readJsonBody(req, 12 * 1024 * 1024);
    if (!body.audioBase64) {
      return sendJson(res, 400, { error: 'Missing recorded audio payload.' });
    }
    const audioBuffer = Buffer.from(body.audioBase64, 'base64');
    const result = await transcribeAudio({
      user,
      audioBuffer,
      mimeType: body.mimeType || 'audio/webm',
    });
    return sendJson(res, result.ok ? 200 : 400, result);
  }

  if (pathname === '/api/interviews' && method === 'GET') {
    const rows = db.prepare('SELECT * FROM interviews WHERE user_id = ? ORDER BY id DESC').all(user.id);
    return sendJson(res, 200, { interviews: rows.map(formatInterviewRow) });
  }

  if (pathname === '/api/interviews/schedule' && method === 'POST') {
    const body = await readJsonBody(req);
    const role = (body.role || 'Software Engineer').trim();
    const experienceLevel = (body.experienceLevel || '2-5 Years').trim();
    const interviewType = (body.interviewType || 'Technical').trim();
    const scheduledFor = (body.scheduledFor || 'Tomorrow, 10:00 AM').trim();

    const info = db
      .prepare(`
        INSERT INTO interviews (user_id, role, experience_level, interview_type, status, scheduled_for, duration_minutes)
        VALUES (?, ?, ?, ?, 'scheduled', ?, 30)
      `)
      .run(user.id, role, experienceLevel, interviewType, scheduledFor);

    const created = db.prepare('SELECT * FROM interviews WHERE id = ?').get(Number(info.lastInsertRowid));
    return sendJson(res, 201, { interview: formatInterviewRow(created) });
  }

  if (pathname === '/api/interviews/start' && method === 'POST') {
    const body = await readJsonBody(req);
    const role = (body.role || 'Software Engineer').trim();
    const experienceLevel = (body.experienceLevel || '2-5 Years').trim();
    const interviewType = (body.interviewType || 'Technical').trim();
    const customTopic = (body.customTopic || '').trim();
    const questionCount = Math.min(8, Math.max(2, Number(body.questionCount) || 4));
    const singleQuestion = body.singleQuestion || null;

    let generated;
    if (singleQuestion && singleQuestion.question) {
      generated = {
        engine: 'targeted-practice',
        questions: [singleQuestion],
      };
    } else {
      generated = await generateInterviewQuestions({
        user,
        role,
        experienceLevel,
        interviewType,
        customTopic,
        count: questionCount,
      });
    }

    const info = db
      .prepare(`
        INSERT INTO interviews (user_id, role, experience_level, interview_type, custom_topic, status, duration_minutes)
        VALUES (?, ?, ?, ?, ?, 'in_progress', ?)
      `)
      .run(user.id, role, experienceLevel, interviewType, customTopic, generated.questions.length * 5);

    const interview = db.prepare('SELECT * FROM interviews WHERE id = ?').get(Number(info.lastInsertRowid));
    return sendJson(res, 201, {
      interview: formatInterviewRow(interview),
      engine: generated.engine,
      questions: generated.questions,
    });
  }

  const interviewDetailMatch = pathname.match(/^\/api\/interviews\/(\d+)$/);
  if (interviewDetailMatch) {
    const interviewId = Number(interviewDetailMatch[1]);
    const row = db.prepare('SELECT * FROM interviews WHERE id = ? AND user_id = ?').get(interviewId, user.id);
    if (!row) return sendJson(res, 404, { error: 'Interview not found.' });

    if (method === 'GET') {
      const answers = db
        .prepare('SELECT * FROM interview_answers WHERE interview_id = ? ORDER BY question_index ASC')
        .all(interviewId)
        .map((a) => ({
          id: a.id,
          questionIndex: a.question_index,
          questionText: a.question_text,
          category: a.category,
          userAnswer: a.user_answer,
          score: a.score,
          clarityScore: a.clarity_score,
          technicalScore: a.technical_score,
          confidenceScore: a.confidence_score,
          strengths: parseJsonSafe(a.strengths_json, []),
          improvements: parseJsonSafe(a.improvements_json, []),
          aiFeedback: a.ai_feedback,
          idealAnswer: a.ideal_answer,
          durationSeconds: a.duration_seconds,
        }));
      return sendJson(res, 200, { interview: formatInterviewRow(row), answers });
    }

    if (method === 'DELETE') {
      db.prepare('DELETE FROM interviews WHERE id = ? AND user_id = ?').run(interviewId, user.id);
      return sendJson(res, 200, { ok: true });
    }
  }

  const nextQuestionMatch = pathname.match(/^\/api\/interviews\/(\d+)\/next-question$/);
  if (nextQuestionMatch && method === 'POST') {
    const interviewId = Number(nextQuestionMatch[1]);
    const row = db.prepare('SELECT * FROM interviews WHERE id = ? AND user_id = ?').get(interviewId, user.id);
    if (!row) return sendJson(res, 404, { error: 'Interview not found.' });

    const answers = db
      .prepare('SELECT question_text, user_answer, score FROM interview_answers WHERE interview_id = ? ORDER BY question_index ASC')
      .all(interviewId)
      .map((a) => ({
        questionText: a.question_text,
        userAnswer: a.user_answer,
        score: a.score,
      }));

    const next = await generateNextLiveQuestion({
      user,
      role: row.role,
      experienceLevel: row.experience_level,
      interviewType: row.interview_type,
      customTopic: row.custom_topic,
      history: answers,
    });

    return sendJson(res, 200, next);
  }

  const answerMatch = pathname.match(/^\/api\/interviews\/(\d+)\/answer$/);
  if (answerMatch && method === 'POST') {
    const interviewId = Number(answerMatch[1]);
    const row = db.prepare('SELECT * FROM interviews WHERE id = ? AND user_id = ?').get(interviewId, user.id);
    if (!row) return sendJson(res, 404, { error: 'Interview not found.' });

    const body = await readJsonBody(req);
    const evaluation = await evaluateAnswer({
      user,
      role: row.role,
      question: body.questionText || '',
      userAnswer: body.userAnswer || '',
      keywords: Array.isArray(body.keywords) ? body.keywords : [],
      idealAnswer: body.idealAnswer || '',
      durationSeconds: Number(body.durationSeconds) || 60,
    });

    db.prepare(`
      INSERT INTO interview_answers (
        interview_id, question_index, question_text, category, user_answer,
        score, clarity_score, technical_score, confidence_score,
        strengths_json, improvements_json, ai_feedback, ideal_answer, duration_seconds
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      interviewId,
      Number(body.questionIndex) || 0,
      body.questionText || '',
      body.category || row.role,
      body.userAnswer || '',
      evaluation.score,
      evaluation.clarityScore,
      evaluation.technicalScore,
      evaluation.confidenceScore,
      JSON.stringify(evaluation.strengths),
      JSON.stringify(evaluation.improvements),
      evaluation.aiFeedback,
      evaluation.idealAnswer,
      Number(body.durationSeconds) || 60
    );

    return sendJson(res, 200, { evaluation });
  }

  const completeMatch = pathname.match(/^\/api\/interviews\/(\d+)\/complete$/);
  if (completeMatch && method === 'POST') {
    const interviewId = Number(completeMatch[1]);
    const row = db.prepare('SELECT * FROM interviews WHERE id = ? AND user_id = ?').get(interviewId, user.id);
    if (!row) return sendJson(res, 404, { error: 'Interview not found.' });

    const body = await readJsonBody(req);
    const answers = db.prepare('SELECT * FROM interview_answers WHERE interview_id = ?').all(interviewId);

    const count = Math.max(answers.length, 1);
    const avgScore = answers.length ? Math.round(answers.reduce((s, a) => s + a.score, 0) / count) : 0;
    const avgClarity = answers.length ? Math.round(answers.reduce((s, a) => s + a.clarity_score, 0) / count) : 0;
    const avgTech = answers.length ? Math.round(answers.reduce((s, a) => s + a.technical_score, 0) / count) : 0;
    const avgConf = answers.length ? Math.round(answers.reduce((s, a) => s + a.confidence_score, 0) / count) : 0;

    const strengths = [...new Set(answers.flatMap((a) => parseJsonSafe(a.strengths_json, [])))].slice(0, 5);
    const improvements = [...new Set(answers.flatMap((a) => parseJsonSafe(a.improvements_json, [])))].slice(0, 5);
    const totalSec = answers.reduce((s, a) => s + (a.duration_seconds || 0), 0);
    const durationMin = Math.max(1, Math.round((Number(body.durationSeconds) || totalSec || 120) / 60));

    const summary =
      avgScore >= 80
        ? `Excellent ${row.role} mock interview (${avgScore}%). Strong technical accuracy and confident delivery.`
        : avgScore >= 65
        ? `Solid ${row.role} practice session (${avgScore}%). Build on your strengths while tightening specifics.`
        : `Valuable baseline session (${avgScore}%). Review the suggested improvements and ideal answers to level up quickly.`;

    db.prepare(`
      UPDATE interviews
      SET status = 'completed',
          score = ?,
          clarity_score = ?,
          technical_score = ?,
          confidence_score = ?,
          duration_minutes = ?,
          strengths_json = ?,
          improvements_json = ?,
          summary = ?,
          completed_at = datetime('now')
      WHERE id = ?
    `).run(
      avgScore,
      avgClarity,
      avgTech,
      avgConf,
      durationMin,
      JSON.stringify(strengths),
      JSON.stringify(improvements),
      summary,
      interviewId
    );

    const updated = db.prepare('SELECT * FROM interviews WHERE id = ?').get(interviewId);
    return sendJson(res, 200, { interview: formatInterviewRow(updated) });
  }

  if (pathname === '/api/questions' && method === 'GET') {
    const domain = (url.searchParams.get('domain') || '').toLowerCase();
    const search = (url.searchParams.get('q') || '').toLowerCase();
    const bookmarkedIds = new Set(
      db.prepare('SELECT question_id FROM bookmarks WHERE user_id = ?').all(user.id).map((b) => b.question_id)
    );

    const items = QUESTION_BANK.filter((item) => {
      if (domain && domain !== 'all' && item.domain.toLowerCase() !== domain) return false;
      if (
        search &&
        !item.question.toLowerCase().includes(search) &&
        !item.category.toLowerCase().includes(search) &&
        !item.domain.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    }).map((item) => ({ ...item, bookmarked: bookmarkedIds.has(item.id) }));

    return sendJson(res, 200, { questions: items });
  }

  if (pathname === '/api/knowledge' && method === 'GET') {
    return sendJson(res, 200, { topics: KNOWLEDGE_BASE });
  }

  if (pathname === '/api/bookmarks' && method === 'GET') {
    const rows = db.prepare('SELECT * FROM bookmarks WHERE user_id = ? ORDER BY id DESC').all(user.id);
    return sendJson(res, 200, { bookmarks: rows });
  }

  if (pathname === '/api/bookmarks/toggle' && method === 'POST') {
    const body = await readJsonBody(req);
    const questionId = String(body.questionId || '').trim();
    if (!questionId) return sendJson(res, 400, { error: 'questionId is required' });

    const existing = db
      .prepare('SELECT id FROM bookmarks WHERE user_id = ? AND question_id = ?')
      .get(user.id, questionId);

    if (existing) {
      db.prepare('DELETE FROM bookmarks WHERE id = ?').run(existing.id);
      return sendJson(res, 200, { bookmarked: false });
    }

    db.prepare(`
      INSERT INTO bookmarks (user_id, question_id, question_text, domain, note)
      VALUES (?, ?, ?, ?, ?)
    `).run(user.id, questionId, body.questionText || '', body.domain || 'General', body.note || '');
    return sendJson(res, 200, { bookmarked: true });
  }

  if (pathname === '/api/resume' && method === 'GET') {
    const rows = db.prepare('SELECT * FROM resume_reviews WHERE user_id = ? ORDER BY id DESC LIMIT 10').all(user.id);
    return sendJson(
      res,
      200,
      {
        reviews: rows.map((r) => ({
          id: r.id,
          targetRole: r.target_role,
          atsScore: r.ats_score,
          analysis: parseJsonSafe(r.analysis_json, {}),
          createdAt: r.created_at,
        })),
      }
    );
  }

  if (pathname === '/api/resume/analyze' && method === 'POST') {
    const body = await readJsonBody(req);
    const targetRole = (body.targetRole || user.target_role || 'Software Engineer').trim();
    const resumeText = (body.resumeText || '').trim();
    if (resumeText.length < 30) {
      return sendJson(res, 400, { error: 'Please paste at least a short resume or summary (30+ characters).' });
    }

    const analysis = await analyzeResume({ user, targetRole, resumeText });
    const info = db
      .prepare(`INSERT INTO resume_reviews (user_id, target_role, resume_text, ats_score, analysis_json) VALUES (?, ?, ?, ?, ?)`)
      .run(user.id, targetRole, resumeText.slice(0, 8000), analysis.atsScore, JSON.stringify(analysis));

    return sendJson(res, 201, {
      id: Number(info.lastInsertRowid),
      targetRole,
      atsScore: analysis.atsScore,
      analysis,
    });
  }

  return sendJson(res, 404, { error: 'API route not found.' });
}

function serveStatic(req, res, pathname) {
  let relPath = pathname === '/' ? '/index.html' : pathname;
  try {
    relPath = decodeURIComponent(relPath);
  } catch {
    res.writeHead(400);
    return res.end('Bad Request');
  }

  const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback to index.html for unknown non-file routes
    filePath = path.join(PUBLIC_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': mime });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url.pathname);
    }
  } catch (err) {
    console.error('Request error:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Internal server error' });
    }
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`AI Interview System running at http://localhost:${PORT}`);
  });
}

module.exports = { server };
