/* =========================================================
 *  살아 움직이는 세계
 *  - 시간이 흐르는 동안 지도 위에서 저절로: 무역선·여객기 항로, 다른 나라끼리의 교전,
 *    태풍, 시위대, 공장 연기
 *  - 사건은 화면을 막는 팝업 대신 지도 위 말풍선("대통령님! …")으로 등장 → 눌러서 처리
 *    (국가 비상·극한 위기만 바로 뜸)
 * ========================================================= */
const LIVE_ROUTES = [['kr', 'us'], ['kr', 'deu'], ['kr', 'sau'], ['kr', 'aus'], ['kr', 'vnm'], ['cn', 'deu'], ['cn', 'us'], ['jp', 'us'], ['sau', 'cn'], ['bra', 'cn'], ['us', 'gbr'], ['ind', 'are']];
const lp = k => (typeof mapXY === 'function' ? mapXY(k) : null);
let liveT = 0;
setInterval(() => {
  if (!S || !mapBuilt?.svg || document.hidden || $('game')?.classList.contains('hidden') || typeof gameSpeed === 'undefined' || gameSpeed === 0) return;
  if (document.querySelector('.trailer, .clipfx, .splash, .qload')) return;
  liveT++;
  const ok = k => k === 'kr' || (cinfo(k) && !S.annexed?.[k]) || true;
  // 1) 무역선·여객기
  if (liveT % 2 === 0) {
    const [a, b] = LIVE_ROUTES[Math.floor(Math.random() * LIVE_ROUTES.length)], A = lp(a), B = lp(b);
    const embargo = (a === 'kr' && dip(S, b)?.sanction) || (b === 'kr' && dip(S, a)?.sanction);
    if (A && B && !embargo) Math.random() < 0.6 ? mapFly(A, B, '🚢', { dur: 6000, arc: 0.05, trail: 'rgba(120,180,255,.5)', rotate: false, dash: true, size: 0.6 }) : mapFly(A, B, '🛫', { dur: 3800, arc: 0.18, trail: 'rgba(255,255,255,.35)', size: 0.6 });
  }
  // 2) 다른 나라끼리 분쟁: 실제로 포탄·미사일이 오감
  const conf = (S.world?.conflicts || []).filter(c => c.type === 'war' || c.type === 'border');
  if (conf.length && liveT % 2 === 1) { const c = conf[Math.floor(Math.random() * conf.length)], A = lp(c.a), B = lp(c.b); if (A && B && c.a !== c.b) { const [f, t] = Math.random() < 0.5 ? [A, B] : [B, A]; mapFly(f, t, c.type === 'war' ? '🚀' : '💣', { dur: 1200, arc: 0.3, trail: '#ff6a3d', size: 0.6, boom: 'hit' }); } }
  // 3) 태풍: 기후 위험이 높으면 남쪽 바다에서 북상
  const clim = S.flow?.climate ?? 30;
  if (liveT % 9 === 0 && Math.random() < clim / 120) { const kr = lp('kr'); if (kr) mapFly([kr[0] + 6, kr[1] + 28], [kr[0] + 2, kr[1] - 4], '🌀', { dur: 7000, arc: 0.1, trail: 'rgba(180,220,255,.4)', rotate: false, dash: true, size: 1.4 }); }
  // 4) 시위대: 지지율이 낮으면 서울에 모여듦
  if (S.approval < 35 && liveT % 4 === 0) { const kr = lp('kr'); if (kr) { const from = [kr[0] + (Math.random() - .5) * 8, kr[1] + 4 + Math.random() * 6]; mapFly(from, kr, '✊', { dur: 2600, arc: 0.02, trail: 'rgba(255,90,80,.4)', rotate: false, size: 0.7 }); } }
}, 1100);

/* ---------------- 공장 연기 · 시위 표시(지도 위 상주) ---------------- */
function liveDecor() {
  const g = typeof animLayer === 'function' && animLayer(); if (!g || !S) return;
  let d = g.querySelector('.live-decor'); if (!d) { d = document.createElementNS(NS, 'g'); d.setAttribute('class', 'live-decor'); g.appendChild(d); }
  const prov = MAP_DATA.prov?.kr || [], u = mapUnit();
  const lv = Object.values(S.buildings || {}).reduce((a, b) => a + b, 0);
  const spots = ['울산광역시', '경상남도', '경기도', '충청남도', '전라남도', '경상북도'].map(n => prov.find(p => p.n === n)).filter(Boolean).slice(0, Math.min(6, Math.ceil(lv / 3)));
  d.innerHTML = spots.map((p, i) => `<text class="lv-smoke" x="${p.c[0]}" y="${p.c[1]}" style="font-size:${6 * u}px;animation-delay:${i * 0.4}s">🏭</text>`).join('')
    + (S.approval < 30 ? `<text class="lv-protest" x="${lp('kr')[0]}" y="${lp('kr')[1] - 2}" style="font-size:${8 * u}px">✊🔥</text>` : '');
}

/* ---------------- 사건 → 지도 말풍선 ---------------- */
{
  const _aq3 = afterQuarter;
  afterQuarter = function (report, recs, newCrises) {
    if (!S || !mapBuilt) return _aq3.apply(this, arguments);
    // 극한·국가 비상만 바로 띄우고, 나머지는 지도 위 말풍선으로
    const domAll = report.domEvents || [];
    const keepDom = domAll.filter(id => { const ev = S.dom.pending.find(x => x.id === id); return ev && DOM_EVENTS[ev.key]?.extreme; });
    const keepCr = (newCrises || []).filter(c => c.sev >= 3);
    const deferred = domAll.length - keepDom.length + (newCrises || []).length - keepCr.length;
    const r = _aq3.call(this, { ...report, domEvents: keepDom }, recs, keepCr);
    if (deferred > 0) setTimeout(() => { toast(`💬 대통령님을 찾는 일이 ${deferred}건 있습니다 — 지도의 말풍선을 누르세요`, 4500); try { renderPins(); } catch {} }, 900);
    return r;
  };
}
if (typeof renderPins === 'function') {
  const _rp = renderPins;
  renderPins = function () {
    _rp(); liveDecor();
    const g = mapBuilt?.svg?.querySelector('.g-pins'); if (!g || !S) return;
    g.querySelectorAll('[data-pin="crisis"], [data-pin="dom"]').forEach((pin, i) => {
      if (pin.querySelector('.bubble')) return;
      const id = pin.dataset.id, c = S.crises.find(x => x.id === id), ev = S.dom.pending.find(x => x.id === id);
      const title = (c?.title || ev?.title || '').replace(/\s+/g, ' ');
      const who = c ? '🚨' : (DOM_EVENTS[ev?.key]?.icon || '💬');
      const text = `${who} ${title.length > 13 ? title.slice(0, 13) + '…' : title}`;
      const w = Math.max(36, text.length * 5.4 + 10), y0 = -40 - (i % 2) * 13;
      const b = document.createElementNS(NS, 'g'); b.setAttribute('class', 'bubble' + (c ? ' red' : ''));
      b.innerHTML = `<rect x="${-w / 2}" y="${y0 - 7}" width="${w}" height="13" rx="4"></rect><path d="M-3,${y0 + 6} L0,${y0 + 11} L3,${y0 + 6}z"></path><text x="0" y="${y0 + 2.5}">${esc(text)}</text>`;
      pin.appendChild(b);
    });
  };
}
// 시간이 흐를 때 장식도 갱신
{ const _ra = renderAll; renderAll = function () { _ra(); try { liveDecor(); } catch {} }; }
