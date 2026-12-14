import { apiFetch } from './api.js';
import { createSpeakingAvatar } from './avatar3d.js';
import { speakWithAvatar, stopSpeaking, getEnglishVoices, createVoiceRecognizer } from './speech.js';

export async function mountInterviewRoom({ container, sessionData, user, onUserUpdated, onOpenAiConnect, onComplete, onExit }) {
  const { interview, questions } = sessionData;
  let activeEngine = sessionData.engine || 'smart-offline';
  let currentUser = user;
  let currentIndex = 0;
  let avatarCtrl = null;
  let cancelSpeech = () => {};
  let muted = false;
  let speechRate = 1.0;
  let selectedVoice = currentUser?.voiceName || '';
  let questionStartTime = Date.now();
  let timerInterval = null;
  let webcamStream = null;
  let answeredCurrent = false;
  const sessionStartTime = Date.now();

  const hasCloudVoice = () =>
    Boolean(currentUser?.hasGroqKey || currentUser?.hasGeminiKey || currentUser?.hasOpenAiKey);

  const connectBtnLabel = () => {
    if (currentUser?.hasGroqKey) return '&#9989; Free Groq Live + Whisper';
    if (currentUser?.hasGeminiKey) return '&#9989; Free Gemini Live + Voice';
    if (currentUser?.hasOpenAiKey) return '&#9989; OpenAI Live + Whisper';
    return '&#128273; Connect Free AI API';
  };

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px">
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
        <span class="badge badge-indigo">${escapeHtml(interview.role)} &bull; ${escapeHtml(interview.interviewType)}</span>
        <span class="badge badge-blue">${escapeHtml(interview.experienceLevel)}</span>
        <span id="ir-engine-badge" class="badge badge-green">Engine: ${escapeHtml(activeEngine)}</span>
        <button type="button" id="ir-openai-btn" class="btn-soft" style="padding:5px 12px;font-size:12px">
          ${connectBtnLabel()}
        </button>
      </div>
      <button type="button" id="ir-exit-btn" class="btn-secondary">End Session &amp; Back</button>
    </div>

    <div class="interview-room">
      <div class="avatar-stage-card">
        <div class="stage-header">
          <div class="status-pill">
            <span id="ir-status-dot" class="status-dot"></span>
            <span id="ir-status-text">Initializing Santhosh AI...</span>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" id="ir-mode-btn" class="btn-ghost-light">&#129302; 3D Mesh</button>
            <button type="button" id="ir-cam-btn" class="btn-ghost-light">&#128249; Self-Cam</button>
            <button type="button" id="ir-mute-btn" class="btn-ghost-light">&#128266; Sound On</button>
          </div>
        </div>

        <div class="avatar-canvas-wrap">
          <div id="ir-avatar-mount" style="width:100%;height:100%"></div>
          <div id="ir-webcam-pip" class="webcam-pip hidden">
            <video id="ir-webcam-video" autoplay muted playsinline></video>
          </div>
        </div>

        <div id="ir-subtitle" class="subtitle-bar">
          Preparing your interviewer...
        </div>

        <div class="voice-controls">
          <label>Voice:
            <select id="ir-voice-select" style="max-width:190px"></select>
          </label>
          <label>Speed:
            <input id="ir-rate-range" type="range" min="0.8" max="1.3" step="0.05" value="1.0" style="width:85px" />
            <span id="ir-rate-label">1.0x</span>
          </label>
          <button type="button" id="ir-replay-btn" class="btn-ghost-light">&#128257; Repeat Question</button>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3 id="ir-q-progress">Question 1 of ${questions.length}</h3>
            <div id="ir-q-meta" class="card-sub">Category &bull; Difficulty</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px">
            <span id="ir-timer" class="badge badge-amber">00:00</span>
            <button type="button" id="ir-bookmark-btn" class="btn-secondary" style="padding:6px 10px" title="Bookmark question">&#128278;</button>
          </div>
        </div>

        <div id="ir-question-box" style="font-size:17px;font-weight:600;line-height:1.5;margin-bottom:14px;color:#0f172a"></div>

        <div class="field">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:8px;flex-wrap:wrap">
            <label for="ir-answer-input">Your Response (Voice or Text)</label>
            <button type="button" id="ir-mic-btn" class="mic-btn">&#127908; Speak Answer</button>
          </div>
          <div id="ir-mic-meter-wrap" class="progress-track hidden" style="margin-bottom:6px;height:8px">
            <div id="ir-mic-meter-fill" class="progress-fill" style="width:0%;transition:width 0.08s"></div>
          </div>
          <textarea id="ir-answer-input" rows="5" placeholder="Click 'Speak Answer' to answer aloud with your microphone, or type your response here..."></textarea>
          <div id="ir-mic-hint" class="card-sub" style="margin-top:4px">Tip: Structure technical answers clearly or use STAR for behavioral questions.</div>
        </div>

        <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap">
          <button type="button" id="ir-submit-btn" class="btn-primary">Submit &amp; Evaluate Answer</button>
          <button type="button" id="ir-next-btn" class="btn-soft hidden">Next Question &rarr;</button>
          <button type="button" id="ir-live-next-btn" class="btn-secondary hidden">&#10024; Generate Live Follow-Up</button>
        </div>

        <div id="ir-eval-container" class="eval-box hidden"></div>
      </div>
    </div>
  `;

  const avatarMount = container.querySelector('#ir-avatar-mount');
  const statusDot = container.querySelector('#ir-status-dot');
  const statusText = container.querySelector('#ir-status-text');
  const subtitleEl = container.querySelector('#ir-subtitle');
  const voiceSelect = container.querySelector('#ir-voice-select');
  const rateRange = container.querySelector('#ir-rate-range');
  const rateLabel = container.querySelector('#ir-rate-label');
  const muteBtn = container.querySelector('#ir-mute-btn');
  const modeBtn = container.querySelector('#ir-mode-btn');
  const camBtn = container.querySelector('#ir-cam-btn');
  const webcamPip = container.querySelector('#ir-webcam-pip');
  const webcamVideo = container.querySelector('#ir-webcam-video');
  const replayBtn = container.querySelector('#ir-replay-btn');
  const exitBtn = container.querySelector('#ir-exit-btn');
  const engineBadge = container.querySelector('#ir-engine-badge');
  const openAiBtn = container.querySelector('#ir-openai-btn');
  const qProgress = container.querySelector('#ir-q-progress');
  const qMeta = container.querySelector('#ir-q-meta');
  const qBox = container.querySelector('#ir-question-box');
  const timerEl = container.querySelector('#ir-timer');
  const answerInput = container.querySelector('#ir-answer-input');
  const micBtn = container.querySelector('#ir-mic-btn');
  const micHint = container.querySelector('#ir-mic-hint');
  const micMeterWrap = container.querySelector('#ir-mic-meter-wrap');
  const micMeterFill = container.querySelector('#ir-mic-meter-fill');
  const submitBtn = container.querySelector('#ir-submit-btn');
  const nextBtn = container.querySelector('#ir-next-btn');
  const liveNextBtn = container.querySelector('#ir-live-next-btn');
  const evalContainer = container.querySelector('#ir-eval-container');
  const bookmarkBtn = container.querySelector('#ir-bookmark-btn');

  function setAvatarStatus(mode, label) {
    statusText.textContent = label;
    statusDot.className = 'status-dot' + (mode === 'speaking' ? ' speaking' : mode === 'listening' ? ' listening' : '');
    if (avatarCtrl) avatarCtrl.setState(mode);
  }

  function populateVoices() {
    const voices = getEnglishVoices();
    if (!voices.length) {
      voiceSelect.innerHTML = '<option value="">Default Browser Voice</option>';
      return;
    }
    voiceSelect.innerHTML = voices
      .map((v) => `<option value="${escapeHtml(v.name)}" ${v.name === selectedVoice ? 'selected' : ''}>${escapeHtml(v.name)}</option>`)
      .join('');
    if (!selectedVoice && voices[0]) selectedVoice = voices[0].name;
  }

  populateVoices();
  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = populateVoices;
  }

  avatarCtrl = await createSpeakingAvatar(avatarMount, 'portrait');
  setAvatarStatus('idle', 'Santhosh AI Ready');

  modeBtn.addEventListener('click', async () => {
    const nextMode = await avatarCtrl.toggleMode();
    modeBtn.innerHTML = nextMode === 'portrait' ? '&#129302; 3D Mesh' : '&#127912; AI Portrait';
  });

  function avatarSay(text, nextIdleState = 'listening') {
    cancelSpeech();
    subtitleEl.textContent = text;
    cancelSpeech = speakWithAvatar(text, {
      voiceName: selectedVoice,
      rate: speechRate,
      muted,
      onStart: () => setAvatarStatus('speaking', 'Santhosh Speaking...'),
      onViseme: (v) => avatarCtrl?.setViseme(v),
      onEnd: () => {
        setAvatarStatus(nextIdleState, nextIdleState === 'listening' ? 'Santhosh Listening...' : 'Ready');
      },
    });
  }

  function startQuestionTimer() {
    if (timerInterval) clearInterval(timerInterval);
    questionStartTime = Date.now();
    timerInterval = setInterval(() => {
      const sec = Math.floor((Date.now() - questionStartTime) / 1000);
      const m = String(Math.floor(sec / 60)).padStart(2, '0');
      const s = String(sec % 60).padStart(2, '0');
      timerEl.textContent = `${m}:${s}`;
    }, 1000);
  }

  function renderCurrentQuestion() {
    const q = questions[currentIndex];
    answeredCurrent = false;
    qProgress.textContent = `Question ${currentIndex + 1} of ${questions.length}`;
    qMeta.textContent = `${q.category || interview.role} • ${q.difficulty || 'Intermediate'}${q.isLiveAdaptive ? ' • Live Adaptive' : ''}`;
    qBox.textContent = q.question;
    answerInput.value = '';
    evalContainer.classList.add('hidden');
    evalContainer.innerHTML = '';
    submitBtn.disabled = false;
    submitBtn.textContent = 'Submit & Evaluate Answer';
    submitBtn.classList.remove('hidden');
    nextBtn.classList.add('hidden');
    liveNextBtn.classList.add('hidden');
    nextBtn.textContent = currentIndex === questions.length - 1 ? 'Finish & View Performance Report →' : 'Next Question →';
    startQuestionTimer();

    const greetingPrefix =
      currentIndex === 0
        ? `Hello ${currentUser?.name || ''}! I am Santhosh, your AI interviewer for this ${interview.role} session. Here is your first question: `
        : `Question ${currentIndex + 1}. `;
    avatarSay(`${greetingPrefix}${q.question}`, 'listening');
  }

  const recognizer = createVoiceRecognizer({
    preferWhisper: hasCloudVoice(),
    onTranscript: (text) => {
      answerInput.value = text;
    },
    onAudioLevel: (lvl) => {
      micMeterFill.style.width = `${Math.round(lvl * 100)}%`;
    },
    onStatus: (msg) => {
      micHint.textContent = msg;
    },
    onStateChange: (recording) => {
      if (recording) {
        micBtn.classList.add('recording');
        micBtn.innerHTML = '&#9632; Stop Speaking';
        micMeterWrap.classList.remove('hidden');
        setAvatarStatus('listening', 'Listening to Your Voice...');
      } else {
        micBtn.classList.remove('recording');
        micBtn.innerHTML = '&#127908; Speak Answer';
        micMeterWrap.classList.add('hidden');
        micMeterFill.style.width = '0%';
        if (!answeredCurrent) setAvatarStatus('idle', 'Ready to Submit');
      }
    },
    onError: (msg) => {
      micHint.innerHTML = `<span style="color:#b91c1c;font-weight:600">${escapeHtml(msg)}</span>`;
    },
  });

  openAiBtn.addEventListener('click', () => {
    if (!onOpenAiConnect) return;
    onOpenAiConnect((updatedUser) => {
      currentUser = updatedUser;
      if (onUserUpdated) onUserUpdated(updatedUser);
      activeEngine =
        updatedUser.aiProvider && updatedUser.aiProvider !== 'auto'
          ? updatedUser.aiProvider
          : updatedUser.hasGroqKey
          ? 'groq'
          : updatedUser.hasGeminiKey
          ? 'gemini'
          : updatedUser.hasOpenAiKey
          ? 'openai'
          : 'smart-offline';
      engineBadge.textContent = `Engine: ${activeEngine}`;
      openAiBtn.innerHTML = connectBtnLabel();
      recognizer.setPreferWhisper(hasCloudVoice());
      micHint.textContent = hasCloudVoice()
        ? `Connected (${activeEngine})! Microphone voice transcription and live adaptive questions are now active.`
        : micHint.textContent;
    });
  });

  micBtn.addEventListener('click', () => {
    cancelSpeech();
    if (recognizer.isRecording && recognizer.isRecording()) {
      recognizer.stop();
    } else {
      recognizer.start(answerInput.value);
    }
  });

  voiceSelect.addEventListener('change', () => {
    selectedVoice = voiceSelect.value;
  });

  rateRange.addEventListener('input', () => {
    speechRate = Number(rateRange.value);
    rateLabel.textContent = `${speechRate.toFixed(2).replace(/\.00$/, '.0')}x`;
  });

  muteBtn.addEventListener('click', () => {
    muted = !muted;
    if (muted) stopSpeaking();
    muteBtn.innerHTML = muted ? '&#128263; Muted' : '&#128266; Sound On';
  });

  replayBtn.addEventListener('click', () => {
    const q = questions[currentIndex];
    avatarSay(q.question, 'listening');
  });

  camBtn.addEventListener('click', async () => {
    if (webcamStream) {
      webcamStream.getTracks().forEach((t) => t.stop());
      webcamStream = null;
      webcamPip.classList.add('hidden');
      camBtn.innerHTML = '&#128249; Self-Cam';
      return;
    }
    try {
      webcamStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      webcamVideo.srcObject = webcamStream;
      webcamPip.classList.remove('hidden');
      camBtn.innerHTML = '&#128249; Cam On';
    } catch {
      micHint.textContent = 'Camera access was denied or unavailable.';
    }
  });

  bookmarkBtn.addEventListener('click', async () => {
    const q = questions[currentIndex];
    try {
      const res = await apiFetch('/api/bookmarks/toggle', {
        method: 'POST',
        body: JSON.stringify({
          questionId: q.id || `custom-${interview.id}-${currentIndex}`,
          questionText: q.question,
          domain: interview.role,
        }),
      });
      bookmarkBtn.textContent = res.bookmarked ? '★ Saved' : '🔖';
    } catch {
      // ignore
    }
  });

  submitBtn.addEventListener('click', async () => {
    if (recognizer.isRecording && recognizer.isRecording()) recognizer.stop();
    cancelSpeech();

    const userAnswer = answerInput.value.trim();
    if (!userAnswer) {
      micHint.textContent = 'Please speak or type your answer before submitting.';
      return;
    }

    const durationSeconds = Math.max(5, Math.floor((Date.now() - questionStartTime) / 1000));
    submitBtn.disabled = true;
    submitBtn.textContent = 'Evaluating Answer...';
    setAvatarStatus('thinking', 'Santhosh Analyzing Your Answer...');

    try {
      const q = questions[currentIndex];
      const { evaluation } = await apiFetch(`/api/interviews/${interview.id}/answer`, {
        method: 'POST',
        body: JSON.stringify({
          questionIndex: currentIndex,
          questionText: q.question,
          category: q.category || interview.role,
          keywords: q.keywords || [],
          idealAnswer: q.idealAnswer || '',
          userAnswer,
          durationSeconds,
        }),
      });

      if (evaluation.engine) {
        activeEngine = evaluation.engine;
        engineBadge.textContent = `Engine: ${activeEngine}`;
      }

      answeredCurrent = true;
      if (timerInterval) clearInterval(timerInterval);
      submitBtn.classList.add('hidden');
      nextBtn.classList.remove('hidden');
      liveNextBtn.classList.remove('hidden');

      evalContainer.classList.remove('hidden');
      evalContainer.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <strong>Instant AI Evaluation</strong>
          <span class="badge ${evaluation.score >= 80 ? 'badge-green' : evaluation.score >= 65 ? 'badge-blue' : 'badge-amber'}">
            Score: ${evaluation.score}/100
          </span>
        </div>
        <div class="eval-bars">
          <div class="mini-meter">
            <div>Technical: <strong>${evaluation.technicalScore}%</strong></div>
            <div class="progress-track"><div class="progress-fill" style="width:${evaluation.technicalScore}%"></div></div>
          </div>
          <div class="mini-meter">
            <div>Clarity: <strong>${evaluation.clarityScore}%</strong></div>
            <div class="progress-track"><div class="progress-fill" style="width:${evaluation.clarityScore}%"></div></div>
          </div>
          <div class="mini-meter">
            <div>Confidence: <strong>${evaluation.confidenceScore}%</strong></div>
            <div class="progress-track"><div class="progress-fill" style="width:${evaluation.confidenceScore}%"></div></div>
          </div>
        </div>
        <p style="margin:8px 0;font-size:13.5px;line-height:1.5">${escapeHtml(evaluation.aiFeedback)}</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:12.5px;margin-top:8px">
          <div>
            <strong class="text-emerald">Strengths</strong>
            <ul style="margin:4px 0 0 16px;padding:0">${evaluation.strengths.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>
          </div>
          <div>
            <strong style="color:#d97706">Areas to Improve</strong>
            <ul style="margin:4px 0 0 16px;padding:0">${evaluation.improvements.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>
          </div>
        </div>
        ${evaluation.idealAnswer ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid #e2e8f0;font-size:12.5px"><strong>Model Answer Reference:</strong> ${escapeHtml(evaluation.idealAnswer)}</div>` : ''}
      `;

      avatarSay(evaluation.spokenFeedback, evaluation.score >= 80 ? 'happy' : 'idle');
    } catch (err) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit & Evaluate Answer';
      setAvatarStatus('idle', 'Ready');
      micHint.textContent = err.message;
    }
  });

  liveNextBtn.addEventListener('click', async () => {
    cancelSpeech();
    liveNextBtn.disabled = true;
    liveNextBtn.textContent = 'Generating Live Question...';
    setAvatarStatus('thinking', 'Santhosh Thinking of Next Live Question...');
    try {
      const res = await apiFetch(`/api/interviews/${interview.id}/next-question`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res.engine) {
        activeEngine = res.engine;
        engineBadge.textContent = `Engine: ${activeEngine}`;
      }
      const nextQ = { ...res.question, isLiveAdaptive: true };
      questions.splice(currentIndex + 1, 0, nextQ);
      currentIndex++;
      liveNextBtn.disabled = false;
      liveNextBtn.textContent = '✨ Generate Live Follow-Up';
      renderCurrentQuestion();
    } catch (err) {
      liveNextBtn.disabled = false;
      liveNextBtn.textContent = '✨ Generate Live Follow-Up';
      micHint.textContent = err.message;
    }
  });

  nextBtn.addEventListener('click', async () => {
    cancelSpeech();
    if (currentIndex < questions.length - 1) {
      // If OpenAI/Gemini is connected, automatically adapt the next question live from the previous answer!
      if (hasCloudVoice() || activeEngine === 'groq' || activeEngine === 'gemini' || activeEngine === 'openai') {
        nextBtn.disabled = true;
        nextBtn.textContent = 'Adapting Next Live Question...';
        try {
          const res = await apiFetch(`/api/interviews/${interview.id}/next-question`, {
            method: 'POST',
            body: JSON.stringify({}),
          });
          if (res?.question) {
            questions[currentIndex + 1] = { ...res.question, isLiveAdaptive: true };
          }
        } catch {
          // keep pre-generated next question if live generation fails
        }
        nextBtn.disabled = false;
      }
      currentIndex++;
      renderCurrentQuestion();
      return;
    }

    nextBtn.disabled = true;
    nextBtn.textContent = 'Generating Final Report...';
    const totalSeconds = Math.floor((Date.now() - sessionStartTime) / 1000);
    try {
      const { interview: completed } = await apiFetch(`/api/interviews/${interview.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ durationSeconds: totalSeconds }),
      });
      cleanup();
      onComplete(completed);
    } catch (err) {
      nextBtn.disabled = false;
      micHint.textContent = err.message;
    }
  });

  function cleanup() {
    cancelSpeech();
    stopSpeaking();
    if (timerInterval) clearInterval(timerInterval);
    if (recognizer.isRecording && recognizer.isRecording()) recognizer.stop();
    if (webcamStream) webcamStream.getTracks().forEach((t) => t.stop());
    if (avatarCtrl) avatarCtrl.destroy();
  }

  exitBtn.addEventListener('click', () => {
    cleanup();
    onExit();
  });

  renderCurrentQuestion();
  return cleanup;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
