function evalBoardState(sim, cleared) {
  const heights = Array(COLS).fill(0);
  let aggHeight = 0, holes = 0, bumpiness = 0, maxH = 0;
  for (let c = 0; c < COLS; c++) {
    let found = false;
    for (let r = 0; r < ROWS; r++) {
      if (sim[r][c] !== 0) {
        if (!found) { heights[c] = ROWS - r; found = true; if (heights[c] > maxH) maxH = heights[c]; }
      } else if (found) {
        holes++;
      }
    }
    aggHeight += heights[c];
  }
  for (let c = 0; c < COLS - 1; c++) bumpiness += Math.abs(heights[c] - heights[c + 1]);
  const lineBonus = [0, 1.4, 3.8, 7.5, 16.0][cleared] || 20.0;
  const dangerPenalty = maxH > 12 ? (maxH - 12) * 2.5 : 0;
  return lineBonus - (aggHeight * 0.55) - (holes * 1.45) - (bumpiness * 0.24) - dangerPenalty;
}

function bestPlacementForPiece(bState, matInput) {
  let bestScore = -1e9, bestMove = null;
  let mat = matInput.map(r => [...r]);
  for (let rot = 0; rot < 4; rot++) {
    for (let x = -2; x < COLS + 2; x++) {
      const testP = { matrix: mat };
      if (collide(bState, testP, { x, y: 0 })) continue;
      let y = 0;
      while (!collide(bState, testP, { x, y: y + 1 })) y++;
      const sim = bState.map(r => [...r]);
      mat.forEach((row, dy) => row.forEach((v, dx) => {
        if (v && y + dy >= 0 && y + dy < ROWS && x + dx >= 0 && x + dx < COLS) sim[y + dy][x + dx] = v;
      }));
      let fullLines = 0;
      for (let r = ROWS - 1; r >= 0; r--) {
        if (sim[r].every(v => v !== 0)) { fullLines++; sim.splice(r, 1); sim.unshift(Array(COLS).fill(0)); r++; }
      }
      const sc = evalBoardState(sim, fullLines);
      if (sc > bestScore) { bestScore = sc; bestMove = { rot, x, score: sc }; }
    }
    mat = mat[0].map((_, i) => mat.map(r => r[i]).reverse());
  }
  return bestMove;
}

function computeBestMove() {
  if (!piece) return null;
  const currentBest = bestPlacementForPiece(board, piece.matrix);
  if (!currentBest) return null;

  // Vérifier si échanger avec la Réserve (Hold) donne un bien meilleur coup
  if (canHold) {
    const candidateMat = holdPiece ? holdPiece.matrix : (nextPiece ? nextPiece.matrix : null);
    if (candidateMat) {
      const holdBest = bestPlacementForPiece(board, candidateMat);
      if (holdBest && holdBest.score > currentBest.score + 1.2) {
        return { useHold: true };
      }
    }
  }
  return currentBest;
}

function toggleAIAutoPlay() {
  aiAutoPlay = !aiAutoPlay;
  clearInterval(aiTimer);
  if (aiAutoPlay) {
    aiTimer = setInterval(() => {
      if (over || paused || !piece) return;
      const best = computeBestMove();
      if (!best) return;
      if (best.useHold) { holdSwap(); return; }
      for (let r = 0; r < best.rot; r++) rotate();
      pos.x = best.x;
      if (collide(board, piece, pos)) pos.x = Math.max(0, Math.min(COLS - piece.matrix[0].length, best.x));
      hardDrop();
    }, 310);
    alert('🤖 IA Pro activée : elle utilise la Réserve 📦 et optimise les lignes !');
  } else {
    alert('🤖 IA Pro arrêtée.');
  }
}

import { AudioFX } from './audio.js';
import { VIPManager } from './vip.js?v=15';
import { SponsorsManager } from './sponsors.js';
import { CloudSync } from './cloud.js';

const COLS = 10, ROWS = 18, SIZE = 24;
const COLORS = [null, '#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#06b6d4', '#ec4899', '#facc15'];
const SHAPES = [
  [],
  [[1,1,1,1]],
  [[2,0,0],[2,2,2]],
  [[0,0,3],[3,3,3]],
  [[4,4],[4,4]],
  [[0,5,5],[5,5,0]],
  [[0,6,0],[6,6,6]],
  [[7,7,0],[0,7,7]]
];

const canvas = document.getElementById('tetrisCanvas');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('nextPieceCanvas');
const nextCtx = nextCanvas.getContext('2d');
const holdCanvas = document.getElementById('holdPieceCanvas');
const holdCtx = holdCanvas.getContext('2d');

let pseudo = VIPManager.isVIP() ? (localStorage.getItem('cm_pseudo') || 'Mécène') : 'Coureur';
let board, piece, nextPiece, holdPiece = null, canHold = true, pos;
let score = 0, lines = 0, level = 1, combo = -1, over = false, paused = false, aiAutoPlay = false, aiTimer = null;
let dropCounter = 0, lockTimer = 0, lastTime = 0, startTime = Date.now(), elapsed = 0;
let particles = [], floatTexts = [];

function createMatrix(w, h) { return Array.from({ length: h }, () => Array(w).fill(0)); }
function randomPiece() {
  const id = Math.floor(Math.random() * 7) + 1;
  const isBonus = VIPManager.isVIP() && Math.random() < 0.16;
  const m = SHAPES[id].map(r => r.map(v => (v && isBonus ? 8 : v)));
  return { matrix: m, color: isBonus ? 8 : id, baseId: id };
}

function collide(b, p, offset) {
  for (let y = 0; y < p.matrix.length; y++) {
    for (let x = 0; x < p.matrix[y].length; x++) {
      if (p.matrix[y][x] !== 0) {
        const ny = y + offset.y, nx = x + offset.x;
        if (ny >= ROWS || nx < 0 || nx >= COLS || (ny >= 0 && b[ny][nx] !== 0)) return true;
      }
    }
  }
  return false;
}

function drawBlock(c, x, y, colorId, sz = SIZE, ghost = false) {
  const px = x * sz, py = y * sz;
  if (ghost) {
    c.strokeStyle = 'rgba(255,255,255,0.28)';
    c.lineWidth = 1.5;
    c.beginPath(); c.roundRect(px + 2, py + 2, sz - 4, sz - 4, 5); c.stroke();
    return;
  }
  const grad = c.createLinearGradient(px, py, px + sz, py + sz);
  grad.addColorStop(0, COLORS[colorId]);
  grad.addColorStop(1, '#0f172a');
  c.fillStyle = grad;
  c.beginPath(); c.roundRect(px + 1, py + 1, sz - 2, sz - 2, 5); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.fillRect(px + 3, py + 2, sz - 6, 4);
  c.strokeStyle = colorId === 8 ? '#fef08a' : 'rgba(255,255,255,0.4)';
  c.lineWidth = 1.2; c.stroke();
  if (colorId === 8) {
    c.fillStyle = '#090d16'; c.font = `bold ${Math.floor(sz * 0.65)}px sans-serif`;
    c.textAlign = 'center'; c.fillText('⚡', px + sz / 2, py + sz * 0.76);
  }
}

function drawMini(c, canv, p) {
  c.clearRect(0, 0, canv.width, canv.height);
  if (!p) return;
  const sz = 12, w = p.matrix[0].length * sz, h = p.matrix.length * sz;
  const ox = (canv.width - w) / (2 * sz), oy = (canv.height - h) / (2 * sz);
  p.matrix.forEach((row, y) => row.forEach((v, x) => { if (v) drawBlock(c, x + ox, y + oy, v, sz); }));
}

function addExplosion(rowIdx) {
  for (let x = 0; x < COLS; x++) {
    const col = COLORS[board[rowIdx][x]] || '#38bdf8';
    for (let k = 0; k < 4; k++) {
      particles.push({
        x: x * SIZE + SIZE / 2, y: rowIdx * SIZE + SIZE / 2,
        vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 1.2) * 5,
        life: 1, col
      });
    }
  }
}
function draw() {
  ctx.fillStyle = '#090d16'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 0.5;
  for (let x = 1; x < COLS; x++) { ctx.beginPath(); ctx.moveTo(x * SIZE, 0); ctx.lineTo(x * SIZE, ROWS * SIZE); ctx.stroke(); }
  for (let y = 1; y < ROWS; y++) { ctx.beginPath(); ctx.moveTo(0, y * SIZE); ctx.lineTo(COLS * SIZE, y * SIZE); ctx.stroke(); }
  board.forEach((row, y) => row.forEach((v, x) => { if (v) drawBlock(ctx, x, y, v); }));

  if (piece && !over) {
    let gy = pos.y;
    while (!collide(board, piece, { x: pos.x, y: gy + 1 })) gy++;
    piece.matrix.forEach((row, y) => row.forEach((v, x) => { if (v) drawBlock(ctx, x + pos.x, y + gy, v, SIZE, true); }));
    piece.matrix.forEach((row, y) => row.forEach((v, x) => { if (v) drawBlock(ctx, x + pos.x, y + pos.y, v); }));
  }

  particles = particles.filter(pt => pt.life > 0);
  particles.forEach(pt => {
    pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.2; pt.life -= 0.04;
    ctx.globalAlpha = Math.max(0, pt.life);
    ctx.fillStyle = pt.col; ctx.beginPath(); ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  floatTexts = floatTexts.filter(ft => ft.life > 0);
  floatTexts.forEach(ft => {
    ft.y -= 1.1; ft.life -= 0.025;
    ctx.globalAlpha = Math.max(0, ft.life);
    ctx.fillStyle = ft.col; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(ft.txt, canvas.width / 2, ft.y);
  });
  ctx.globalAlpha = 1;
  if (paused && !over) {
    ctx.fillStyle = 'rgba(9,13,22,0.78)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⏸ EN PAUSE', canvas.width / 2, canvas.height / 2);
  }
}

function formatTime(sec) {
  const s = Number(sec);
  return s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s / 60)}m ${(s % 60).toFixed(1).padStart(4, '0')}s`;
}

function sweep() {
  let cleared = 0, hasGold = false;
  outer: for (let y = ROWS - 1; y >= 0; y--) {
    for (let x = 0; x < COLS; x++) if (board[y][x] === 0) continue outer;
    if (board[y].includes(8)) hasGold = true;
    addExplosion(y);
    board.splice(y, 1); board.unshift(Array(COLS).fill(0));
    y++; cleared++;
  }
  if (hasGold && board[ROWS - 1].some(v => v !== 0)) {
    addExplosion(ROWS - 1);
    board.splice(ROWS - 1, 1); board.unshift(Array(COLS).fill(0));
    cleared++;
  }
  if (cleared > 0) {
    combo++;
    const comboMult = 1 + Math.max(0, combo) * 0.25;
    const vipMult = VIPManager.isVIP() ? 1.5 : 1;
    const pts = Math.round(([0, 100, 300, 500, 800][cleared] || 1000) * level * comboMult * vipMult);
    score += pts; lines += cleared; level = Math.floor(lines / 5) + 1;
    document.getElementById('tetScore').textContent = score;
    document.getElementById('tetLines').textContent = lines;
    const cb = document.getElementById('tetComboBadge');
    cb.textContent = combo > 0 ? `🔥 ×${combo + 1}` : '';
    canvas.style.borderColor = combo > 0 ? '#fbbf24' : '#38bdf8';
    floatTexts.push({ txt: `+${pts} pts${combo > 0 ? ` • COMBO ×${combo + 1}!` : ''}`, y: 220, life: 1, col: combo > 0 ? '#fbbf24' : '#4ade80' });
    AudioFX.playStep(true);
    if (navigator.vibrate) navigator.vibrate(combo > 0 ? [40, 30, 60] : [30, 40, 30]);
  } else {
    combo = -1;
    document.getElementById('tetComboBadge').textContent = '';
    canvas.style.borderColor = '#38bdf8';
  }
}

function holdSwap() {
  if (!piece || over || paused || !canHold) return;
  canHold = false;
  AudioFX.playNote(4);
  const fresh = { matrix: SHAPES[piece.baseId].map(r => [...r]), color: piece.baseId, baseId: piece.baseId };
  if (!holdPiece) {
    holdPiece = fresh;
    spawn(false);
  } else {
    const tmp = holdPiece;
    holdPiece = fresh;
    piece = tmp;
    pos = { x: Math.floor(COLS / 2) - Math.ceil(piece.matrix[0].length / 2), y: 0 };
  }
  drawMini(holdCtx, holdCanvas, holdPiece);
  draw();
}

function spawn(resetHold = true) {
  if (resetHold) canHold = true;
  piece = nextPiece || randomPiece();
  nextPiece = randomPiece();
  pos = { x: Math.floor(COLS / 2) - Math.ceil(piece.matrix[0].length / 2), y: 0 };
  drawMini(nextCtx, nextCanvas, nextPiece);
  drawMini(holdCtx, holdCanvas, holdPiece);
  if (collide(board, piece, pos)) {
    over = true; AudioFX.playLose();
    const b = document.getElementById('tetBanner');
    b.className = 'banner win';
    b.innerHTML = `🏁 FIN DE PARTIE — <b>${score} pts</b> (${lines} lignes • ${formatTime(elapsed)})`;
    if (score > 0) {
      const now = new Date();
      const entry = { date: now.toLocaleDateString('fr-CH'), time: now.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' }), pseudo, mode: `Defi_Bloc (${score}pts)`, tries: lines, sec: elapsed };
      const loc = JSON.parse(localStorage.getItem('tet_scores') || '[]'); loc.push(entry); localStorage.setItem('tet_scores', JSON.stringify(loc));
      CloudSync.pushScore(entry);
      try {
        const cache = JSON.parse(localStorage.getItem("cm_cloud_cache") || "{}");
        const allTet = [...(cache.scores || []), ...loc]
          .filter(r => String(r.mode || "").startsWith("Defi_Bloc") || String(r.mode || "").startsWith("Tetris"))
          .map(r => { try { return Number(String(r.mode).split("(")[1].split("pts")[0]) || 0; } catch { return 0; } })
          .sort((a, b) => b - a);
        const secondBest = allTet[1] || 0;
        if (score > secondBest) {
          AudioFX.playTop2();
          b.innerHTML = `🏆 NOUVEAU TOP 2 ! — <b>${score} pts</b> (${lines} lignes)`;
        }
      } catch {}
    }
    SponsorsManager.triggerFlash();
  }
}
function move(dir) { if (!over && !paused) { pos.x += dir; if (collide(board, piece, pos)) pos.x -= dir; else AudioFX.playNote(2); draw(); } }
function rotate() {
  if (over || paused) return;
  const prev = piece.matrix, prevX = pos.x;
  piece.matrix = piece.matrix[0].map((_, i) => piece.matrix.map(r => r[i]).reverse());
  const kicks = [0, -1, 1, -2, 2];
  let valid = false;
  for (const k of kicks) {
    pos.x = prevX + k;
    if (!collide(board, piece, pos)) { valid = true; break; }
  }
  if (!valid) { piece.matrix = prev; pos.x = prevX; }
  else { AudioFX.playNote(3); lockTimer = 0; }
  draw();
}
function lockPiece() {
  piece.matrix.forEach((r, y) => r.forEach((v, x) => {
    if (v && y + pos.y >= 0) board[y + pos.y][x + pos.x] = v;
  }));
  lockTimer = 0;
  sweep();
  spawn();
}

function drop(manual = false) {
  if (over || paused) return;
  pos.y++;
  if (collide(board, piece, pos)) {
    pos.y--;
    if (manual) lockPiece();
  } else {
    lockTimer = 0;
    if (manual) { score += 1; document.getElementById('tetScore').textContent = score; }
  }
  dropCounter = 0;
  draw();
}

function hardDrop() {
  if (over || paused) return;
  let dist = 0;
  while (!collide(board, piece, { x: pos.x, y: pos.y + 1 })) { pos.y++; dist++; }
  score += dist * 2;
  document.getElementById('tetScore').textContent = score;
  AudioFX.playNote(1);
  canvas.style.transform = 'translateY(3px)';
  setTimeout(() => { canvas.style.transform = 'translateY(0)'; }, 80);
  lockPiece();
  draw();
}

function startNew() {
  board = createMatrix(COLS, ROWS);
  score = 0; lines = 0; level = 1; combo = -1;
  holdPiece = null; canHold = true; over = false; paused = false; const pb = document.getElementById('tetPauseBtn'); if (pb) pb.textContent = '⏸ Pause';
  dropCounter = 0; lockTimer = 0; startTime = Date.now();
  particles = []; floatTexts = [];
  document.getElementById('tetScore').textContent = '0';
  document.getElementById('tetLines').textContent = '0';
  document.getElementById('tetComboBadge').textContent = '';
  document.getElementById('tetBanner').className = 'banner';
  document.getElementById('tetVipTag').textContent = VIPManager.isVIP() ? '(Bonus ×1.5 + ⚡ 🏅)' : '';
  spawn();
  lastTime = performance.now();
  requestAnimationFrame(loop);
}

function togglePause() {
  if (over) return;
  paused = !paused;
  const btn = document.getElementById('tetPauseBtn');
  if (btn) btn.textContent = paused ? '▶️ Reprendre' : '⏸ Pause';
  if (!paused) {
    startTime = Date.now() - Number(elapsed) * 1000;
    lastTime = performance.now();
    requestAnimationFrame(loop);
  } else {
    draw();
  }
}

function loop(time = 0) {
  if (over || paused) return;
  const dt = Math.max(0, time - lastTime);
  lastTime = time;
  elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  document.getElementById('timerVal').textContent = formatTime(elapsed);
  dropCounter += dt;
  const speed = Math.max(130, 720 - (level - 1) * 65);
  if (dropCounter >= speed) {
    drop(false);
  }
  if (piece && collide(board, piece, { x: pos.x, y: pos.y + 1 })) {
    lockTimer += dt;
    if (lockTimer >= 500) lockPiece();
  } else {
    lockTimer = 0;
  }
  draw();
  requestAnimationFrame(loop);
}

function bindHold(id, fn, delay = 175, initialDelay = 230) {
  const el = document.getElementById(id);
  if (!el) return;
  let t = null, startTimeout = null;
  const stop = () => { clearTimeout(startTimeout); clearInterval(t); t = null; startTimeout = null; };
  const start = (e) => {
    e.preventDefault();
    fn();
    stop();
    startTimeout = setTimeout(() => { t = setInterval(fn, delay); }, initialDelay);
  };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointerleave', stop);
  el.addEventListener('pointercancel', stop);
}
bindHold('tetLeftBtn', () => move(-1), 175, 240);
bindHold('tetRightBtn', () => move(1), 175, 240);
bindHold('tetDownBtn', () => drop(true), 105, 160);
document.getElementById('tetRotBtn').addEventListener('click', rotate);
document.getElementById('tetHoldBtn').addEventListener('click', holdSwap);
document.getElementById('holdBox').addEventListener('click', holdSwap);
document.getElementById('tetRestartBtn').addEventListener('click', startNew);
document.getElementById('soundBtn').addEventListener('click', e => e.target.textContent = AudioFX.toggle() ? '🔊' : '🔇');

let tx0 = 0, ty0 = 0;
canvas.addEventListener('touchstart', e => { tx0 = e.touches[0].clientX; ty0 = e.touches[0].clientY; }, { passive: true });
canvas.addEventListener('touchend', e => {
  const dx = e.changedTouches[0].clientX - tx0, dy = e.changedTouches[0].clientY - ty0;
  if (Math.abs(dx) < 15 && Math.abs(dy) < 15) rotate();
  else if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1);
  else if (dy > 25) hardDrop();
  else if (dy < -25) holdSwap();
});
document.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); move(1); }
  if (e.key === 'ArrowUp') { e.preventDefault(); rotate(); }
  if (e.key === 'c' || e.key === 'C' || e.key === 'Shift') { e.preventDefault(); holdSwap(); }
  if (e.key === 'ArrowDown' || e.key === ' ') { e.preventDefault(); hardDrop(); }
});

document.getElementById('tetPauseBtn')?.addEventListener('click', togglePause);
document.addEventListener('keydown', e => { if (e.key === 'p' || e.key === 'P') togglePause(); });

document.getElementById('pseudoVal').textContent = pseudo;
document.getElementById('pseudoBtn').addEventListener('click', () => {
  if (!VIPManager.isVIP() && !VIPManager.getOwnerPseudo()) {
    alert('👤 Pseudo fixé sur "Coureur".\nActive le Pass Mécène (don libre dès 5 CHF) pour personnaliser ton pseudo dans le Top 30 et sur le bandeau !');
    document.getElementById('vipModal').style.display = 'flex';
    return;
  }
  const n = prompt('Entre ton pseudo officiel :', pseudo);
  if (n && n.trim()) { pseudo = n.trim().slice(0, 16); localStorage.setItem('cm_pseudo', pseudo); document.getElementById('pseudoVal').textContent = pseudo; }
});

const hasVIP = VIPManager.checkActivation();
const vipBadge = document.getElementById('vipBadgeBtn');
document.getElementById('payLinkBtn').href = VIPManager.getPaymentUrl();
if (hasVIP) { vipBadge.innerHTML = `🏅 ${VIPManager.getOrCreateTicket()}`; vipBadge.style.background = 'rgba(245,158,11,0.2)'; }
vipBadge.addEventListener('click', () => VIPManager.isVIP() ? alert('🏅 PASS MÉCÈNE ACTIF\nMerci pour ton soutien à AEMO & SEP Fribourg (Les Maillons) !') : document.getElementById('vipModal').style.display = 'flex');
document.getElementById('closeVipBtn').addEventListener('click', () => document.getElementById('vipModal').style.display = 'none');
document.getElementById('simVipBtn').addEventListener('click', async () => {
  const btn = document.getElementById('simVipBtn');
  const val = (document.getElementById('vipCodeInput')?.value || '').trim().toUpperCase();
  if (!val) { alert('Saisis ton Code Mécène personnel (ex: FR27-XXXX).'); return; }
  const n = prompt('🏅 Entre ton pseudo officiel (affiché dans le Top 30 et le bandeau) :', '');
  if (!n || !n.trim() || n.trim().toLowerCase() === 'coureur') {
    alert('Un pseudo officiel personnalisé est requis pour activer ton Pass Mécène.');
    return;
  }
  btn.disabled = true;
  btn.textContent = '⏳...';
  const res = await VIPManager.verifyAndUnlock(val, n.trim());
  btn.disabled = false;
  btn.textContent = '🔑 Activer';
  if (res.ok) {
    alert(`🏅 Pass Mécène activé !
Ton code de suivi personnel : ${res.ticket}
Merci pour ton soutien à AEMO & SEP Fribourg !`);
    window.location.reload();
  } else {
    alert(`❌ ${res.error}`);
  }
});
document.getElementById('rulesBtn').addEventListener('click', () => document.getElementById('rulesModal').style.display = 'flex');
document.getElementById('closeRulesBtn').addEventListener('click', () => document.getElementById('rulesModal').style.display = 'none');

document.getElementById('waBtn').addEventListener('click', () => {
  const url = `${window.location.origin}${window.location.pathname}`;
  const text = `🧱 DÉFI BLOCS 7 DISTRICTS FRIBOURG (180 km)\n👤 ${pseudo} : ${score} pts (${lines} lignes en ${formatTime(elapsed)}) !\nPeux-tu battre mon score ? 👇\n${url}`;
  if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
  const waBase = 'https://api.' + 'whatsapp.com' + '/send?text=';
  window.open(waBase + encodeURIComponent(text), '_blank');
});

document.getElementById('instaBtn').addEventListener('click', () => {
  const c = document.getElementById('storyCanvas'), cx = c.getContext('2d');
  cx.fillStyle = '#090d16'; cx.fillRect(0, 0, 1080, 1920);
  cx.fillStyle = '#111827'; cx.beginPath(); cx.roundRect(80, 200, 920, 1480, 48); cx.fill();
  cx.strokeStyle = '#38bdf8'; cx.lineWidth = 4; cx.stroke();
  cx.fillStyle = '#f8fafc'; cx.font = 'bold 54px sans-serif'; cx.textAlign = 'center';
  cx.fillText('🧱 DÉFI BLOCS 7 DISTRICTS', 540, 320);
  cx.fillStyle = '#fbbf24'; cx.font = 'bold 42px sans-serif'; cx.fillText(`👤 ${pseudo}`, 540, 410);
  cx.fillStyle = '#4ade80'; cx.font = 'bold 84px sans-serif'; cx.fillText(`${score} PTS`, 540, 560);
  cx.fillStyle = '#38bdf8'; cx.font = 'bold 38px sans-serif'; cx.fillText(`${lines} lignes • ${formatTime(elapsed)}`, 540, 640);
  const fullUrl = `${window.location.origin}${window.location.pathname}`;
  cx.fillStyle = '#f8fafc'; cx.font = 'bold 34px sans-serif'; cx.fillText('Peux-tu faire mieux que moi ? 👇', 540, 1490);
  cx.fillStyle = '#4ade80'; cx.font = 'bold 28px monospace'; cx.fillText(`🔗 ${fullUrl.replace(/^https?:\/\//, '')}`, 540, 1550);
  const dataUrl = c.toDataURL('image/png');
  document.getElementById('storyPreviewImg').src = dataUrl;
  document.getElementById('storyActiveLink').value = fullUrl;
  document.getElementById('downloadStoryFileBtn').href = dataUrl;
  document.getElementById('storyModal').style.display = 'flex';
});
document.getElementById('copyStoryLinkBtn').addEventListener('click', () => { const i = document.getElementById('storyActiveLink'); i.select(); navigator.clipboard.writeText(i.value); alert('✅ Lien copié !'); });
document.getElementById('closeStoryModalBtn').addEventListener('click', () => document.getElementById('storyModal').style.display = 'none');

document.getElementById('txtBtn').addEventListener('click', () => {
  const cloud = CloudSync.getCached().scores.filter(r => String(r.mode).startsWith('Defi_Bloc'));
  const local = JSON.parse(localStorage.getItem('tet_scores') || '[]');
  const all = cloud.length ? cloud : local;
  const top = [...all].sort((a, b) => (parseInt(String(b.mode).replace(/\D/g, '')) || 0) - (parseInt(String(a.mode).replace(/\D/g, '')) || 0)).slice(0, 30);
  const rows = top.map((r, i) => `<tr><td><b>#${i+1}</b></td><td style="color:#16a34a"><b>${r.mode}</b></td><td>${r.tries} ${Number(r.tries) > 1 ? 'lignes' : 'ligne'}</td><td><b>${r.pseudo}</b></td><td>${String(r.date).includes('T') ? new Date(r.date).toLocaleDateString('fr-CH') : r.date}</td></tr>`).join('');
  const doc = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Top 30 Defi_Bloc</title><style>body{font-family:sans-serif;background:#0f172a;color:#f8fafc;padding:24px;font-size:20px}table{width:100%;border-collapse:collapse;background:#1e293b}th,td{padding:14px;border-bottom:1px solid #334155;text-align:left}th{background:#0284c7}</style></head><body><h1>🏆 TOP 30 — DÉFI BLOCS 7 DISTRICTS</h1><table><thead><tr><th>Rang</th><th>Score</th><th>Lignes</th><th>Pseudo</th><th>Date</th></tr></thead><tbody>${rows || '<tr><td colspan="5">Joue une partie pour apparaître dans le Top 30 !</td></tr>'}</tbody></table></body></html>`;
  window.open(URL.createObjectURL(new Blob([doc], { type: 'text/html;charset=utf-8' })), '_blank');
});

document.getElementById('mecenesTicker').textContent = SponsorsManager.getTickerText();
CloudSync.pull().then(d => {
  document.getElementById('mecenesCount').textContent = d.mecenes.length;
  if (VIPManager.isVIP() && pseudo) {
    const t = VIPManager.getOrCreateTicket();
    if (!d.mecenes.some(m => m.ticket === t)) CloudSync.pushMecene(pseudo, t);
  }
});

function updateCountdown() {
  const diff = Math.max(0, new Date('2027-05-28T04:00:00') - new Date());
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  document.getElementById('countdownVal').textContent = `J-${d} • ${h}h ${m}m`;
}
updateCountdown();
setInterval(updateCountdown, 60000);
const mmLink = document.getElementById('switchMastermindLink');
if (mmLink) mmLink.href = VIPManager.buildSyncUrl('https://jpg09.' + 'github.io/defi-fribourg-7districts/');

let jpgTaps = 0, jpgTimer = null;
document.getElementById('jpgSecretLogo')?.addEventListener('click', () => {
  jpgTaps++; clearTimeout(jpgTimer);
  jpgTimer = setTimeout(() => { jpgTaps = 0; }, 1000);
  if (jpgTaps >= 3) {
    jpgTaps = 0;
    const c = prompt('🔐 Accès Créateur JPG :');
    if (c && c.trim() === '0906') {
      const action = prompt('🔐 Accès Créateur JPG :\n1 = Activer le Pass Mécène\n2 = 🤖 Activer / Stopper IA Auto-Play (pose les blocs)\n3 = Télécharger la liste des Mécènes (.txt)', '2');
      if (action === '1') {
        VIPManager.unlockTempCreator();
        document.getElementById('tetVipTag').textContent = '(Mode Créateur Temp ⚡)';
        alert('🔓 Mode Bonus activé uniquement pour cette session (disparaîtra au rechargement).');
      } else if (action === '2') {
        toggleAIAutoPlay();
      } else if (action === '3') {
        const list = CloudSync.getCached().mecenes.map((m, i) => `${i + 1}. 🏅 ${m.pseudo} (${m.date || ''})`);
        const txt = 'LISTE OFFICIELLE DES MÉCÈNES — DÉFI 7 DISTRICTS\n\n' + (list.join('\n') || 'Aucun mécène enregistré.');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8;' }));
        a.download = 'liste_mecenes_defi_fribourg.txt';
        a.click();
      }
    }
  }
});

startNew();

window.addEventListener('pageshow', e => { if (e.persisted) startNew(); });

// === GESTION DE LA SENSIBILITÉ DE LA MANETTE 3D ===
(() => {
  const slider = document.getElementById("sensSlider");
  const valSpan = document.getElementById("sensVal");
  if (!slider || !valSpan) return;

  let sens = Number(localStorage.getItem("tetris_pad_sens_pct")) || 50;
  if (sens < 10 || sens > 100) sens = 50;
  slider.value = sens;
  valSpan.textContent = sens;

  slider.addEventListener("input", (e) => {
    sens = Number(e.target.value);
    valSpan.textContent = sens;
    localStorage.setItem("tetris_pad_sens_pct", sens);
  });

  // 10% = 260ms (doux), 100% = 40ms (rapide)
  const getIntervalMs = () => Math.round(285 - sens * 2.45);

  ["tetLeftBtn", "tetRightBtn", "tetDownBtn"].forEach((id) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    let holdTimer = null;
    let repeatTimer = null;

    const clearTimers = () => {
      btn.classList.remove("is-down");
      clearTimeout(holdTimer);
      clearInterval(repeatTimer);
    };

    btn.addEventListener("pointerdown", () => {
      btn.classList.add("is-down");
      if (navigator.vibrate) navigator.vibrate(10);
      const speed = getIntervalMs();
      holdTimer = setTimeout(() => {
        repeatTimer = setInterval(() => {
          btn.click();
        }, speed);
      }, speed + 70);
    });

    btn.addEventListener("pointerup", clearTimers);
    btn.addEventListener("pointerleave", clearTimers);
    btn.addEventListener("pointercancel", clearTimers);
  });
})();
