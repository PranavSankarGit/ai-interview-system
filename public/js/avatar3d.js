const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

/**
 * Create and mount Santhosh AI's speaking avatar inside a container element.
 * Supports two live switchable modes:
 *  - 'portrait': Animated 3D-parallax stylized portrait of Santhosh with lip-sync, blinks & holographic web rings
 *  - '3d-mesh':  Full Three.js 3D sculpted Santhosh (wavy hair, rectangular glasses, mustache/beard, light-blue shirt)
 */
export async function createSpeakingAvatar(container, initialMode = 'portrait') {
  let currentMode = initialMode;
  let activeInstance = null;
  let currentState = 'idle';
  let currentViseme = { open: 0, wide: 0.25, energy: 0 };

  async function mountMode(mode) {
    if (activeInstance) {
      activeInstance.destroy();
      activeInstance = null;
    }
    currentMode = mode;
    if (mode === '3d-mesh') {
      activeInstance = await createThreeMeshSanthosh(container);
    } else {
      activeInstance = await createPortraitSanthosh(container);
    }
    activeInstance.setState(currentState);
    activeInstance.setViseme(currentViseme);
  }

  await mountMode(initialMode);

  return {
    get mode() {
      return currentMode;
    },
    async toggleMode() {
      const next = currentMode === 'portrait' ? '3d-mesh' : 'portrait';
      await mountMode(next);
      return currentMode;
    },
    setState(s) {
      currentState = s || 'idle';
      activeInstance?.setState(currentState);
    },
    setViseme(v) {
      if (v) currentViseme = v;
      activeInstance?.setViseme(currentViseme);
    },
    destroy() {
      activeInstance?.destroy();
      activeInstance = null;
    },
  };
}

/**
 * Mode 1 (Default): Animated Stylized AI Portrait of Santhosh with real-time lip-sync,
 * eye blinking, pointer parallax tilt, and eranamjoshi-inspired pink/cyan geometric web rings.
 */
async function createPortraitSanthosh(container) {
  container.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  container.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  const img = new Image();
  let imgReady = false;
  img.onload = () => {
    imgReady = true;
  };
  img.src = '/assets/santhosh-avatar.jpg';
  if (img.complete && img.naturalWidth > 0) {
    imgReady = true;
  }

  let state = 'idle';
  let targetViseme = { open: 0, wide: 0.25, energy: 0 };
  let curOpen = 0;
  let curWide = 0.25;
  let curEnergy = 0;
  let pointerX = 0;
  let pointerY = 0;
  let nextBlink = 2.2;
  let blinkProg = 0;
  let destroyed = false;
  let rafId = null;

  const onPointerMove = (e) => {
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
  };
  window.addEventListener('pointermove', onPointerMove);

  function syncCanvasSize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(300, container.clientWidth || 540);
    const h = Math.max(260, container.clientHeight || 380);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }
  syncCanvasSize();
  window.addEventListener('resize', syncCanvasSize);

  let lastTime = performance.now();

  function draw(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(draw);
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    const t = now * 0.001;

    const { w, h } = syncCanvasSize();

    const tOpen = state === 'speaking' ? targetViseme.open : state === 'happy' ? 0.14 : 0;
    const tWide = state === 'happy' ? 0.85 : state === 'speaking' ? targetViseme.wide : 0.25;
    const tEnergy = state === 'speaking' ? targetViseme.energy : state === 'listening' ? 0.42 : 0.12;

    curOpen += (tOpen - curOpen) * Math.min(1, dt * 18);
    curWide += (tWide - curWide) * Math.min(1, dt * 14);
    curEnergy += (tEnergy - curEnergy) * Math.min(1, dt * 10);

    if (t >= nextBlink) {
      blinkProg += dt * 8.5;
      if (blinkProg >= Math.PI) {
        blinkProg = 0;
        nextBlink = t + 2.5 + Math.random() * 2.8;
      }
    }
    const blinkAmt = blinkProg > 0 ? Math.sin(blinkProg) : 0;

    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.48;
    drawGeometricWeb(ctx, cx, cy, Math.max(w, h) * 0.72, t, curEnergy, state);

    if (imgReady) {
      const size = Math.min(w, h) * 0.94;
      const breathY = Math.sin(t * 1.8) * 3;
      const tilt =
        state === 'thinking'
          ? -0.045
          : state === 'speaking'
          ? Math.sin(t * 2.5) * 0.028
          : pointerX * 0.025;
      const shiftX = pointerX * 6 + (state === 'speaking' ? Math.cos(t * 1.9) * 2.5 : 0);
      const shiftY = pointerY * 4 + breathY + (state === 'listening' ? Math.sin(t * 2.6) * 3 : 0);

      ctx.save();
      ctx.translate(cx + shiftX, cy + shiftY);
      ctx.rotate(tilt);

      const radius = size * 0.46;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.clip();

      const drawSize = size * 0.98;
      const dx = -drawSize / 2;
      const dy = -drawSize / 2 + 8;

      ctx.drawImage(img, dx, dy, drawSize, drawSize);

      if (curOpen > 0.03) {
        const mouthX = 0;
        const mouthY = dy + drawSize * 0.460;
        const mouthW = drawSize * (0.048 + curWide * 0.014);
        const dropPx = curOpen * (drawSize * 0.022);

        // Shift lower lip + chin slice downward first so oral cavity reveals naturally between lips
        const srcX = img.width * 0.41;
        const srcY = img.height * 0.462;
        const srcW = img.width * 0.18;
        const srcH = img.height * 0.068;
        const dstX = dx + drawSize * 0.41;
        const dstY = dy + drawSize * 0.462 + dropPx * 0.72;
        const dstW = drawSize * 0.18;
        const dstH = drawSize * 0.068;

        ctx.save();
        ctx.beginPath();
        ctx.ellipse(mouthX, dstY + dstH * 0.46, dstW * 0.46, dstH * 0.52, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, srcX, srcY, srcW, srcH, dstX, dstY, dstW, dstH);
        ctx.restore();

        // Dark shadowed mouth cavity strictly along the lip seam (y = 0.460)
        ctx.save();
        ctx.fillStyle = '#241114';
        ctx.beginPath();
        ctx.ellipse(mouthX, mouthY + dropPx * 0.36, mouthW, Math.max(1.8, dropPx * 0.56), 0, 0, Math.PI * 2);
        ctx.fill();

        if (curOpen > 0.25) {
          ctx.fillStyle = 'rgba(248, 244, 240, 0.82)';
          ctx.beginPath();
          ctx.ellipse(mouthX, mouthY + dropPx * 0.14, mouthW * 0.7, Math.max(1.2, dropPx * 0.2), 0, 0, Math.PI);
          ctx.fill();
        }
        ctx.restore();
      }

      if (blinkAmt > 0.05) {
        [0.422, 0.578].forEach((nx) => {
          const ex = dx + drawSize * nx;
          const ey = dy + drawSize * 0.364;
          const ew = drawSize * 0.044;
          const eh = drawSize * 0.028 * blinkAmt;
          ctx.fillStyle = '#9c6642';
          ctx.beginPath();
          ctx.ellipse(ex, ey - drawSize * 0.014 * (1 - blinkAmt), ew, eh, 0, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      ctx.restore();

      const ringColor =
        state === 'speaking' ? '#ff4bb9' : state === 'listening' ? '#ffff5f' : '#00ade6';
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 3.5 + curEnergy * 3;
      ctx.beginPath();
      ctx.arc(0, 0, radius + 2, 0, Math.PI * 2);
      ctx.stroke();

      if (state === 'speaking' || state === 'listening') {
        const bars = 28;
        for (let i = 0; i < bars; i++) {
          const ang = (i / bars) * Math.PI * 2 + t * 0.8;
          const amp = (0.3 + 0.7 * Math.abs(Math.sin(t * 9 + i * 0.7))) * curEnergy * 16;
          const r1 = radius + 8;
          const r2 = r1 + 3 + amp;
          ctx.strokeStyle = i % 2 === 0 ? '#00ade6' : '#ff4bb9';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
          ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    ctx.save();
    const label = 'SANTHOSH • AI INTERVIEWER';
    ctx.font = '700 12px "Segoe UI", sans-serif';
    const tw = ctx.measureText(label).width + 26;
    const py = h - 28;
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#ff4bb9';
    ctx.lineWidth = 2;
    roundRect(ctx, cx - tw / 2, py - 12, tw, 24, 999);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffff5f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, py);
    ctx.restore();
  }

  rafId = requestAnimationFrame(draw);

  return {
    setState(s) {
      state = s || 'idle';
    },
    setViseme(v) {
      if (v) targetViseme = v;
    },
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', syncCanvasSize);
    },
  };
}

function drawGeometricWeb(ctx, cx, cy, maxR, t, energy, state) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.04);

  ctx.strokeStyle = 'rgba(255, 75, 185, 0.35)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * maxR, Math.sin(a) * maxR);
    ctx.stroke();
  }

  const rings = 7;
  for (let r = 1; r <= rings; r++) {
    const rad = (r / rings) * maxR * (0.95 + energy * 0.05);
    ctx.strokeStyle = state === 'speaking' ? 'rgba(0, 173, 230, 0.42)' : 'rgba(0, 173, 230, 0.26)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Mode 2: Full Three.js 3D Sculpted Santhosh Character
 * (warm medium-brown skin, tousled dark wavy hair, thin dark rectangular glasses,
 * neatly trimmed mustache & light beard, light-blue collared button-down shirt).
 */
async function createThreeMeshSanthosh(container) {
  let THREE = null;
  try {
    THREE = await import(THREE_CDN);
  } catch {
    return createPortraitSanthosh(container);
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return createPortraitSanthosh(container);
  }

  container.innerHTML = '';
  const width = container.clientWidth || 540;
  const height = container.clientHeight || 380;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
  camera.position.set(0, 0.24, 4.35);

  scene.add(new THREE.AmbientLight(0xfff1e6, 0.95));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
  keyLight.position.set(2.4, 3.2, 4.2);
  scene.add(keyLight);

  const rimPink = new THREE.DirectionalLight(0xff4bb9, 1.25);
  rimPink.position.set(-3.0, 2.0, -2.0);
  scene.add(rimPink);

  const rimCyan = new THREE.PointLight(0x00ade6, 1.35, 10);
  rimCyan.position.set(2.5, -0.5, 2.2);
  scene.add(rimCyan);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc28153, roughness: 0.48, metalness: 0.04 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1716, roughness: 0.72, metalness: 0.08 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0x9ec5e8, roughness: 0.62, metalness: 0.05 });
  const collarMat = new THREE.MeshStandardMaterial({ color: 0xb5d6f2, roughness: 0.55 });
  const glassesMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.65 });
  const lensMat = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.16, roughness: 0.1 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.2 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0x8f4f42, roughness: 0.45 });
  const mouthInteriorMat = new THREE.MeshBasicMaterial({ color: 0x2a1215 });

  const root = new THREE.Group();
  scene.add(root);

  const haloPink = new THREE.Mesh(
    new THREE.TorusGeometry(1.52, 0.024, 16, 8),
    new THREE.MeshBasicMaterial({ color: 0xff4bb9, transparent: true, opacity: 0.55 })
  );
  haloPink.position.set(0, 0.3, -0.85);
  scene.add(haloPink);

  const haloCyan = new THREE.Mesh(
    new THREE.TorusGeometry(1.7, 0.016, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0x00ade6, transparent: true, opacity: 0.45 })
  );
  haloCyan.position.set(0, 0.3, -1.05);
  scene.add(haloCyan);

  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, -1.12, 0);
  root.add(torsoGroup);

  // Smooth rounded shoulders + chest (instead of flat cylinder rim)
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.86, 36, 24), shirtMat);
  shoulders.scale.set(1.22, 0.72, 0.56);
  shoulders.position.set(0, 0.34, 0);
  torsoGroup.add(shoulders);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.84, 1.15, 32), shirtMat);
  torso.scale.set(1.25, 1, 0.58);
  torso.position.set(0, -0.05, 0);
  torsoGroup.add(torso);

  [-1, 1].forEach((side) => {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.08), collarMat);
    flap.position.set(side * 0.17, 0.68, 0.24);
    flap.rotation.z = side * 0.45;
    flap.rotation.y = side * -0.35;
    torsoGroup.add(flap);
  });
  [0.44, 0.18, -0.08].forEach((by) => {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 16), eyeWhiteMat);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0, by, 0.43);
    torsoGroup.add(btn);
  });

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.42, 24), skinMat);
  neck.position.set(0, -0.32, 0);
  root.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.34, 0);
  root.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.65, 40, 32), skinMat);
  cranium.scale.set(0.92, 1.07, 0.94);
  headGroup.add(cranium);

  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 14), skinMat);
    ear.scale.set(0.55, 1.15, 0.7);
    ear.position.set(side * 0.6, -0.02, -0.02);
    headGroup.add(ear);
  });

  const hairCoords = [
    [0, 0.56, 0.04, 0.58, 0.34, 0.56],
    [-0.22, 0.60, 0.22, 0.32, 0.22, 0.28],
    [0.2, 0.62, 0.22, 0.34, 0.24, 0.28],
    [-0.45, 0.40, 0.08, 0.24, 0.32, 0.34],
    [0.45, 0.40, 0.08, 0.24, 0.32, 0.34],
    [0, 0.45, -0.36, 0.55, 0.46, 0.34],
    [-0.04, 0.68, 0.14, 0.34, 0.2, 0.3],
  ];
  hairCoords.forEach(([x, y, z, sx, sy, sz], i) => {
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), hairMat);
    tuft.position.set(x, y, z);
    tuft.scale.set(sx, sy, sz);
    tuft.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
    headGroup.add(tuft);
  });

  const eyelids = [];
  [-1, 1].forEach((side) => {
    const eg = new THREE.Group();
    eg.position.set(side * 0.21, 0.11, 0.54);
    headGroup.add(eg);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.092, 22, 16), eyeWhiteMat);
    sclera.scale.set(1.05, 0.88, 0.65);
    eg.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.052, 18, 14), irisMat);
    iris.position.set(0, 0, 0.044);
    iris.scale.set(1, 1, 0.45);
    eg.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.025, 14, 10), pupilMat);
    pupil.position.set(0, 0, 0.062);
    pupil.scale.set(1, 1, 0.4);
    eg.add(pupil);

    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(0.098, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
      skinMat
    );
    lid.position.set(0, 0.01, 0);
    lid.rotation.x = -Math.PI * 0.42;
    eg.add(lid);
    eyelids.push(lid);
  });

  const glassesGroup = new THREE.Group();
  glassesGroup.position.set(0, 0.11, 0.63);
  headGroup.add(glassesGroup);

  [-1, 1].forEach((side) => {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.013, 10, 4), glassesMat);
    rim.rotation.z = Math.PI / 4;
    rim.scale.set(1.18, 0.88, 1);
    rim.position.set(side * 0.21, 0, 0);
    glassesGroup.add(rim);

    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 0.17), lensMat);
    lens.position.set(side * 0.21, 0, -0.005);
    glassesGroup.add(lens);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.016, 0.62), glassesMat);
    arm.position.set(side * 0.36, 0.02, -0.31);
    glassesGroup.add(arm);
  });

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.014, 0.015), glassesMat);
  bridge.position.set(0, 0.03, 0);
  glassesGroup.add(bridge);
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.012, 0.015), glassesMat);
  topBar.position.set(0, 0.11, 0);
  glassesGroup.add(topBar);

  const brows = [];
  [-1, 1].forEach((side) => {
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.15, 6, 12), hairMat);
    brow.rotation.z = Math.PI / 2 - side * 0.06;
    brow.position.set(side * 0.21, 0.27, 0.56);
    headGroup.add(brow);
    brows.push({ mesh: brow, side });
  });

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.19, 16), skinMat);
  nose.rotation.x = Math.PI * 0.36;
  nose.position.set(0, -0.03, 0.63);
  headGroup.add(nose);

  [-1, 1].forEach((side) => {
    const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.11, 6, 10), hairMat);
    stache.rotation.z = Math.PI / 2 - side * 0.18;
    stache.position.set(side * 0.075, -0.175, 0.59);
    headGroup.add(stache);
  });

  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(0, -0.25, 0.57);
  headGroup.add(mouthGroup);

  const upperLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.15, 8, 12), lipMat);
  upperLip.rotation.z = Math.PI / 2;
  upperLip.position.set(0, 0.016, 0.02);
  mouthGroup.add(upperLip);

  const lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.14, 8, 12), lipMat);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.position.set(0, -0.02, 0.018);
  mouthGroup.add(lowerLip);

  const mouthInterior = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 12), mouthInteriorMat);
  mouthInterior.scale.set(1.45, 0.14, 0.45);
  mouthInterior.position.set(0, -0.002, -0.01);
  mouthGroup.add(mouthInterior);

  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), skinMat);
  chin.scale.set(1.15, 0.72, 0.85);
  chin.position.set(0, -0.44, 0.39);
  headGroup.add(chin);

  const beard = new THREE.Mesh(
    new THREE.SphereGeometry(0.23, 20, 14, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.55),
    hairMat
  );
  beard.scale.set(1.15, 0.75, 0.88);
  beard.position.set(0, -0.445, 0.388);
  headGroup.add(beard);

  let state = 'idle';
  let targetViseme = { open: 0, wide: 0.25, energy: 0 };
  let curOpen = 0;
  let curWide = 0.25;
  let curEnergy = 0;
  let pointerX = 0;
  let pointerY = 0;
  let nextBlink = 2.0;
  let blinkProg = 0;
  let destroyed = false;
  let rafId = null;

  const onPointerMove = (e) => {
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
  };
  window.addEventListener('pointermove', onPointerMove);

  const onResize = () => {
    if (destroyed) return;
    const w = container.clientWidth || 540;
    const h = container.clientHeight || 380;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  const clock = new THREE.Clock();

  function animate() {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    const tOpen = state === 'speaking' ? targetViseme.open : state === 'happy' ? 0.14 : 0;
    const tWide = state === 'happy' ? 0.85 : state === 'speaking' ? targetViseme.wide : 0.25;
    const tEnergy = state === 'speaking' ? targetViseme.energy : state === 'listening' ? 0.35 : 0.1;

    curOpen += (tOpen - curOpen) * Math.min(1, dt * 18);
    curWide += (tWide - curWide) * Math.min(1, dt * 14);
    curEnergy += (tEnergy - curEnergy) * Math.min(1, dt * 10);

    const mouthScaleX = 0.85 + curWide * 0.45;
    upperLip.position.y = 0.016 + curOpen * 0.02;
    lowerLip.position.y = -0.02 - curOpen * 0.088;
    lowerLip.scale.y = mouthScaleX;
    upperLip.scale.y = mouthScaleX;
    chin.position.y = -0.44 - curOpen * 0.05;
    beard.position.y = -0.445 - curOpen * 0.05;

    mouthInterior.scale.set(1.22 * mouthScaleX, Math.max(0.12, curOpen * 1.15), 0.45);
    mouthInterior.visible = curOpen > 0.05;

    if (t >= nextBlink) {
      blinkProg += dt * 7.5;
      if (blinkProg >= Math.PI) {
        blinkProg = 0;
        nextBlink = t + 2.4 + Math.random() * 2.8;
      }
    }
    const blinkAmt = blinkProg > 0 ? Math.sin(blinkProg) : 0;
    eyelids.forEach((lid) => {
      lid.rotation.x = -Math.PI * 0.42 + blinkAmt * (Math.PI * 0.46);
    });

    let ry = Math.max(-0.15, Math.min(0.15, pointerX * 0.12));
    let rx = Math.max(-0.1, Math.min(0.1, -pointerY * 0.1));
    let rz = 0;
    if (state === 'speaking') {
      ry += Math.sin(t * 2.1) * 0.07;
      rx += Math.sin(t * 3.4) * 0.04;
      rz += Math.cos(t * 1.6) * 0.03;
    } else if (state === 'listening') {
      rx += 0.05 + Math.sin(t * 2.6) * 0.04;
    } else if (state === 'thinking') {
      ry += 0.14;
      rz += -0.09;
    }

    headGroup.rotation.y += (ry - headGroup.rotation.y) * Math.min(1, dt * 6);
    headGroup.rotation.x += (rx - headGroup.rotation.x) * Math.min(1, dt * 6);
    headGroup.rotation.z += (rz - headGroup.rotation.z) * Math.min(1, dt * 6);

    const browLift = state === 'speaking' ? 0.015 + curOpen * 0.025 : state === 'happy' ? 0.032 : 0;
    brows.forEach(({ mesh }) => {
      mesh.position.y = 0.27 + browLift;
    });

    root.position.y = Math.sin(t * 1.5) * 0.018;
    const hScale = 1 + curEnergy * 0.09;
    haloPink.scale.set(hScale, hScale, 1);
    haloPink.rotation.z = t * 0.24;
    haloCyan.rotation.z = -t * 0.18;

    renderer.render(scene, camera);
  }

  animate();

  return {
    setState(s) {
      state = s || 'idle';
    },
    setViseme(v) {
      if (v) targetViseme = v;
    },
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    },
  };
}
