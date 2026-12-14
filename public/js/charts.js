export function renderSparkline(values, color = '#6366f1') {
  const pts = values && values.length > 1 ? values : [62, 68, 71, 75, 79, 82];
  const w = 84;
  const h = 34;
  const min = Math.min(...pts) - 5;
  const max = Math.max(...pts) + 5;
  const span = Math.max(max - min, 1);

  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = h - ((v - min) / span) * (h - 6) - 3;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return `
    <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <polyline fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${coords.join(' ')}" />
    </svg>
  `;
}

export function renderDonutChart(dist, avgScore) {
  const strong = dist?.strongPct ?? 60;
  const avg = dist?.averagePct ?? 30;
  const needs = dist?.needsImprovementPct ?? 10;

  const r = 46;
  const c = 2 * Math.PI * r;
  const strongLen = (strong / 100) * c;
  const avgLen = (avg / 100) * c;
  const needsLen = (needs / 100) * c;

  return `
    <svg width="124" height="124" viewBox="0 0 124 124">
      <circle cx="62" cy="62" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="14" />
      <circle cx="62" cy="62" r="${r}" fill="none" stroke="#10b981" stroke-width="14"
        stroke-dasharray="${strongLen} ${c}" transform="rotate(-90 62 62)" />
      <circle cx="62" cy="62" r="${r}" fill="none" stroke="#3b82f6" stroke-width="14"
        stroke-dasharray="${avgLen} ${c}" stroke-dashoffset="${-strongLen}" transform="rotate(-90 62 62)" />
      <circle cx="62" cy="62" r="${r}" fill="none" stroke="#f59e0b" stroke-width="14"
        stroke-dasharray="${needsLen} ${c}" stroke-dashoffset="${-(strongLen + avgLen)}" transform="rotate(-90 62 62)" />
      <text x="62" y="59" text-anchor="middle" font-size="22" font-weight="800" fill="#0f172a">${avgScore}%</text>
      <text x="62" y="76" text-anchor="middle" font-size="11" font-weight="600" fill="#64748b">${avgScore >= 75 ? 'Good' : 'Growing'}</text>
    </svg>
  `;
}

export function renderTrendChart(points = []) {
  const data = points.length >= 2 ? points : [{ label: '#1', score: 68 }, { label: '#2', score: 75 }, { label: '#3', score: 78 }];
  const w = 460;
  const h = 190;
  const padL = 36;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const coords = data.map((d, idx) => {
    const x = padL + (idx / Math.max(data.length - 1, 1)) * plotW;
    const y = padT + (1 - Math.max(0, Math.min(100, d.score)) / 100) * plotH;
    return { x, y, ...d };
  });

  const linePts = coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPts = `${padL},${padT + plotH} ${linePts} ${coords[coords.length - 1].x.toFixed(1)},${padT + plotH}`;

  const gridLines = [0, 25, 50, 75, 100].map((val) => {
    const y = padT + (1 - val / 100) * plotH;
    return `
      <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="#e2e8f0" stroke-dasharray="3 3" />
      <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#64748b">${val}%</text>
    `;
  }).join('');

  const dots = coords.map((p) => `
    <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="#4f46e5" stroke="#fff" stroke-width="2">
      <title>${p.role || 'Session'}: ${p.score}%</title>
    </circle>
    <text x="${p.x}" y="${h - 8}" text-anchor="middle" font-size="10.5" fill="#64748b">${p.label}</text>
  `).join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block">
      <defs>
        <linearGradient id="trendArea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#6366f1" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#6366f1" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      ${gridLines}
      <polygon points="${areaPts}" fill="url(#trendArea)" />
      <polyline fill="none" stroke="#4f46e5" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="${linePts}" />
      ${dots}
    </svg>
  `;
}
