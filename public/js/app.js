import { apiFetch } from './api.js';
import { renderSparkline, renderDonutChart, renderTrendChart } from './charts.js';
import { mountInterviewRoom } from './interviewRoom.js';
import { getEnglishVoices, stopSpeaking } from './speech.js';
import { initInteractiveGraphics } from './graphics.js';

const ROLES = [
  { name: 'Software Engineer', emoji: '💻', popular: true },
  { name: 'Data Scientist', emoji: '📊', popular: true },
  { name: 'Product Manager', emoji: '💼', popular: false },
  { name: 'Frontend Developer', emoji: '🎨', popular: true },
  { name: 'HR Interview', emoji: '🤝', popular: false },
  { name: 'Custom Interview', emoji: '✨', popular: false },
];

const state = {
  user: null,
  authMode: 'login', // login | register
  authRole: 'Candidate',
  currentPage: 'dashboard',
  selectedRole: 'Software Engineer',
  activeRoomCleanup: null,
  searchQuery: '',
};

// DOM refs
const authView = document.getElementById('auth-view');
const appShell = document.getElementById('app-shell');
const pageContent = document.getElementById('page-content');
const modal = document.getElementById('app-modal');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');

function openModal(title, html) {
  modalTitle.textContent = title;
  modalBody.innerHTML = html;
  modal.classList.remove('hidden');
}

function closeModal() {
  modal.classList.add('hidden');
  modalBody.innerHTML = '';
}
document.getElementById('modal-close').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeModal();
});

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ================= AUTH LOGIC =================
const authForm = document.getElementById('auth-form');
const authHeading = document.getElementById('auth-heading');
const authSubtitle = document.getElementById('auth-subtitle');
const registerNameGroup = document.getElementById('register-name-group');
const authNameInput = document.getElementById('auth-name');
const authIdentifier = document.getElementById('auth-identifier');
const identifierLabel = document.getElementById('identifier-label');
const authPassword = document.getElementById('auth-password');
const authError = document.getElementById('auth-error');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const authSwitchBtn = document.getElementById('auth-switch-btn');
const authSwitchText = document.getElementById('auth-switch-text');
const loginOptions = document.getElementById('login-options');

document.querySelectorAll('.role-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.role-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.authRole = btn.dataset.role;
  });
});

document.getElementById('toggle-password').addEventListener('click', () => {
  authPassword.type = authPassword.type === 'password' ? 'text' : 'password';
});

document.getElementById('forgot-btn').addEventListener('click', () => {
  openModal(
    'Password Reset',
    `<p>For local demo convenience, you can use the seeded demo account:</p>
     <div class="list-row"><span>Username: <strong>akash</strong></span><span>Password: <strong>Demo@123</strong></span></div>
     <p class="card-sub" style="margin-top:12px">Or click <strong>Quick Demo Login</strong> or create a fresh account anytime.</p>`
  );
});

authSwitchBtn.addEventListener('click', () => {
  state.authMode = state.authMode === 'login' ? 'register' : 'login';
  authError.classList.add('hidden');
  if (state.authMode === 'register') {
    authHeading.textContent = 'Create Account';
    authSubtitle.textContent = 'Start practicing with your 3D AI interviewer';
    registerNameGroup.classList.remove('hidden');
    loginOptions.classList.add('hidden');
    identifierLabel.textContent = 'Email Address';
    authIdentifier.placeholder = 'you@example.com';
    authSubmitBtn.textContent = 'Create Account';
    authSwitchText.textContent = 'Already have an account?';
    authSwitchBtn.textContent = 'Login';
  } else {
    authHeading.textContent = 'Welcome Back!';
    authSubtitle.textContent = 'Login to continue your interview practice';
    registerNameGroup.classList.add('hidden');
    loginOptions.classList.remove('hidden');
    identifierLabel.textContent = 'Email or Username';
    authIdentifier.placeholder = 'Enter your email or username';
    authSubmitBtn.textContent = 'Login';
    authSwitchText.textContent = "Don't have an account?";
    authSwitchBtn.textContent = 'Create Account';
  }
});

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.classList.add('hidden');
  authSubmitBtn.disabled = true;

  try {
    let data;
    if (state.authMode === 'register') {
      data = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: authNameInput.value.trim(),
          email: authIdentifier.value.trim(),
          password: authPassword.value,
          role: state.authRole,
        }),
      });
    } else {
      data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: authIdentifier.value.trim(),
          password: authPassword.value,
          remember: document.getElementById('remember-me').checked,
        }),
      });
    }
    enterApp(data.user);
  } catch (err) {
    authError.textContent = err.message;
    authError.classList.remove('hidden');
  } finally {
    authSubmitBtn.disabled = false;
  }
});

async function demoQuickLogin() {
  try {
    const data = await apiFetch('/api/auth/oauth-demo', {
      method: 'POST',
      body: JSON.stringify({ role: state.authRole }),
    });
    enterApp(data.user);
  } catch (err) {
    authError.textContent = err.message;
    authError.classList.remove('hidden');
  }
}

document.getElementById('demo-login-btn').addEventListener('click', demoQuickLogin);
document.querySelectorAll('.oauth-btn').forEach((btn) => {
  btn.addEventListener('click', demoQuickLogin);
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  cleanupRoom();
  await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  state.user = null;
  appShell.classList.add('hidden');
  authView.classList.remove('hidden');
});

// ================= APP SHELL & NAVIGATION =================
function enterApp(user) {
  state.user = user;
  state.selectedRole = user.targetRole || 'Software Engineer';
  authView.classList.add('hidden');
  appShell.classList.remove('hidden');
  syncUserHeader();
  navigate('dashboard');
}

function syncUserHeader() {
  if (!state.user) return;
  document.getElementById('topbar-greeting').textContent = `hello, ${(state.user.name || 'Akash').toLowerCase()}!`;
  document.getElementById('sb-user-name').textContent = state.user.name;
  document.getElementById('sb-user-plan').textContent = `${state.user.role} • ${state.user.plan}`;
  document.getElementById('sb-avatar').textContent = (state.user.name || 'A')[0].toUpperCase();
}

function cleanupRoom() {
  if (state.activeRoomCleanup) {
    state.activeRoomCleanup();
    state.activeRoomCleanup = null;
  }
  stopSpeaking();
}

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => navigate(btn.dataset.page));
});

document.querySelectorAll('.footer-nav-link').forEach((btn) => {
  btn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    navigate(btn.dataset.nav);
  });
});

document.getElementById('pro-info-btn').addEventListener('click', () => {
  openModal(
    'Pro & Custom AI Capabilities',
    `<p>All core features are unlocked in this local software! You can also plug in your own <strong>Gemini</strong> or <strong>OpenAI</strong> API key in <strong>Settings</strong> for dynamic LLM question generation and resume analysis.</p>
     <button type="button" class="btn-primary" id="modal-go-settings">Open AI Settings</button>`
  );
  document.getElementById('modal-go-settings').addEventListener('click', () => {
    closeModal();
    navigate('settings');
  });
});

document.getElementById('quick-launch-btn').addEventListener('click', () => {
  launchMockInterview({
    role: state.user?.targetRole || 'Software Engineer',
    experienceLevel: state.user?.experienceLevel || '2-5 Years',
    interviewType: 'Technical',
  });
});

document.getElementById('global-search').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    state.searchQuery = e.target.value.trim();
    navigate('practice-questions');
  }
});

async function navigate(page) {
  cleanupRoom();
  window.scrollTo({ top: 0, behavior: 'instant' });
  state.currentPage = page;
  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.page === page);
  });

  pageContent.innerHTML = `<div class="card">Loading...</div>`;

  if (page === 'dashboard') return renderDashboard();
  if (page === 'mock-interviews') return renderMockInterviewsPage();
  if (page === 'resume-review') return renderResumeReviewPage();
  if (page === 'practice-questions') return renderPracticeQuestionsPage();
  if (page === 'knowledge-base') return renderKnowledgeBasePage();
  if (page === 'performance') return renderPerformancePage();
  if (page === 'feedback') return renderFeedbackPage();
  if (page === 'bookmarks') return renderBookmarksPage();
  if (page === 'profile') return renderProfilePage();
  if (page === 'settings') return renderSettingsPage();
}

async function launchMockInterview(opts) {
  cleanupRoom();
  window.scrollTo({ top: 0, behavior: 'instant' });
  pageContent.innerHTML = `<div class="card"><h3>Starting 3D AI Avatar Interview Room...</h3><p class="card-sub">Generating tailored questions for ${escapeHtml(opts.role)}...</p></div>`;
  try {
    const sessionData = await apiFetch('/api/interviews/start', {
      method: 'POST',
      body: JSON.stringify(opts),
    });

    state.activeRoomCleanup = await mountInterviewRoom({
      container: pageContent,
      sessionData,
      user: state.user,
      onUserUpdated: (u) => {
        state.user = u;
        syncUserHeader();
      },
      onOpenAiConnect: (doneCb) => openOpenAiConnectModal(doneCb),
      onComplete: (completedInterview) => {
        showInterviewReportModal(completedInterview.id, () => navigate('dashboard'));
      },
      onExit: () => navigate('dashboard'),
    });
  } catch (err) {
    pageContent.innerHTML = `<div class="card"><div class="form-error">${escapeHtml(err.message)}</div><button class="btn-secondary" style="margin-top:12px" id="back-dash">Back to Dashboard</button></div>`;
    document.getElementById('back-dash').addEventListener('click', () => navigate('dashboard'));
  }
}

function openOpenAiConnectModal(doneCb) {
  openModal(
    'Connect Free AI API (Live Questions & Voice Mic)',
    `<p style="margin-top:0;font-size:13.5px">Instead of paid OpenAI credits, you can use a <strong>100% FREE API key</strong> for both <strong>Live Adaptive Questions</strong> and <strong>Microphone Transcription</strong>:</p>
     <div class="list-stack" style="margin-bottom:14px">
       <div class="list-row" style="background:#ecfdf5">
         <div>
           <strong>Option 1 (Recommended Free): Groq API (<code>gsk_...</code>)</strong>
           <div class="card-sub">Free tier at <b>console.groq.com</b> (no card needed) &bull; Llama 3.3 + Free Whisper Mic!</div>
         </div>
       </div>
       <div class="list-row" style="background:#eff6ff">
         <div>
           <strong>Option 2 (Free): Google Gemini API (<code>AIza...</code>)</strong>
           <div class="card-sub">Free tier at <b>aistudio.google.com</b> &bull; Gemini 2.5 Flash Live Questions + Voice Mic!</div>
         </div>
       </div>
     </div>
     <form id="quick-openai-form" class="auth-form">
       <div class="field">
         <label>Provider</label>
         <select id="quick-ai-provider">
           <option value="groq">Groq (Free — Llama 3.3 + Whisper Mic)</option>
           <option value="gemini">Google Gemini (Free — Gemini 2.5 + Voice Mic)</option>
           <option value="openai">OpenAI (Paid credits — GPT-4o-mini + Whisper)</option>
         </select>
       </div>
       <div class="field">
         <label>Paste API Key (auto-detects gsk_ / AIza / sk-)</label>
         <input id="quick-openai-key" type="password" placeholder="gsk_... or AIza... or sk-..." required />
       </div>
       <div id="quick-openai-status" class="card-sub"></div>
       <div style="display:flex;gap:10px;justify-content:flex-end">
         <button type="button" id="quick-openai-cancel" class="btn-secondary">Cancel</button>
         <button type="submit" id="quick-openai-save" class="btn-primary">Test &amp; Save Free Key</button>
       </div>
     </form>`
  );

  const keyInput = document.getElementById('quick-openai-key');
  const provSelect = document.getElementById('quick-ai-provider');
  keyInput.addEventListener('input', () => {
    const val = keyInput.value.trim();
    if (val.startsWith('gsk_')) provSelect.value = 'groq';
    else if (val.startsWith('AIza')) provSelect.value = 'gemini';
    else if (val.startsWith('sk-')) provSelect.value = 'openai';
  });

  document.getElementById('quick-openai-cancel').addEventListener('click', closeModal);
  document.getElementById('quick-openai-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = keyInput.value.trim();
    const provider = provSelect.value;
    const statusEl = document.getElementById('quick-openai-status');
    const saveBtn = document.getElementById('quick-openai-save');
    saveBtn.disabled = true;
    statusEl.textContent = `Testing ${provider} key...`;
    try {
      const test = await apiFetch('/api/ai/test', {
        method: 'POST',
        body: JSON.stringify({ provider, apiKey: key }),
      });
      const resolvedProv = test.provider || provider;
      const updateBody = { aiProvider: resolvedProv };
      if (resolvedProv === 'groq') updateBody.groqApiKey = key;
      else if (resolvedProv === 'gemini') updateBody.geminiApiKey = key;
      else updateBody.openaiApiKey = key;

      const saved = await apiFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify(updateBody),
      });
      state.user = saved.user;
      syncUserHeader();
      statusEl.innerHTML = `<span class="text-emerald">${escapeHtml(test.message)}</span>`;
      if (doneCb) doneCb(saved.user);
      setTimeout(closeModal, 750);
    } catch (err) {
      statusEl.innerHTML = `<span style="color:#b91c1c">${escapeHtml(err.message)}</span>`;
    } finally {
      saveBtn.disabled = false;
    }
  });
}

async function showInterviewReportModal(interviewId, onCloseNavigate) {
  try {
    const { interview, answers } = await apiFetch(`/api/interviews/${interviewId}`);
    openModal(
      `${interview.role} — Performance Report (${interview.score}%)`,
      `
      <div class="eval-bars" style="margin-top:0">
        <div class="mini-meter"><div>Technical: <strong>${interview.technicalScore}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${interview.technicalScore}%"></div></div></div>
        <div class="mini-meter"><div>Clarity: <strong>${interview.clarityScore}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${interview.clarityScore}%"></div></div></div>
        <div class="mini-meter"><div>Confidence: <strong>${interview.confidenceScore}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${interview.confidenceScore}%"></div></div></div>
      </div>
      <p style="font-size:14px;line-height:1.5">${escapeHtml(interview.summary)}</p>
      <div class="two-col-sub" style="margin-top:10px;margin-bottom:16px">
        <div>
          <strong class="text-emerald">Strengths</strong>
          <ul style="font-size:13px;padding-left:18px">${interview.strengths.map((s) => `<li>${escapeHtml(s)}</li>`).join('') || '<li>Completed session</li>'}</ul>
        </div>
        <div>
          <strong style="color:#d97706">Areas to Improve</strong>
          <ul style="font-size:13px;padding-left:18px">${interview.improvements.map((s) => `<li>${escapeHtml(s)}</li>`).join('') || '<li>Keep practicing</li>'}</ul>
        </div>
      </div>
      ${
        answers.length
          ? `<h4>Question-by-Question Breakdown</h4>
             <div class="list-stack">
               ${answers
                 .map(
                   (a, idx) => `
                   <div class="list-row" style="flex-direction:column;align-items:stretch">
                     <div style="display:flex;justify-content:space-between;gap:8px">
                       <strong>Q${idx + 1}: ${escapeHtml(a.questionText)}</strong>
                       <span class="badge ${a.score >= 80 ? 'badge-green' : a.score >= 65 ? 'badge-blue' : 'badge-amber'}">${a.score}%</span>
                     </div>
                     <div style="font-size:12.5px;color:#334155"><em>Your answer:</em> ${escapeHtml(a.userAnswer)}</div>
                     <div style="font-size:12.5px;color:#4f46e5">${escapeHtml(a.aiFeedback)}</div>
                   </div>`
                 )
                 .join('')}
             </div>`
          : ''
      }
      <div style="margin-top:16px;display:flex;justify-content:flex-end;gap:10px">
        <button type="button" class="btn-primary" id="report-done-btn">Done</button>
      </div>
      `
    );
    document.getElementById('report-done-btn').addEventListener('click', () => {
      closeModal();
      if (onCloseNavigate) onCloseNavigate();
    });
  } catch (err) {
    openModal('Error', `<p>${escapeHtml(err.message)}</p>`);
  }
}

// ================= PAGES =================
async function renderDashboard() {
  const data = await apiFetch('/api/dashboard');
  const trendScores = data.trend.map((t) => t.score);

  pageContent.innerHTML = `
    <div class="kpi-grid">
      <div class="card kpi-card">
        <div class="kpi-left">
          <div class="kpi-icon" style="background:#eef2ff;color:#4f46e5">&#128197;</div>
          <div>
            <div class="kpi-label">Mock Interviews</div>
            <div class="kpi-value">${data.kpis.mockInterviews}</div>
            <div class="kpi-hint">Total Interviews</div>
          </div>
        </div>
        ${renderSparkline(trendScores, '#6366f1')}
      </div>

      <div class="card kpi-card">
        <div class="kpi-left">
          <div class="kpi-icon" style="background:#e0f2fe;color:#0284c7">&#128202;</div>
          <div>
            <div class="kpi-label">Average Score</div>
            <div class="kpi-value">${data.kpis.averageScore}%</div>
            <div class="kpi-hint text-emerald">Live DB average</div>
          </div>
        </div>
        ${renderSparkline(trendScores, '#0ea5e9')}
      </div>

      <div class="card kpi-card">
        <div class="kpi-left">
          <div class="kpi-icon" style="background:#dcfce7;color:#16a34a">&#9989;</div>
          <div>
            <div class="kpi-label">Strengths</div>
            <div class="kpi-value">${data.kpis.strengthsCount}</div>
            <div class="kpi-hint">Skills Identified</div>
          </div>
        </div>
        ${renderSparkline([3, 4, 5, 6, data.kpis.strengthsCount], '#10b981')}
      </div>

      <div class="card kpi-card">
        <div class="kpi-left">
          <div class="kpi-icon" style="background:#ffedd5;color:#ea580c">&#127919;</div>
          <div>
            <div class="kpi-label">Areas to Improve</div>
            <div class="kpi-value">${data.kpis.areasToImproveCount}</div>
            <div class="kpi-hint">Keep Practicing!</div>
          </div>
        </div>
        ${renderSparkline([7, 6, 5, 5, data.kpis.areasToImproveCount], '#f59e0b')}
      </div>
    </div>

    <div class="dash-grid">
      <div>
        <div class="card">
          <div class="card-head">
            <div>
              <h3>Start a Mock Interview</h3>
              <div class="card-sub">Choose a role and experience level to speak with Santhosh AI</div>
            </div>
            <button type="button" class="link-btn" id="dash-view-all-roles">All Interviews &rarr;</button>
          </div>

          <div class="role-grid" id="dash-role-grid">
            ${ROLES.map(
              (r) => `
              <button type="button" class="role-tile ${state.selectedRole === r.name ? 'active' : ''}" data-role="${escapeHtml(r.name)}">
                <span class="role-emoji">${r.emoji}</span>
                <span>${escapeHtml(r.name)}</span>
              </button>`
            ).join('')}
          </div>

          <div id="custom-topic-wrap" class="field ${state.selectedRole === 'Custom Interview' ? '' : 'hidden'}" style="margin-bottom:12px">
            <label for="dash-custom-topic">Custom Interview Topic / Stack</label>
            <input id="dash-custom-topic" type="text" placeholder="e.g. Node.js Microservices, React Hooks, SQL Tuning" />
          </div>

          <div class="start-controls">
            <div class="field">
              <label for="dash-exp">Experience Level</label>
              <select id="dash-exp">
                <option value="0-1 Years (Entry)">0-1 Years (Entry)</option>
                <option value="2-5 Years" selected>2-5 Years</option>
                <option value="5+ Years (Senior)">5+ Years (Senior)</option>
              </select>
            </div>
            <div class="field">
              <label for="dash-type">Interview Type</label>
              <select id="dash-type">
                <option value="Technical">Technical</option>
                <option value="Behavioral">Behavioral</option>
                <option value="System Design">System Design</option>
                <option value="Mixed">Mixed</option>
              </select>
            </div>
            <button type="button" id="dash-start-btn" class="btn-primary">Speak with Santhosh &rarr;</button>
          </div>
        </div>

        <div class="two-col-sub">
          <div class="card">
            <div class="card-head">
              <h3>Recent Interviews</h3>
              <button type="button" class="link-btn" id="dash-recent-all">View All</button>
            </div>
            <div class="list-stack">
              ${
                data.recentInterviews.length
                  ? data.recentInterviews
                      .slice(0, 4)
                      .map(
                        (item) => `
                      <div class="list-row clickable recent-item" data-id="${item.id}">
                        <div>
                          <div style="font-weight:600;font-size:13.5px">${escapeHtml(item.role)} &ndash; ${escapeHtml(item.interviewType)}</div>
                          <div style="font-size:12px;color:#64748b">${item.durationMinutes} min &bull; ${escapeHtml((item.createdAt || '').slice(0, 10))}</div>
                        </div>
                        <span class="badge ${item.score >= 80 ? 'badge-green' : item.score >= 65 ? 'badge-blue' : 'badge-amber'}">${item.score}%</span>
                      </div>`
                      )
                      .join('')
                  : '<p class="card-sub">No completed interviews yet. Launch your first 3D avatar interview!</p>'
              }
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <h3>Performance Trend</h3>
              <span class="card-sub">Last ${data.trend.length} Interviews</span>
            </div>
            ${renderTrendChart(data.trend)}
          </div>
        </div>
      </div>

      <div class="list-stack" style="gap:18px">
        <div class="card">
          <div class="card-head">
            <h3>Your Performance</h3>
            <span class="badge badge-indigo">Overall</span>
          </div>
          <div class="donut-wrap">
            ${renderDonutChart(data.performanceDistribution, data.kpis.averageScore)}
            <div class="legend-list">
              <div class="legend-item"><span><i class="dot" style="background:#10b981"></i>Strong</span><strong>${data.performanceDistribution.strongPct}%</strong></div>
              <div class="legend-item"><span><i class="dot" style="background:#3b82f6"></i>Average</span><strong>${data.performanceDistribution.averagePct}%</strong></div>
              <div class="legend-item"><span><i class="dot" style="background:#f59e0b"></i>Needs Work</span><strong>${data.performanceDistribution.needsImprovementPct}%</strong></div>
            </div>
          </div>
          <div class="list-row" style="background:#f5f3ff;border-color:#ddd6fe">
            <span>&#11088; <strong>${data.kpis.averageScore >= 75 ? 'Great job!' : 'Keep building momentum!'}</strong><br/><span style="font-size:12px;color:#64748b">Live score across ${data.kpis.mockInterviews} mock interviews.</span></span>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3>Upcoming Interviews</h3>
            <button type="button" class="link-btn" id="dash-schedule-btn">+ Schedule</button>
          </div>
          <div class="list-stack">
            ${
              data.upcomingInterviews.length
                ? data.upcomingInterviews
                    .map(
                      (u) => `
                    <div class="list-row">
                      <div>
                        <div style="font-weight:600;font-size:13.5px">${escapeHtml(u.role)}</div>
                        <div style="font-size:12px;color:#64748b">${escapeHtml(u.scheduledFor || 'Scheduled')}</div>
                      </div>
                      <button type="button" class="btn-soft start-scheduled-btn" data-role="${escapeHtml(u.role)}" data-exp="${escapeHtml(u.experienceLevel)}" data-type="${escapeHtml(u.interviewType)}">Start</button>
                    </div>`
                    )
                    .join('')
                : '<p class="card-sub">No upcoming sessions scheduled.</p>'
            }
          </div>
        </div>

        <div class="tip-banner">
          <strong>&#128161; AI Tips for You</strong>
          <p style="margin:6px 0 8px">${escapeHtml(data.aiTip)}</p>
          <button type="button" class="link-btn" id="dash-explore-q">Explore Questions &rarr;</button>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>Recommended for You</h3>
        <button type="button" class="link-btn" id="dash-kb-all">Knowledge Base &rarr;</button>
      </div>
      <div class="topics-row">
        ${data.recommendedTopics
          .map(
            (t) => `
          <div class="topic-chip" data-topic="${escapeHtml(t.title)}">
            <strong>${escapeHtml(t.title)}</strong>
            <span>${t.questionCount} Questions &bull; ${escapeHtml(t.tag)}</span>
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;

  // Bind dashboard events
  pageContent.querySelectorAll('#dash-role-grid .role-tile').forEach((tile) => {
    tile.addEventListener('click', () => {
      state.selectedRole = tile.dataset.role;
      pageContent.querySelectorAll('#dash-role-grid .role-tile').forEach((t) => t.classList.remove('active'));
      tile.classList.add('active');
      document.getElementById('custom-topic-wrap').classList.toggle('hidden', state.selectedRole !== 'Custom Interview');
    });
  });

  document.getElementById('dash-start-btn').addEventListener('click', () => {
    launchMockInterview({
      role: state.selectedRole,
      experienceLevel: document.getElementById('dash-exp').value,
      interviewType: document.getElementById('dash-type').value,
      customTopic: document.getElementById('dash-custom-topic')?.value || '',
    });
  });

  pageContent.querySelectorAll('.recent-item').forEach((el) => {
    el.addEventListener('click', () => showInterviewReportModal(Number(el.dataset.id)));
  });

  pageContent.querySelectorAll('.start-scheduled-btn').forEach((btn) => {
    btn.addEventListener('click', () =>
      launchMockInterview({
        role: btn.dataset.role,
        experienceLevel: btn.dataset.exp,
        interviewType: btn.dataset.type,
      })
    );
  });

  pageContent.querySelectorAll('.topic-chip').forEach((chip) => {
    chip.addEventListener('click', () => navigate('knowledge-base'));
  });

  document.getElementById('dash-view-all-roles').addEventListener('click', () => navigate('mock-interviews'));
  document.getElementById('dash-recent-all').addEventListener('click', () => navigate('mock-interviews'));
  document.getElementById('dash-explore-q').addEventListener('click', () => navigate('practice-questions'));
  document.getElementById('dash-kb-all').addEventListener('click', () => navigate('knowledge-base'));
  document.getElementById('dash-schedule-btn').addEventListener('click', openScheduleModal);
}

function openScheduleModal() {
  openModal(
    'Schedule Upcoming Mock Interview',
    `<form id="sched-form" class="auth-form">
       <div class="field">
         <label>Target Role</label>
         <select id="sched-role">${ROLES.filter((r) => r.name !== 'Custom Interview').map((r) => `<option>${escapeHtml(r.name)}</option>`).join('')}</select>
       </div>
       <div class="field">
         <label>Interview Type</label>
         <select id="sched-type"><option>Technical</option><option>Behavioral</option><option>System Design</option><option>Mixed</option></select>
       </div>
       <div class="field">
         <label>Date &amp; Time</label>
         <input id="sched-when" type="text" value="Tomorrow, 04:00 PM" required />
       </div>
       <button type="submit" class="btn-primary">Save Schedule</button>
     </form>`
  );
  document.getElementById('sched-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await apiFetch('/api/interviews/schedule', {
      method: 'POST',
      body: JSON.stringify({
        role: document.getElementById('sched-role').value,
        interviewType: document.getElementById('sched-type').value,
        scheduledFor: document.getElementById('sched-when').value,
      }),
    });
    closeModal();
    navigate(state.currentPage);
  });
}

async function renderMockInterviewsPage() {
  const { interviews } = await apiFetch('/api/interviews');
  const completed = interviews.filter((i) => i.status === 'completed');
  const scheduled = interviews.filter((i) => i.status === 'scheduled');

  pageContent.innerHTML = `
    <div class="card" style="margin-bottom:18px">
      <div class="card-head">
        <div><h3>Launch Live 3D AI Avatar Interview</h3><div class="card-sub">Configure a fresh mock interview session</div></div>
        <button type="button" class="btn-secondary" id="mi-schedule-btn">+ Schedule Later</button>
      </div>
      <div class="start-controls" style="grid-template-columns:1fr 1fr 1fr 1fr auto">
        <div class="field"><label>Role</label><select id="mi-role">${ROLES.map((r) => `<option>${escapeHtml(r.name)}</option>`).join('')}</select></div>
        <div class="field"><label>Level</label><select id="mi-exp"><option>0-1 Years (Entry)</option><option selected>2-5 Years</option><option>5+ Years (Senior)</option></select></div>
        <div class="field"><label>Type</label><select id="mi-type"><option>Technical</option><option>Behavioral</option><option>System Design</option><option>Mixed</option></select></div>
        <div class="field"><label>Custom Focus (Optional)</label><input id="mi-topic" placeholder="e.g. React, SQL, Docker" /></div>
        <button type="button" id="mi-launch-btn" class="btn-primary">Start 3D Avatar</button>
      </div>
    </div>

    <div class="two-col-sub">
      <div class="card">
        <div class="card-head"><h3>Interview History (${completed.length})</h3></div>
        <div class="list-stack">
          ${completed.map((i) => `
            <div class="list-row">
              <div>
                <strong>${escapeHtml(i.role)} &bull; ${escapeHtml(i.interviewType)}</strong>
                <div class="card-sub">${i.durationMinutes} min &bull; ${escapeHtml((i.createdAt || '').slice(0, 10))}</div>
              </div>
              <div style="display:flex;gap:8px;align-items:center">
                <span class="badge ${i.score >= 80 ? 'badge-green' : 'badge-blue'}">${i.score}%</span>
                <button type="button" class="btn-soft view-report-btn" data-id="${i.id}">Report</button>
                <button type="button" class="btn-secondary del-interview-btn" data-id="${i.id}" title="Delete">&times;</button>
              </div>
            </div>`).join('') || '<p class="card-sub">No completed sessions yet.</p>'}
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Scheduled Sessions (${scheduled.length})</h3></div>
        <div class="list-stack">
          ${scheduled.map((s) => `
            <div class="list-row">
              <div>
                <strong>${escapeHtml(s.role)} (${escapeHtml(s.interviewType)})</strong>
                <div class="card-sub">${escapeHtml(s.scheduledFor || '')}</div>
              </div>
              <button type="button" class="btn-primary start-sched-btn" data-role="${escapeHtml(s.role)}" data-exp="${escapeHtml(s.experienceLevel)}" data-type="${escapeHtml(s.interviewType)}">Start Now</button>
            </div>`).join('') || '<p class="card-sub">Nothing scheduled yet.</p>'}
        </div>
      </div>
    </div>
  `;

  document.getElementById('mi-schedule-btn').addEventListener('click', openScheduleModal);
  document.getElementById('mi-launch-btn').addEventListener('click', () => {
    launchMockInterview({
      role: document.getElementById('mi-role').value,
      experienceLevel: document.getElementById('mi-exp').value,
      interviewType: document.getElementById('mi-type').value,
      customTopic: document.getElementById('mi-topic').value,
    });
  });
  pageContent.querySelectorAll('.view-report-btn').forEach((b) => b.addEventListener('click', () => showInterviewReportModal(Number(b.dataset.id))));
  pageContent.querySelectorAll('.del-interview-btn').forEach((b) =>
    b.addEventListener('click', async () => {
      await apiFetch(`/api/interviews/${b.dataset.id}`, { method: 'DELETE' });
      renderMockInterviewsPage();
    })
  );
  pageContent.querySelectorAll('.start-sched-btn').forEach((b) =>
    b.addEventListener('click', () =>
      launchMockInterview({ role: b.dataset.role, experienceLevel: b.dataset.exp, interviewType: b.dataset.type })
    )
  );
}

async function renderResumeReviewPage() {
  const { reviews } = await apiFetch('/api/resume');
  pageContent.innerHTML = `
    <div class="dash-grid">
      <div class="card">
        <div class="card-head"><div><h3>AI Resume Review &amp; Question Generator</h3><div class="card-sub">Paste your resume or upload a .txt/.md file to check ATS readiness</div></div></div>
        <div class="field" style="margin-bottom:12px">
          <label>Target Role</label>
          <select id="res-role">${ROLES.filter((r) => r.name !== 'Custom Interview').map((r) => `<option>${escapeHtml(r.name)}</option>`).join('')}</select>
        </div>
        <div class="field" style="margin-bottom:12px">
          <label>Upload Text Resume (Optional)</label>
          <input id="res-file" type="file" accept=".txt,.md,.text" />
        </div>
        <div class="field" style="margin-bottom:14px">
          <label>Resume Content</label>
          <textarea id="res-text" rows="9" placeholder="Paste your skills, projects, experience, and achievements here..."></textarea>
        </div>
        <button type="button" id="res-analyze-btn" class="btn-primary">Analyze Resume</button>
        <div id="res-output" style="margin-top:16px"></div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Past Resume Reviews</h3></div>
        <div class="list-stack">
          ${reviews
            .map(
              (r) => `
              <div class="list-row">
                <div><strong>${escapeHtml(r.targetRole)}</strong><div class="card-sub">${escapeHtml((r.createdAt || '').slice(0, 10))}</div></div>
                <span class="badge ${r.atsScore >= 75 ? 'badge-green' : 'badge-amber'}">ATS ${r.atsScore}%</span>
              </div>`
            )
            .join('') || '<p class="card-sub">No resume reviews saved yet.</p>'}
        </div>
      </div>
    </div>
  `;

  document.getElementById('res-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    document.getElementById('res-text').value = await file.text();
  });

  document.getElementById('res-analyze-btn').addEventListener('click', async () => {
    const out = document.getElementById('res-output');
    const targetRole = document.getElementById('res-role').value;
    const resumeText = document.getElementById('res-text').value.trim();
    out.innerHTML = '<p class="card-sub">Analyzing resume...</p>';
    try {
      const res = await apiFetch('/api/resume/analyze', {
        method: 'POST',
        body: JSON.stringify({ targetRole, resumeText }),
      });
      const a = res.analysis;
      out.innerHTML = `
        <div class="eval-box">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong>ATS Readiness Score</strong>
            <span class="badge ${res.atsScore >= 75 ? 'badge-green' : 'badge-amber'}">${res.atsScore}/100</span>
          </div>
          <p style="font-size:13px;margin:10px 0 4px"><strong>Matched Skills:</strong> ${(a.matchedSkills || []).join(', ') || 'None detected yet'}</p>
          <p style="font-size:13px;margin:4px 0 10px"><strong>Suggested Keywords:</strong> ${(a.missingKeywords || []).join(', ') || 'Great coverage'}</p>
          <div class="two-col-sub" style="margin-top:8px">
            <div><strong class="text-emerald">Strengths</strong><ul style="font-size:12.5px;padding-left:18px">${(a.strengths || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></div>
            <div><strong style="color:#d97706">Improvements</strong><ul style="font-size:12.5px;padding-left:18px">${(a.improvements || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></div>
          </div>
          ${
            a.tailoredQuestions?.length
              ? `<div style="margin-top:12px;border-top:1px solid #e2e8f0;padding-top:10px">
                   <strong>Tailored Interview Questions from Your Resume:</strong>
                   <ul style="font-size:13px;padding-left:18px">${a.tailoredQuestions.map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul>
                   <button type="button" id="res-practice-btn" class="btn-soft">Practice First Question with 3D AI Avatar &rarr;</button>
                 </div>`
              : ''
          }
        </div>
      `;
      document.getElementById('res-practice-btn')?.addEventListener('click', () => {
        launchMockInterview({
          role: targetRole,
          experienceLevel: state.user?.experienceLevel || '2-5 Years',
          interviewType: 'Technical',
          singleQuestion: {
            id: 'resume-q-1',
            question: a.tailoredQuestions[0],
            category: 'Resume Deep Dive',
            difficulty: 'Intermediate',
            keywords: a.matchedSkills || [],
            idealAnswer: 'Provide concrete technical context, your specific contribution, tradeoffs made, and measurable impact.',
          },
        });
      });
    } catch (err) {
      out.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
    }
  });
}

async function renderPracticeQuestionsPage() {
  const { questions } = await apiFetch(`/api/questions?q=${encodeURIComponent(state.searchQuery)}`);
  pageContent.innerHTML = `
    <div class="card" style="margin-bottom:16px">
      <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between">
        <div><h3>Practice Question Bank (${questions.length})</h3><div class="card-sub">Click "Speak with Avatar" on any question for instant 3D practice</div></div>
        <div style="display:flex;gap:10px">
          <select id="pq-domain" style="padding:9px 12px;border-radius:10px;border:1px solid #cbd5e1">
            <option value="all">All Domains</option>
            ${ROLES.filter((r) => r.name !== 'Custom Interview').map((r) => `<option>${escapeHtml(r.name)}</option>`).join('')}
          </select>
          <input id="pq-search" type="search" value="${escapeHtml(state.searchQuery)}" placeholder="Filter keyword..." style="padding:9px 12px;border-radius:10px;border:1px solid #cbd5e1" />
        </div>
      </div>
    </div>
    <div id="pq-list" class="list-stack"></div>
  `;

  async function refreshList() {
    const domain = document.getElementById('pq-domain').value;
    const q = document.getElementById('pq-search').value.trim();
    state.searchQuery = q;
    const data = await apiFetch(`/api/questions?domain=${encodeURIComponent(domain)}&q=${encodeURIComponent(q)}`);
    const listEl = document.getElementById('pq-list');
    listEl.innerHTML = data.questions
      .map(
        (item, idx) => `
        <div class="card">
          <div style="display:flex;justify-content:space-between;gap:10px;align-items:start">
            <div>
              <span class="badge badge-indigo">${escapeHtml(item.domain)}</span>
              <span class="badge badge-blue" style="margin-left:6px">${escapeHtml(item.category)} &bull; ${escapeHtml(item.difficulty)}</span>
              <h4 style="margin:10px 0 8px;font-size:16px">${escapeHtml(item.question)}</h4>
            </div>
            <div style="display:flex;gap:8px;flex-shrink:0">
              <button type="button" class="btn-secondary pq-bm" data-idx="${idx}">${item.bookmarked ? '★ Saved' : '🔖 Save'}</button>
              <button type="button" class="btn-primary pq-run" data-idx="${idx}">&#127908; Speak with Avatar</button>
            </div>
          </div>
          <details style="margin-top:6px;font-size:13.5px;color:#334155">
            <summary style="cursor:pointer;color:#4f46e5;font-weight:600">View Model Answer &amp; Key Concepts</summary>
            <p style="margin:8px 0 4px">${escapeHtml(item.idealAnswer)}</p>
            <div class="card-sub">Keywords: ${escapeHtml((item.keywords || []).join(', '))}</div>
          </details>
        </div>`
      )
      .join('') || '<div class="card">No matching questions found.</div>';

    listEl.querySelectorAll('.pq-bm').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const item = data.questions[Number(btn.dataset.idx)];
        const res = await apiFetch('/api/bookmarks/toggle', {
          method: 'POST',
          body: JSON.stringify({ questionId: item.id, questionText: item.question, domain: item.domain }),
        });
        btn.textContent = res.bookmarked ? '★ Saved' : '🔖 Save';
      });
    });

    listEl.querySelectorAll('.pq-run').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = data.questions[Number(btn.dataset.idx)];
        launchMockInterview({
          role: item.domain,
          experienceLevel: state.user?.experienceLevel || '2-5 Years',
          interviewType: item.type,
          singleQuestion: item,
        });
      });
    });
  }

  document.getElementById('pq-domain').addEventListener('change', refreshList);
  document.getElementById('pq-search').addEventListener('input', refreshList);
  refreshList();
}

async function renderKnowledgeBasePage() {
  const { topics } = await apiFetch('/api/knowledge');
  pageContent.innerHTML = `
    <div class="two-col-sub" style="margin-top:0">
      ${topics
        .map(
          (t) => `
          <div class="card">
            <div class="card-head">
              <div><h3>${escapeHtml(t.title)}</h3><div class="card-sub">${t.questionCount} Curated Questions</div></div>
              <span class="badge badge-indigo">${escapeHtml(t.tag)}</span>
            </div>
            <p style="font-size:14px;color:#334155;line-height:1.5">${escapeHtml(t.summary)}</p>
            <ul style="font-size:13px;color:#475569;padding-left:18px;margin-bottom:14px">
              ${t.tips.map((tip) => `<li>${escapeHtml(tip)}</li>`).join('')}
            </ul>
            <button type="button" class="btn-soft kb-start" data-topic="${escapeHtml(t.title)}">Practice ${escapeHtml(t.title)} with 3D Avatar &rarr;</button>
          </div>`
        )
        .join('')}
    </div>
  `;
  pageContent.querySelectorAll('.kb-start').forEach((b) =>
    b.addEventListener('click', () =>
      launchMockInterview({
        role: 'Custom Interview',
        experienceLevel: state.user?.experienceLevel || '2-5 Years',
        interviewType: 'Technical',
        customTopic: b.dataset.topic,
      })
    )
  );
}

async function renderPerformancePage() {
  const dash = await apiFetch('/api/dashboard');
  const { interviews } = await apiFetch('/api/interviews');
  const completed = interviews.filter((i) => i.status === 'completed');

  const avgTech = completed.length ? Math.round(completed.reduce((s, r) => s + r.technicalScore, 0) / completed.length) : 0;
  const avgClarity = completed.length ? Math.round(completed.reduce((s, r) => s + r.clarityScore, 0) / completed.length) : 0;
  const avgConf = completed.length ? Math.round(completed.reduce((s, r) => s + r.confidenceScore, 0) / completed.length) : 0;

  pageContent.innerHTML = `
    <div class="dash-grid">
      <div class="card">
        <div class="card-head"><h3>Performance Trend Over Time</h3><button type="button" class="btn-secondary" onclick="window.print()">Print Report</button></div>
        ${renderTrendChart(dash.trend)}
      </div>
      <div class="card">
        <div class="card-head"><h3>Skill Dimensions</h3></div>
        <div class="list-stack">
          <div class="mini-meter"><div>Technical Accuracy: <strong>${avgTech}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${avgTech}%"></div></div></div>
          <div class="mini-meter"><div>Communication Clarity: <strong>${avgClarity}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${avgClarity}%"></div></div></div>
          <div class="mini-meter"><div>Delivery Confidence: <strong>${avgConf}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${avgConf}%"></div></div></div>
        </div>
      </div>
    </div>
  `;
}

async function renderFeedbackPage() {
  const dash = await apiFetch('/api/dashboard');
  pageContent.innerHTML = `
    <div class="two-col-sub" style="margin-top:0">
      <div class="card">
        <div class="card-head"><h3>Identified Strengths (${dash.strengthsList.length})</h3></div>
        <div class="list-stack">
          ${dash.strengthsList.map((s) => `<div class="list-row"><span class="text-emerald">&#10003; ${escapeHtml(s)}</span></div>`).join('') || '<p class="card-sub">Complete interviews to collect strength insights.</p>'}
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>Personalized Improvement Plan (${dash.improvementsList.length})</h3></div>
        <div class="list-stack">
          ${dash.improvementsList.map((s) => `<div class="list-row"><span style="color:#b45309">&#9679; ${escapeHtml(s)}</span></div>`).join('') || '<p class="card-sub">No gaps flagged yet.</p>'}
        </div>
      </div>
    </div>
  `;
}

async function renderBookmarksPage() {
  const { bookmarks } = await apiFetch('/api/bookmarks');
  pageContent.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>Saved Bookmarks (${bookmarks.length})</h3></div>
      <div class="list-stack">
        ${bookmarks
          .map(
            (b) => `
          <div class="list-row">
            <div>
              <span class="badge badge-indigo">${escapeHtml(b.domain)}</span>
              <div style="font-weight:600;margin-top:6px">${escapeHtml(b.question_text)}</div>
            </div>
            <div style="display:flex;gap:8px">
              <button type="button" class="btn-primary bm-practice" data-id="${escapeHtml(b.question_id)}" data-q="${escapeHtml(b.question_text)}" data-d="${escapeHtml(b.domain)}">Speak with Avatar</button>
              <button type="button" class="btn-secondary bm-remove" data-id="${escapeHtml(b.question_id)}">Remove</button>
            </div>
          </div>`
          )
          .join('') || '<p class="card-sub">No bookmarked questions yet. Save any question from Practice Questions or the Interview Room.</p>'}
      </div>
    </div>
  `;

  pageContent.querySelectorAll('.bm-remove').forEach((btn) =>
    btn.addEventListener('click', async () => {
      await apiFetch('/api/bookmarks/toggle', { method: 'POST', body: JSON.stringify({ questionId: btn.dataset.id }) });
      renderBookmarksPage();
    })
  );
  pageContent.querySelectorAll('.bm-practice').forEach((btn) =>
    btn.addEventListener('click', () =>
      launchMockInterview({
        role: btn.dataset.d,
        experienceLevel: state.user?.experienceLevel || '2-5 Years',
        interviewType: 'Technical',
        singleQuestion: { id: btn.dataset.id, question: btn.dataset.q, category: btn.dataset.d, difficulty: 'Intermediate', keywords: [] },
      })
    )
  );
}

async function renderProfilePage() {
  const u = state.user;
  pageContent.innerHTML = `
    <div class="card" style="max-width:640px">
      <div class="card-head"><h3>Your Profile</h3></div>
      <form id="profile-form" class="auth-form">
        <div class="field"><label>Full Name</label><input id="pf-name" value="${escapeHtml(u.name)}" required /></div>
        <div class="field"><label>Email</label><input value="${escapeHtml(u.email)}" disabled /></div>
        <div class="field">
          <label>Account Role</label>
          <select id="pf-role">
            <option ${u.role === 'Candidate' ? 'selected' : ''}>Candidate</option>
            <option ${u.role === 'Interviewer' ? 'selected' : ''}>Interviewer</option>
          </select>
        </div>
        <div class="field">
          <label>Default Target Role</label>
          <select id="pf-target">${ROLES.filter((r) => r.name !== 'Custom Interview').map((r) => `<option ${u.targetRole === r.name ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('')}</select>
        </div>
        <div class="field">
          <label>Experience Level</label>
          <select id="pf-exp">
            <option ${u.experienceLevel === '0-1 Years (Entry)' ? 'selected' : ''}>0-1 Years (Entry)</option>
            <option ${u.experienceLevel === '2-5 Years' ? 'selected' : ''}>2-5 Years</option>
            <option ${u.experienceLevel === '5+ Years (Senior)' ? 'selected' : ''}>5+ Years (Senior)</option>
          </select>
        </div>
        <button type="submit" class="btn-primary">Save Profile</button>
        <div id="pf-msg" class="card-sub"></div>
      </form>
    </div>
  `;

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await apiFetch('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({
        name: document.getElementById('pf-name').value.trim(),
        role: document.getElementById('pf-role').value,
        targetRole: document.getElementById('pf-target').value,
        experienceLevel: document.getElementById('pf-exp').value,
      }),
    });
    state.user = res.user;
    syncUserHeader();
    document.getElementById('pf-msg').textContent = 'Profile saved!';
  });
}

async function renderSettingsPage() {
  const u = state.user;
  const voices = getEnglishVoices();
  pageContent.innerHTML = `
    <div class="card" style="max-width:680px">
      <div class="card-head"><div><h3>AI Avatar &amp; LLM Engine Settings</h3><div class="card-sub">Customize your speaking 3D avatar and optional Gemini / OpenAI API keys</div></div></div>
      <form id="settings-form" class="auth-form">
        <div class="field">
          <label>AI Avatar Personality</label>
          <select id="st-personality">
            <option ${u.avatarPersonality === 'Professional Mentor' ? 'selected' : ''}>Professional Mentor</option>
            <option ${u.avatarPersonality === 'Friendly Coach' ? 'selected' : ''}>Friendly Coach</option>
            <option ${u.avatarPersonality === 'Strict Tech Lead' ? 'selected' : ''}>Strict Tech Lead</option>
          </select>
        </div>
        <div class="field">
          <label>Preferred Avatar Voice</label>
          <select id="st-voice">
            <option value="">System Default English Voice</option>
            ${voices.map((v) => `<option value="${escapeHtml(v.name)}" ${u.voiceName === v.name ? 'selected' : ''}>${escapeHtml(v.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>AI Question &amp; Evaluation Provider</label>
          <select id="st-provider">
            <option value="auto" ${u.aiProvider === 'auto' ? 'selected' : ''}>Auto (Use Free Groq / Gemini / OpenAI if set, else Offline)</option>
            <option value="groq" ${u.aiProvider === 'groq' ? 'selected' : ''}>Groq API (Free — Llama 3.3 + Whisper Mic)</option>
            <option value="gemini" ${u.aiProvider === 'gemini' ? 'selected' : ''}>Google Gemini API (Free — Gemini 2.5 + Voice Mic)</option>
            <option value="openai" ${u.aiProvider === 'openai' ? 'selected' : ''}>OpenAI API (Paid credits)</option>
            <option value="offline" ${u.aiProvider === 'offline' ? 'selected' : ''}>Built-in Smart Offline Engine (Zero API Key needed)</option>
          </select>
        </div>
        <div class="field">
          <label>Groq API Key — Free at console.groq.com (${u.hasGroqKey ? 'Configured' : 'Optional'})</label>
          <input id="st-groq" type="password" placeholder="gsk_... (Free Llama 3.3 live questions + Free Whisper mic)" />
        </div>
        <div class="field">
          <label>Gemini API Key — Free at aistudio.google.com (${u.hasGeminiKey ? 'Configured' : 'Optional'})</label>
          <input id="st-gemini" type="password" placeholder="AIza... (Free Gemini 2.5 live questions + Voice mic)" />
        </div>
        <div class="field">
          <label>OpenAI API Key (${u.hasOpenAiKey ? 'Configured' : 'Optional'})</label>
          <input id="st-openai" type="password" placeholder="sk-..." />
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="submit" class="btn-primary">Save Settings</button>
          <button type="button" id="st-test-groq" class="btn-soft">Test Groq (Free)</button>
          <button type="button" id="st-test-gemini" class="btn-soft">Test Gemini (Free)</button>
          <button type="button" id="st-test-openai" class="btn-secondary">Test OpenAI</button>
        </div>
        <div id="st-msg" class="card-sub"></div>
      </form>
    </div>
  `;

  async function testKey(provider, inputId) {
    const msgEl = document.getElementById('st-msg');
    const typedKey = document.getElementById(inputId).value.trim();
    msgEl.textContent = `Testing ${provider} connection...`;
    try {
      const res = await apiFetch('/api/ai/test', {
        method: 'POST',
        body: JSON.stringify({ provider, apiKey: typedKey }),
      });
      msgEl.innerHTML = `<span class="text-emerald">${escapeHtml(res.message)}</span>`;
    } catch (err) {
      msgEl.innerHTML = `<span style="color:#b91c1c">${escapeHtml(err.message)}</span>`;
    }
  }

  document.getElementById('st-test-groq').addEventListener('click', () => testKey('groq', 'st-groq'));
  document.getElementById('st-test-gemini').addEventListener('click', () => testKey('gemini', 'st-gemini'));
  document.getElementById('st-test-openai').addEventListener('click', () => testKey('openai', 'st-openai'));

  document.getElementById('settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      avatarPersonality: document.getElementById('st-personality').value,
      voiceName: document.getElementById('st-voice').value,
      aiProvider: document.getElementById('st-provider').value,
    };
    const grKey = document.getElementById('st-groq').value.trim();
    const gKey = document.getElementById('st-gemini').value.trim();
    const oKey = document.getElementById('st-openai').value.trim();
    if (grKey) payload.groqApiKey = grKey;
    if (gKey) payload.geminiApiKey = gKey;
    if (oKey) payload.openaiApiKey = oKey;

    const res = await apiFetch('/api/profile', { method: 'PUT', body: JSON.stringify(payload) });
    state.user = res.user;
    document.getElementById('st-msg').textContent = 'Settings updated successfully!';
  });
}

// ================= BOOT =================
initInteractiveGraphics();

(async function init() {
  try {
    const { user } = await apiFetch('/api/auth/me');
    enterApp(user);
  } catch {
    authView.classList.remove('hidden');
    appShell.classList.add('hidden');
  }
})();
