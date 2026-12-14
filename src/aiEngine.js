const { QUESTION_BANK } = require('./questionBank');

/**
 * Resolve which AI provider and key to use based on user settings and env vars.
 */
function resolveAiConfig(user) {
  const pref = (user?.ai_provider || process.env.AI_PROVIDER || 'auto').toLowerCase();
  const groqKey = user?.groq_api_key || process.env.GROQ_API_KEY || '';
  const geminiKey = user?.gemini_api_key || process.env.GEMINI_API_KEY || '';
  const openaiKey = user?.openai_api_key || process.env.OPENAI_API_KEY || '';

  if (pref === 'offline') return { provider: 'offline', apiKey: '' };
  if (pref === 'groq' && groqKey) return { provider: 'groq', apiKey: groqKey };
  if (pref === 'gemini' && geminiKey) return { provider: 'gemini', apiKey: geminiKey };
  if (pref === 'openai' && openaiKey) return { provider: 'openai', apiKey: openaiKey };
  if (groqKey) return { provider: 'groq', apiKey: groqKey };
  if (geminiKey) return { provider: 'gemini', apiKey: geminiKey };
  if (openaiKey) return { provider: 'openai', apiKey: openaiKey };
  return { provider: 'offline', apiKey: '' };
}

function detectProviderFromKey(apiKey, fallback = 'groq') {
  const k = String(apiKey || '').trim();
  if (k.startsWith('gsk_')) return 'groq';
  if (k.startsWith('AIza')) return 'gemini';
  if (k.startsWith('sk-')) return 'openai';
  return fallback;
}

/**
 * Call Groq, Gemini, or OpenAI returning parsed JSON, or null on failure so caller falls back cleanly.
 */
async function callExternalLlmJson(config, systemPrompt, userPrompt) {
  if (config.provider === 'offline' || !config.apiKey) return null;

  try {
    if (config.provider === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          response_format: { type: 'json_object' },
          temperature: 0.4,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      return text ? JSON.parse(text) : null;
    }

    if (config.provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(config.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      return text ? JSON.parse(text) : null;
    }

    if (config.provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          temperature: 0.4,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      return text ? JSON.parse(text) : null;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Generate tailored interview questions for a domain, experience level, and interview type.
 */
async function generateInterviewQuestions({ user, role, experienceLevel, interviewType, customTopic, count = 4 }) {
  const config = resolveAiConfig(user);
  if (config.provider !== 'offline') {
    const sys = 'You are an expert AI technical & HR interviewer. Output strictly valid JSON.';
    const prompt = `Generate ${count} realistic interview questions for:
Role: ${role}
Experience Level: ${experienceLevel}
Interview Type: ${interviewType}
Custom Topic/Focus: ${customTopic || 'None'}
Avatar Personality: ${user?.avatar_personality || 'Professional Mentor'}

Return JSON:
{
  "engine": "${config.provider}",
  "questions": [
    {
      "id": "q-1",
      "question": "spoken question text concise enough for an AI avatar to read naturally",
      "category": "short topic tag",
      "difficulty": "Beginner|Intermediate|Senior",
      "keywords": ["6 to 8 key concepts expected in strong answer"],
      "idealAnswer": "concise 2-3 sentence model answer"
    }
  ]
}`;
    const llm = await callExternalLlmJson(config, sys, prompt);
    if (llm?.questions && Array.isArray(llm.questions) && llm.questions.length > 0) {
      return { engine: config.provider, questions: llm.questions.slice(0, count) };
    }
  }

  // Smart Offline Question Generator
  let pool = QUESTION_BANK.filter((q) => {
    const roleMatch = role === 'Custom Interview' || q.domain.toLowerCase() === role.toLowerCase();
    const typeMatch = interviewType === 'Mixed' || q.type.toLowerCase() === interviewType.toLowerCase();
    return roleMatch && typeMatch;
  });

  if (pool.length < count) {
    const domainOnly = QUESTION_BANK.filter((q) => q.domain.toLowerCase() === role.toLowerCase());
    pool = [...new Set([...pool, ...domainOnly])];
  }

  if (customTopic && customTopic.trim()) {
    const topic = customTopic.trim();
    const customQuestions = [
      {
        id: `custom-1`,
        domain: role,
        type: interviewType,
        difficulty: experienceLevel.includes('5+') ? 'Senior' : 'Intermediate',
        question: `In the context of ${role}, explain the core architecture and key tradeoffs you consider when working with ${topic}.`,
        keywords: [topic.toLowerCase(), 'tradeoff', 'scalability', 'performance', 'testing', 'architecture', 'example'],
        idealAnswer: `Strong answers clearly define ${topic}, explain real-world tradeoffs (complexity vs maintainability or latency vs consistency), and walk through a concrete implementation example.`,
        category: topic,
      },
      {
        id: `custom-2`,
        domain: role,
        type: interviewType,
        difficulty: 'Intermediate',
        question: `Describe a challenging bug, bottleneck, or design decision you encountered involving ${topic}, and how you resolved it.`,
        keywords: ['situation', 'root cause', 'solution', 'metrics', 'impact', 'testing', topic.toLowerCase()],
        idealAnswer: `Frame the context clearly, explain how you diagnosed the root cause, detail the fix and verification strategy, and quantify the final improvement.`,
        category: `${topic} Practice`,
      },
    ];
    pool = [...customQuestions, ...pool];
  }

  if (pool.length < count) {
    pool = [...new Set([...pool, ...QUESTION_BANK])];
  }

  // Deterministic-feeling shuffle weighted toward experience level
  const selected = pool.slice(0, count).map((q, idx) => ({
    id: q.id || `q-${idx + 1}`,
    question: q.question,
    category: q.category || q.domain,
    difficulty: q.difficulty || 'Intermediate',
    keywords: q.keywords || [],
    idealAnswer: q.idealAnswer || '',
  }));

  return { engine: 'smart-offline', questions: selected };
}

/**
 * Evaluate a candidate's answer and produce scores, strengths, improvements, and spoken avatar feedback.
 */
async function evaluateAnswer({ user, role, question, userAnswer, keywords = [], idealAnswer = '', durationSeconds = 60 }) {
  const cleaned = (userAnswer || '').trim();
  const config = resolveAiConfig(user);

  if (config.provider !== 'offline' && cleaned.length >= 10) {
    const sys = 'You are an encouraging yet rigorous AI Interviewer evaluating a spoken/written candidate answer. Output strictly valid JSON.';
    const prompt = `Role: ${role}
Avatar Personality: ${user?.avatar_personality || 'Professional Mentor'}
Question: ${question}
Expected Key Concepts: ${keywords.join(', ')}
Model Answer Reference: ${idealAnswer}
Candidate Answer (${durationSeconds}s): "${cleaned}"

Return JSON:
{
  "score": 0-100 integer,
  "clarityScore": 0-100 integer,
  "technicalScore": 0-100 integer,
  "confidenceScore": 0-100 integer,
  "strengths": ["1-3 concise bullet points"],
  "improvements": ["1-3 actionable bullet points"],
  "spokenFeedback": "2 concise, natural spoken sentences for the 3D AI avatar to say aloud to the candidate",
  "aiFeedback": "Detailed 2-3 sentence constructive written evaluation",
  "followUpHint": "Optional brief follow-up tip"
}`;
    const llm = await callExternalLlmJson(config, sys, prompt);
    if (llm && typeof llm.score === 'number') {
      return {
        engine: config.provider,
        score: clampScore(llm.score),
        clarityScore: clampScore(llm.clarityScore ?? llm.score),
        technicalScore: clampScore(llm.technicalScore ?? llm.score),
        confidenceScore: clampScore(llm.confidenceScore ?? llm.score),
        strengths: Array.isArray(llm.strengths) ? llm.strengths : [],
        improvements: Array.isArray(llm.improvements) ? llm.improvements : [],
        spokenFeedback: llm.spokenFeedback || llm.aiFeedback || 'Thank you for that response. Let us continue.',
        aiFeedback: llm.aiFeedback || llm.spokenFeedback || '',
        idealAnswer,
      };
    }
  }

  // Smart Offline Rubric Evaluation
  if (cleaned.length < 12) {
    return {
      engine: 'smart-offline',
      score: 32,
      clarityScore: 38,
      technicalScore: 28,
      confidenceScore: 34,
      strengths: ['Attempted a response promptly'],
      improvements: [
        'Expand your answer to at least 3-4 structured sentences',
        'Include concrete technical terms or a real-world example',
      ],
      spokenFeedback: 'Your response was quite brief. Try expanding with core concepts and a specific example on the next question.',
      aiFeedback: 'This answer is too short to fully demonstrate your knowledge. Aim for 45 to 90 seconds covering the core principle, tradeoffs, and one concrete example.',
      idealAnswer,
    };
  }

  const lower = cleaned.toLowerCase();
  const words = cleaned.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const matchedKeywords = keywords.filter((kw) => lower.includes(kw.toLowerCase()));
  const keywordRatio = keywords.length > 0 ? matchedKeywords.length / Math.min(keywords.length, 5) : 0.6;

  // Structure & depth heuristics
  const hasStructure = /(first|second|because|however|therefore|for example|such as|specifically|result|tradeoff|while|whereas)/i.test(cleaned);
  const hasQuantification = /(\d+%|\d+ms|\d+x|o\(|million|thousand|reduced|improved|increased)/i.test(cleaned);
  const fillerMatches = (lower.match(/\b(um|uh|like|basically|actually|kind of|sort of)\b/g) || []).length;

  const lengthScore = wordCount >= 75 ? 92 : wordCount >= 45 ? 82 : wordCount >= 25 ? 70 : 54;
  const technicalScore = clampScore(45 + keywordRatio * 42 + (hasQuantification ? 8 : 0));
  const clarityScore = clampScore(52 + (hasStructure ? 22 : 8) + Math.min(wordCount, 70) * 0.28 - fillerMatches * 4);
  const confidenceScore = clampScore(55 + (wordCount >= 35 ? 20 : 8) + (hasStructure ? 12 : 0) - fillerMatches * 5);
  const overall = clampScore(technicalScore * 0.45 + clarityScore * 0.3 + confidenceScore * 0.25);

  const strengths = [];
  if (matchedKeywords.length > 0) {
    strengths.push(`Covered key concepts: ${matchedKeywords.slice(0, 4).join(', ')}`);
  }
  if (hasStructure) {
    strengths.push('Logical reasoning and clear transitional structure');
  }
  if (wordCount >= 45) {
    strengths.push('Good depth and elaboration appropriate for an interview');
  }
  if (strengths.length === 0) {
    strengths.push('Direct and focused response without unnecessary tangents');
  }

  const missingKeywords = keywords.filter((kw) => !lower.includes(kw.toLowerCase())).slice(0, 3);
  const improvements = [];
  if (missingKeywords.length > 0) {
    improvements.push(`Consider incorporating concepts like ${missingKeywords.join(', ')}`);
  }
  if (!hasQuantification) {
    improvements.push('Back up claims with concrete metrics, complexity bounds, or measurable outcomes');
  }
  if (wordCount < 35) {
    improvements.push('Add a brief practical example to make your answer memorable');
  }
  if (fillerMatches >= 3) {
    improvements.push('Pause briefly instead of using filler words to sound even more confident');
  }
  if (improvements.length === 0) {
    improvements.push('Keep refining conciseness so every point lands within 60-90 seconds');
  }

  let spokenFeedback = '';
  if (overall >= 82) {
    spokenFeedback = `Great job! You explained the core concepts clearly${matchedKeywords.length ? `, especially ${matchedKeywords[0]}` : ''}. Let us move on to the next question.`;
  } else if (overall >= 65) {
    spokenFeedback = `Solid answer with good clarity. To push it higher, try mentioning ${missingKeywords[0] || 'a concrete example or metric'}.`;
  } else {
    spokenFeedback = `Good start, though there is room to go deeper on ${missingKeywords[0] || 'the underlying tradeoffs'}. Let us keep practicing.`;
  }

  const aiFeedback = `${spokenFeedback} Overall score: ${overall}/100 (Technical: ${technicalScore}, Clarity: ${clarityScore}, Confidence: ${confidenceScore}).`;

  return {
    engine: 'smart-offline',
    score: overall,
    clarityScore,
    technicalScore,
    confidenceScore,
    strengths,
    improvements,
    spokenFeedback,
    aiFeedback,
    idealAnswer,
  };
}

/**
 * Analyze a candidate's resume against a target role.
 */
async function analyzeResume({ user, targetRole, resumeText }) {
  const text = (resumeText || '').trim();
  const config = resolveAiConfig(user);

  if (config.provider !== 'offline' && text.length > 40) {
    const sys = 'You are an expert ATS & technical career coach. Output strictly valid JSON.';
    const prompt = `Analyze this resume for target role "${targetRole}":
"""
${text.slice(0, 6000)}
"""
Return JSON:
{
  "atsScore": 0-100 integer,
  "matchedSkills": ["list"],
  "missingKeywords": ["list"],
  "strengths": ["2-4 bullets"],
  "improvements": ["2-4 actionable bullets"],
  "tailoredQuestions": ["3 interview questions tailored to this candidate's resume"]
}`;
    const llm = await callExternalLlmJson(config, sys, prompt);
    if (llm && typeof llm.atsScore === 'number') {
      return { engine: config.provider, ...llm, atsScore: clampScore(llm.atsScore) };
    }
  }

  // Smart Offline Resume Analyzer
  const roleKeywords = {
    'Software Engineer': ['javascript', 'typescript', 'python', 'java', 'node', 'sql', 'git', 'api', 'rest', 'docker', 'aws', 'testing', 'data structures', 'algorithms', 'react'],
    'Frontend Developer': ['javascript', 'typescript', 'react', 'html', 'css', 'accessibility', 'performance', 'redux', 'next', 'webpack', 'vite', 'responsive', 'testing'],
    'Data Scientist': ['python', 'sql', 'machine learning', 'pandas', 'numpy', 'scikit-learn', 'pytorch', 'tensorflow', 'statistics', 'a/b testing', 'visualization', 'nlp'],
    'Product Manager': ['roadmap', 'metrics', 'kpi', 'user research', 'a/b', 'agile', 'stakeholder', 'prioritization', 'retention', 'funnel', 'launch', 'strategy'],
    'HR Interview': ['communication', 'leadership', 'collaboration', 'mentoring', 'project', 'team', 'conflict', 'ownership', 'agile'],
  };

  const expected = roleKeywords[targetRole] || roleKeywords['Software Engineer'];
  const lower = text.toLowerCase();
  const matchedSkills = expected.filter((k) => lower.includes(k));
  const missingKeywords = expected.filter((k) => !lower.includes(k)).slice(0, 6);

  const hasMetrics = /(\d+%|\$\d+|\d+x|\d+\+?\s*(users|ms|requests|hours|projects))/i.test(text);
  const hasActionVerbs = /(built|designed|implemented|led|optimized|reduced|increased|launched|architected|developed)/i.test(text);
  const wordCount = text.split(/\s+/).filter(Boolean).length;

  const coverage = matchedSkills.length / Math.max(expected.length * 0.65, 1);
  const atsScore = clampScore(42 + Math.min(coverage, 1) * 35 + (hasMetrics ? 12 : 0) + (hasActionVerbs ? 8 : 0) + (wordCount > 120 ? 5 : 0));

  const strengths = [];
  if (matchedSkills.length >= 3) strengths.push(`Strong domain keyword alignment (${matchedSkills.slice(0, 5).join(', ')})`);
  if (hasMetrics) strengths.push('Includes quantified impact and measurable achievements');
  if (hasActionVerbs) strengths.push('Uses strong ownership action verbs');
  if (strengths.length === 0) strengths.push('Clear foundation ready for role-specific keyword tailoring');

  const improvements = [];
  if (!hasMetrics) improvements.push('Add measurable numbers (e.g., "reduced API latency by 35%" or "served 10k users")');
  if (missingKeywords.length > 0) improvements.push(`Weave in relevant ${targetRole} keywords where truthful: ${missingKeywords.slice(0, 4).join(', ')}`);
  if (wordCount < 100) improvements.push('Expand project bullet points using Action + Tool + Impact framing');
  if (improvements.length === 0) improvements.push('Tailor your top summary directly to the target job description');

  const tailoredQuestions = [
    `Walk me through the most technically challenging project on your resume for ${targetRole}.`,
    matchedSkills[0]
      ? `You highlight ${matchedSkills[0]} on your resume—what tradeoff or limitation did you encounter while using it in production?`
      : `How do you validate quality, reliability, and performance in your projects?`,
    `If you were hired as a ${targetRole} tomorrow, which of your past experiences would help you ramp up fastest?`,
  ];

  return {
    engine: 'smart-offline',
    atsScore,
    matchedSkills,
    missingKeywords,
    strengths,
    improvements,
    tailoredQuestions,
  };
}

function clampScore(val) {
  const n = Math.round(Number(val) || 0);
  return Math.max(10, Math.min(99, n));
}

/**
 * Generate a single live, adaptive next question based on prior Q&A history.
 */
async function generateNextLiveQuestion({ user, role, experienceLevel, interviewType, customTopic, history = [] }) {
  const config = resolveAiConfig(user);
  const askedQuestions = history.map((h) => h.questionText);

  if (config.provider !== 'offline') {
    const sys = 'You are Santhosh, an expert AI interviewer conducting a live adaptive interview. Output strictly valid JSON.';
    const historySummary = history
      .map((h, i) => `Q${i + 1}: ${h.questionText}\nCandidate Answer: ${h.userAnswer}\nScore: ${h.score}/100`)
      .join('\n\n');

    const prompt = `Role: ${role}
Experience Level: ${experienceLevel}
Interview Type: ${interviewType}
Custom Focus: ${customTopic || 'None'}
Avatar Personality: ${user?.avatar_personality || 'Professional Mentor'}

Conversation History So Far:
${historySummary || 'Starting interview'}

Generate the NEXT live interview question that adapts to the candidate's previous answer(s) — either probing deeper on what they mentioned, exploring a gap, or advancing to the next relevant topic. Do NOT repeat any previous question.

Return JSON:
{
  "id": "live-${Date.now()}",
  "question": "concise natural spoken question for Santhosh to ask aloud",
  "category": "short topic tag",
  "difficulty": "Beginner|Intermediate|Senior",
  "keywords": ["6 to 8 expected key concepts"],
  "idealAnswer": "concise 2-3 sentence model answer"
}`;

    const llm = await callExternalLlmJson(config, sys, prompt);
    if (llm?.question) {
      return {
        engine: config.provider,
        question: {
          id: llm.id || `live-${Date.now()}`,
          question: llm.question,
          category: llm.category || role,
          difficulty: llm.difficulty || 'Intermediate',
          keywords: Array.isArray(llm.keywords) ? llm.keywords : [],
          idealAnswer: llm.idealAnswer || '',
        },
      };
    }
  }

  // Smart Offline adaptive fallback avoiding previously asked questions
  const pool = QUESTION_BANK.filter(
    (q) =>
      !askedQuestions.includes(q.question) &&
      (role === 'Custom Interview' || q.domain.toLowerCase() === role.toLowerCase())
  );
  const fallbackPool = pool.length ? pool : QUESTION_BANK.filter((q) => !askedQuestions.includes(q.question));
  const pick = fallbackPool[0] || QUESTION_BANK[history.length % QUESTION_BANK.length];
  return {
    engine: 'smart-offline',
    question: {
      id: pick.id || `live-${Date.now()}`,
      question: pick.question,
      category: pick.category || role,
      difficulty: pick.difficulty || 'Intermediate',
      keywords: pick.keywords || [],
      idealAnswer: pick.idealAnswer || '',
    },
  };
}

/**
 * Transcribe recorded microphone audio using Free Groq Whisper, Free Gemini Audio, or OpenAI Whisper.
 */
async function transcribeAudio({ user, audioBuffer, mimeType = 'audio/webm' }) {
  const groqKey = user?.groq_api_key || process.env.GROQ_API_KEY || '';
  const geminiKey = user?.gemini_api_key || process.env.GEMINI_API_KEY || '';
  const openaiKey = user?.openai_api_key || process.env.OPENAI_API_KEY || '';
  const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim();

  // 1. Free Groq Whisper (whisper-large-v3-turbo)
  if (groqKey) {
    try {
      const ext = cleanMime.includes('mp4') ? 'mp4' : cleanMime.includes('ogg') ? 'ogg' : 'webm';
      const form = new FormData();
      form.append('file', new Blob([audioBuffer], { type: cleanMime }), `answer.${ext}`);
      form.append('model', 'whisper-large-v3-turbo');
      form.append('language', 'en');

      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${groqKey}` },
        body: form,
      });
      if (res.ok) {
        const data = await res.json();
        return { ok: true, text: (data.text || '').trim(), engine: 'groq-whisper' };
      }
    } catch {
      // fall through to next provider
    }
  }

  // 2. Free Gemini 2.5 Flash native audio transcription
  if (geminiKey) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: 'Transcribe this spoken interview answer verbatim into plain English text. Return only the transcription.' },
                { inlineData: { mimeType: cleanMime, data: audioBuffer.toString('base64') } },
              ],
            },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        return { ok: true, text: text.trim(), engine: 'gemini-audio' };
      }
    } catch {
      // fall through
    }
  }

  // 3. OpenAI Whisper fallback if user provided a funded OpenAI key
  if (openaiKey) {
    try {
      const ext = cleanMime.includes('mp4') ? 'mp4' : cleanMime.includes('ogg') ? 'ogg' : 'webm';
      const form = new FormData();
      form.append('file', new Blob([audioBuffer], { type: cleanMime }), `answer.${ext}`);
      form.append('model', 'whisper-1');
      form.append('language', 'en');

      const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${openaiKey}` },
        body: form,
      });

      if (!res.ok) {
        const errText = await res.text();
        if (res.status === 429) {
          return {
            ok: false,
            error: 'OpenAI has no credits left (429). Use a FREE Groq key (console.groq.com) or FREE Gemini key (aistudio.google.com) in "Connect Free AI API"!',
          };
        }
        return { ok: false, error: `OpenAI Whisper error (${res.status}): ${errText.slice(0, 160)}` };
      }

      const data = await res.json();
      return { ok: true, text: (data.text || '').trim(), engine: 'openai-whisper' };
    } catch (err) {
      return { ok: false, error: err.message || 'Audio transcription failed.' };
    }
  }

  return {
    ok: false,
    error: 'No AI key configured for mic transcription. Connect a FREE Groq or Gemini API key above!',
  };
}

/**
 * Verify a Groq, Gemini, or OpenAI API key live.
 */
async function testAiConnection({ provider, apiKey }) {
  if (!apiKey) return { ok: false, error: 'API key is empty.' };
  const resolved = detectProviderFromKey(apiKey, provider);
  try {
    if (resolved === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          max_tokens: 12,
          messages: [{ role: 'user', content: 'Say OK' }],
        }),
      });
      if (!res.ok) {
        const msg = await res.text();
        return { ok: false, error: `Groq rejected key (${res.status}): ${msg.slice(0, 140)}` };
      }
      return { ok: true, provider: 'groq', message: 'Free Groq connected! Live Llama-3.3 questions + Free Whisper mic enabled.' };
    }

    if (resolved === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          max_tokens: 12,
          messages: [{ role: 'user', content: 'Say OK' }],
        }),
      });
      if (!res.ok) {
        const msg = await res.text();
        return { ok: false, error: `OpenAI rejected key (${res.status}): ${msg.slice(0, 140)}` };
      }
      return { ok: true, provider: 'openai', message: 'OpenAI connected! Live GPT-4o-mini questions + Whisper mic enabled.' };
    }

    if (resolved === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Say OK' }] }] }),
      });
      if (!res.ok) {
        const msg = await res.text();
        return { ok: false, error: `Gemini rejected key (${res.status}).` };
      }
      return { ok: true, provider: 'gemini', message: 'Free Gemini connected! Live Gemini 2.5 questions + Voice mic enabled.' };
    }
  } catch (err) {
    return { ok: false, error: err.message || 'Connection test failed.' };
  }
  return { ok: false, error: 'Unsupported provider.' };
}

module.exports = {
  generateInterviewQuestions,
  generateNextLiveQuestion,
  evaluateAnswer,
  analyzeResume,
  transcribeAudio,
  testAiConnection,
  resolveAiConfig,
};
