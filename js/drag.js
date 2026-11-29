/* =========================================================
 *  끌어다 놓기로 명령 (버튼 대신 손맛)
 *  - 지도 아래 '명령 트레이'의 토큰을 끌어 나라·지역에 놓으면 실행
 *    ✈️ 정상회담 · 🕴️ 특사 · 📦 원조 · 🚫 제재 · 🏛️ 기구 초대 · ⚔️ 선전포고 · 🚀 미사일 · ☢️ 핵
 *  - 지도 위 군단(사단 마커)을 끌어 지역에 놓으면 진격·이동
 *  - 끄는 동안 출발점→손가락까지 화살표, 놓을 곳 미리보기(비용·가능 여부)
 * ========================================================= */
const DRAG_TOKENS = [
  { id: 'summit', icon: '✈️', name: '정상회담', diplo: 'summit' },
  { id: 'envoy', icon: '🕴️', name: '특사', diplo: 'envoy' },
  { id: 'aid', icon: '📦', name: '원조', diplo: 'aid' },
  { id: 'arms', icon: '🚀', name: '무기수출', diplo: 'arms' },
  { id: 'sanction', icon: '🚫', name: '제재', diplo: 'sanction' },
  { id: 'league', icon: '🏛️', name: '기구 초대', show: () => !!S?.league },
  { id: 'war', icon: '⚔️', name: '선전포고', diplo: 'war', show: () => !S?.war },
  { id: 'missile', icon: '🎯', name: '미사일', show: () => !!S?.war?.theater },
  { id: 'nuke', icon: '☢️', name: '핵', show: () => !!S?.war?.theater && typeof hasNukes === 'function' && hasNukes(S, 'kr') },
];
let drag = null;

function dragTargetAt(x, y) {
  const el = document.elementFromPoint(x, y); if (!el) return null;
  const svg = mapBuilt?.svg; if (!svg || !svg.contains(el)) return null;
  const t = el.closest('[data-p], [data-c]'); if (!t) return null;
  return { el: t, k: t.dataset.c, pid: t.dataset.p };
}
// 이 토큰을 이 대상에 놓으면? → { ok, label, why, run }
function dragPlan(tok, tg) {
  if (!tg?.k || tg.k === 'kr') return { ok: false, label: '대상을 고르세요' };
  const k = tg.k, name = cname(k);
  if (tok.army) {
    const T = S.war?.theater, p = T?.provs.find(x => x.id === tg.pid);
    if (!p) return { ok: false, label: `${name}: 전선 지역이 아님` };
    return { ok: true, label: `${tok.army.name} → ${p.n} ${p.owner === 'kr' ? '이동' : '진격'}`, run: () => armyOrder(S, tok.army.id, 'go', p.id) };
  }
  if (tok.diplo) {
    const a = DIPLO_ACTIONS.find(x => x.id === tok.diplo); let why = null; try { why = a.can(S, k); } catch { why = '불가'; }
    if (S.annexed?.[k]) why = '이미 대한민국 영토';
    return { ok: !why, label: `${cflag(k)} ${name}: ${a.name} ${won(diploCost(S, a, k))}`, why, run: () => diploAction(S, tok.diplo, k), confirm: tok.id === 'war' };
  }
  if (tok.id === 'league') {
    if (isMember(S, k)) return { ok: false, label: `${name}: 이미 회원국` };
    return { ok: true, label: `${cflag(k)} ${name}: 기구 초대 (가입 ${Math.round(joinChance(S, k) * 100)}%)`, run: () => inviteMember(S, k) };
  }
  if (tok.id === 'missile' || tok.id === 'nuke') {
    const T = S.war?.theater, p = T?.provs.find(x => x.id === tg.pid);
    if (!p || p.owner === 'kr') return { ok: false, label: '적 지역 위에 놓으세요' };
    if (tok.id === 'nuke') return { ok: true, label: `☢️ ${p.n} 핵 공격`, run: () => { openNukeConfirm(p.id); return { ok: true, silent: true }; } };
    const ms = missileStock(S); if (ms < 1) return { ok: false, label: '미사일 없음' };
    const types = strikeOptions(S, p.id); const st = types.find(t => t.id === 'hq') || types[0];
    return { ok: !!st, label: `🚀 ${p.n} ${st?.name || ''} 타격 (재고 ${ms})`, run: () => missileStrike(S, p.id, st.id) };
  }
  return { ok: false, label: '' };
}

function dragStart(tok, e, from) {
  e.preventDefault(); e.stopPropagation();
  closeCountryPop?.();
  const ghost = document.createElement('div'); ghost.className = 'drag-ghost'; ghost.textContent = tok.icon || '🎖️';
  const hint = document.createElement('div'); hint.className = 'drag-hint';
  const line = document.createElementNS(NS, 'svg'); line.setAttribute('class', 'drag-line'); line.innerHTML = '<defs><marker id="dg-arr" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#ffd86b"/></marker></defs><path d="" marker-end="url(#dg-arr)"/>';
  document.body.append(line, ghost, hint);
  drag = { tok, ghost, hint, line, sx: from?.[0] ?? e.clientX, sy: from?.[1] ?? e.clientY, tg: null, plan: null, pid: e.pointerId };
  document.body.classList.add('dragging');
  dragMove(e);
}
function dragMove(e) {
  if (!drag) return;
  const { ghost, hint, line, sx, sy } = drag, x = e.clientX, y = e.clientY;
  ghost.style.transform = `translate(${x}px, ${y}px)`;
  const mx = (sx + x) / 2, my = Math.min(sy, y) - Math.abs(x - sx) * 0.25 - 20;
  line.querySelector('path').setAttribute('d', `M${sx},${sy} Q${mx},${my} ${x},${y}`);
  const tg = dragTargetAt(x, y);
  if (drag.hl && drag.hl !== tg?.el) drag.hl.classList.remove('drag-over');
  drag.tg = tg; drag.plan = tg ? dragPlan(drag.tok, tg) : null;
  if (tg?.el) { tg.el.classList.add('drag-over'); drag.hl = tg.el; }
  hint.className = 'drag-hint' + (drag.plan ? (drag.plan.ok ? ' ok' : ' no') : '');
  hint.innerHTML = drag.plan ? `${esc(drag.plan.label)}${drag.plan.why ? `<small>${esc(drag.plan.why)}</small>` : ''}` : '나라나 지역 위로 끌어 놓으세요';
  hint.style.transform = `translate(${clamp(x - 90, 6, innerWidth - 200)}px, ${y - 64}px)`;
}
function dragEnd(e) {
  if (!drag) return;
  const { ghost, hint, line, plan, tg } = drag; drag.hl?.classList.remove('drag-over');
  ghost.remove(); hint.remove(); line.remove(); document.body.classList.remove('dragging');
  const d = drag; drag = null; d.ended = true; window._dragJustEnded = performance.now();
  if (!plan || !tg) return;
  if (!plan.ok) { toast(esc(plan.why || plan.label)); SFX?.play('bad'); return; }
  if (plan.confirm) {
    openModal(`<div class="event"><h2>⚔️ ${esc(cname(tg.k))}에 선전포고?</h2><p class="lead">되돌릴 수 없습니다. 전쟁이 시작되면 지도 위에서 군단을 끌어 진격시키세요.</p>
      <div class="modal-actions"><button class="btn" onclick="closeModal()">취소</button><button class="btn danger" id="dg-war">선전포고</button></div></div>`);
    $('dg-war').onclick = () => { closeModal(); const r = plan.run(); toast(esc(r?.msg || '')); saveGame(S); renderAll(); updateMap(); };
    return;
  }
  const r = plan.run();
  if (!r?.silent) toast(esc(r?.msg || ''), 3200);
  if (d.tok.army) { if (typeof consumeWarFx === 'function') consumeWarFx(); SFX?.play('stamp'); }
  if (d.tok.id === 'league' && /가입했습니다/.test(r?.msg || '')) mapFly(mapXY('kr'), mapXY(tg.k), '🏛️', { trail: '#7fb2ff' });
  saveGame(S); renderAll(); updateMap();
}
addEventListener('pointermove', e => { if (drag) { e.preventDefault(); dragMove(e); } }, { passive: false });
addEventListener('pointerup', e => { if (drag) dragEnd(e); });
addEventListener('pointercancel', () => { if (drag) { drag.ghost.remove(); drag.hint.remove(); drag.line.remove(); drag.hl?.classList.remove('drag-over'); document.body.classList.remove('dragging'); drag = null; } });
// 끌기 직후 생기는 클릭은 무시(팝업·선택이 엉뚱하게 뜨지 않게)
document.addEventListener('click', e => { if (window._dragJustEnded && performance.now() - window._dragJustEnded < 350) { e.stopPropagation(); e.preventDefault(); } }, true);

/* ---------------- 지도 위 군단을 직접 끌기 ---------------- */
document.addEventListener('pointerdown', e => {
  const hit = e.target.closest?.('#geo .army-hit'); if (!hit || !S?.war?.theater) return;
  const a = S.war.theater.armies?.find(x => x.id === hit.dataset.army); if (!a || a.str <= 0) return;
  const sx = e.clientX, sy = e.clientY, pid = e.pointerId;
  // 살짝 움직여야 끌기 시작(그냥 누르면 기존처럼 선택)
  const mv = ev => { if (ev.pointerId !== pid) return; if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) { cleanup(); dragStart({ army: a, icon: '🪖' }, ev, [sx, sy]); } };
  const cleanup = () => { removeEventListener('pointermove', mv, true); removeEventListener('pointerup', cleanup, true); };
  addEventListener('pointermove', mv, true); addEventListener('pointerup', cleanup, true);
  e.stopPropagation();   // 지도 끌기(이동)가 같이 일어나지 않게
}, true);

/* ---------------- 명령 트레이 ---------------- */
function renderTray() {
  const stage = document.querySelector('.stage'); if (!stage || !S) return;
  let tray = $('cmd-tray'); if (!tray) { tray = document.createElement('div'); tray.id = 'cmd-tray'; stage.appendChild(tray); }
  const toks = DRAG_TOKENS.filter(t => !t.show || t.show());
  const key = toks.map(t => t.id).join(',') + (S.war ? 'w' : '');
  if (tray.dataset.key === key) return; tray.dataset.key = key;
  tray.innerHTML = `<span class="ct-lbl">끌어서<br>놓기</span>${toks.map(t => `<div class="ct-tok ${t.id === 'war' || t.id === 'nuke' ? 'red' : ''}" data-tok="${t.id}"><span>${t.icon}</span><small>${t.name}</small></div>`).join('')}`;
  tray.querySelectorAll('[data-tok]').forEach(el => el.addEventListener('pointerdown', e => { const t = DRAG_TOKENS.find(x => x.id === el.dataset.tok); try { el.releasePointerCapture?.(e.pointerId); } catch {} dragStart(t, e); }));
}
{ const _ra = renderAll; renderAll = function () { _ra(); try { renderTray(); } catch (e) { console.error(e); } }; }

/* ---------------- 멀리 있는 적 지역에 놓으면: 전선까지 이동한 뒤 공격 ---------------- */
function armyGoAttack(s, a, pid) {
  const T = s.war.theater, lm = linkMap(T), by = Object.fromEntries(T.provs.map(p => [p.id, p]));
  const first = armyOrder(s, a.id, 'go', pid);
  if (first.ok || by[pid]?.owner === 'kr') return first;
  // 목표와 맞닿은 아군 지역 중 가장 가까운 곳(경로가 있는 곳)으로 이동
  const stage = (lm[pid] || []).filter(n => by[n]?.owner === 'kr').map(n => ({ n, path: armyPath(T, a.loc, n) })).filter(x => x.path || x.n === a.loc).sort((x, y) => (x.path?.length || 0) - (y.path?.length || 0))[0];
  if (!stage) return { ok: false, msg: `${by[pid]?.n}까지 가는 아군 경로가 없습니다. 먼저 맞닿은 지역을 점령하세요.` };
  const mv = armyOrder(s, a.id, 'go', stage.n); if (!mv.ok) return mv;
  a.queueAtk = pid;
  return { ok: true, msg: `🚚 ${a.name}: ${by[stage.n].n}(으)로 이동 후 적 ${by[pid].n}(${cname(by[pid].owner)}) 공격` };
}
// 도착하면 예약한 공격 실행
if (typeof warDay === 'function') {
  const _wd2 = warDay;
  warDay = function (s, ...r) {
    const out = _wd2(s, ...r);
    try { for (const a of s.war?.theater?.armies || []) if (a.queueAtk && a.order !== 'move') { const tg = a.queueAtk; a.queueAtk = null; const rr = armyOrder(s, a.id, 'go', tg); if (rr.ok) warLog(s, `⚔️ ${a.name}, 예정대로 ${s.war.theater.provs.find(p => p.id === tg)?.n} 공격 개시`, 'good'); } } catch {}
    return out;
  };
}
{
  const _dp = dragPlan;
  dragPlan = function (tok, tg) {
    if (tok.army && tg?.pid && S.war?.theater) { const p = S.war.theater.provs.find(x => x.id === tg.pid); if (p) return { ok: true, label: `${tok.army.name} → ${p.n} ${p.owner === 'kr' ? '이동' : '진격'}`, run: () => armyGoAttack(S, tok.army, p.id) }; }
    return _dp(tok, tg);
  };
}
