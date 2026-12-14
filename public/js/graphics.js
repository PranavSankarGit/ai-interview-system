/**
 * Interactive graphics & animations inspired by eranamjoshi.com:
 * 1. Cursor-chasing articulated spider on the hero geometric web
 * 2. Scroll-linked dangling spider along the right-edge pink silk thread
 * 3. Word-by-word staggered entrance animation
 */
export function initInteractiveGraphics() {
  initHeroSpider();
  initScrollSpider();
  animateWords();
}

export function animateWords() {
  document.querySelectorAll('[data-word-reveal]').forEach((el) => {
    if (el.dataset.revealed === '1') return;
    el.dataset.revealed = '1';
    const text = el.textContent.trim();
    if (!text) return;
    const words = text.split(/\s+/);
    el.innerHTML = words
      .map(
        (w, idx) =>
          `<span class="word-pop" style="animation-delay:${(idx * 45).toFixed(0)}ms">${escapeHtml(w)}</span>`
      )
      .join(' ');
  });
}

function initHeroSpider() {
  const hero = document.getElementById('auth-hero-stage');
  const spider = document.getElementById('hero-spider');
  const fly = document.getElementById('hero-fly');
  if (!hero || !spider) return;

  let curX = 0;
  let curY = 0;
  let targetX = 0;
  let targetY = 0;
  let curAngle = -15;
  let rafId = null;

  hero.addEventListener('pointermove', (e) => {
    const rect = hero.getBoundingClientRect();
    const relX = e.clientX - (rect.left + rect.width * 0.52);
    const relY = e.clientY - (rect.top + rect.height * 0.44);
    targetX = Math.max(-rect.width * 0.28, Math.min(rect.width * 0.28, relX * 0.62));
    targetY = Math.max(-rect.height * 0.22, Math.min(rect.height * 0.22, relY * 0.62));
    if (fly) {
      fly.style.transform = `translate(${(relX * 0.22).toFixed(1)}px, ${(relY * 0.22).toFixed(1)}px)`;
    }
  });

  hero.addEventListener('pointerleave', () => {
    targetX = 0;
    targetY = 0;
    if (fly) fly.style.transform = 'translate(0px, 0px)';
  });

  function tick() {
    const dx = targetX - curX;
    const dy = targetY - curY;
    curX += dx * 0.085;
    curY += dy * 0.085;
    if (Math.hypot(dx, dy) > 0.4) {
      const targetAngle = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      let diff = ((targetAngle - curAngle + 540) % 360) - 180;
      curAngle += diff * 0.14;
    }
    spider.style.transform = `translate(${curX.toFixed(1)}px, ${curY.toFixed(1)}px) rotate(${curAngle.toFixed(1)}deg)`;
    rafId = requestAnimationFrame(tick);
  }
  rafId = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(rafId);
}

function initScrollSpider() {
  const spider = document.getElementById('scroll-spider');
  const thread = document.getElementById('scroll-thread-fill');
  if (!spider || !thread) return;

  const update = () => {
    const scrollMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pct = Math.max(0, Math.min(1, window.scrollY / scrollMax));
    const topPx = 76 + pct * (window.innerHeight - 135);
    spider.style.top = `${topPx.toFixed(1)}px`;
    spider.style.transform = `rotate(${Math.sin(pct * Math.PI * 6) * 8}deg)`;
    thread.style.height = `${topPx.toFixed(1)}px`;
  };

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  update();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
