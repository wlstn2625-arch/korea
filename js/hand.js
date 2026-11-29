/* =========================================================
 *  카드·덱: 분기마다 특수 카드 5장을 손패로 받음
 *  - 카드를 끌어 지도 위 나라·적 지역·대한민국에 놓으면 발동, 쓰면 사라짐
 *  - 덱 구성은 상황에 따라: 전쟁 중엔 공습·특수부대·총동원, 위기엔 연설·긴급예산 …
 *  + 실시간 전투: 지도 위 군단에 체력 막대
 * ========================================================= */
const CARDS = {
  speech: { icon: '📣', name: '대국민 연설', on: 'kr', desc: '지지율 +1~+5 (민심에 따라)', w: s => 3 + (s.approval < 40 ? 3 : 0),
    run: s => { const v = +(Math.random() * 4 + 1 + (s.flow?.mood || 0) * 0.05).toFixed(1); s.approval = clamp(s.approval + v, 0, 100); return `📣 연설이 통했습니다! 지지율 +${v}`; } },
  budget: { icon: '💸', name: '긴급 예산', on: 'kr', desc: '국고 +₩2.5조, 국가채무 +1%p', w: s => s.pcap < 60 ? 5 : 1.5,
    run: s => { s.pcap += 25; s.stats.debt += 1; return '💸 긴급 예산 편성: 국고 +₩2.5조'; } },
  reform: { icon: '📜', name: '입법 드라이브', on: 'kr', desc: '국회 심의 중인 법안 모두 진행 +25%', w: s => (s.bills?.length ? 4 : 0),
    run: s => { for (const b of s.bills || []) b.progress = Math.min(99, b.progress + 25); return `📜 법안 ${s.bills.length}건 심의 가속`; } },
  boom: { icon: '📈', name: '경기 부양', on: 'kr', desc: '성장률 +0.08(지속), 물가 +0.1', w: s => s.stats.gdp < 2 ? 3 : 1.2,
    run: s => { s.mods.gdp += 0.08; s.mods.infl += 0.1; return '📈 경기 부양책 발동'; } },
  unity: { icon: '🤝', name: '국민 통합', on: 'kr', desc: '모든 세력 지지 +3', w: () => 1.5,
    run: s => { for (const k in s.factions) s.factions[k] = clamp(s.factions[k] + 3, 0, 100); return '🤝 국민 통합 행보: 모든 세력 +3'; } },
  pr: { icon: '📺', name: '해외 홍보전', on: 'country', desc: '그 나라 관계 +8(지속 +3)', w: () => 3,
    run: (s, k) => { relBump(s, k, 8, 3); return `📺 ${cname(k)} 여론전 성공: 관계 +8`; } },
  kpop: { icon: '🎤', name: '한류 폭격', on: 'country', desc: '관계 +6, 행복 +0.5', w: () => 2.5,
    run: (s, k) => { relBump(s, k, 6, 2); s.stats.happiness += 0.5; return `🎤 ${cname(k)}에 한류 열풍!`; } },
  bigdeal: { icon: '🤝', name: '빅딜', on: 'country', desc: '관계 50 이상이면 FTA를 공짜로', w: () => 1.5,
    run: (s, k) => { if (relOf(s, k) < 50) return { ok: false, msg: '관계 50 이상인 나라에만 쓸 수 있습니다.' }; if (dip(s, k).fta) return { ok: false, msg: '이미 FTA가 있습니다.' }; s.pcap += 40; const r = diploAction(s, 'fta', k); return r.ok ? `🤝 ${cname(k)}과(와) 빅딜: FTA 체결` : { ok: false, msg: r.msg }; } },
  spy: { icon: '🕵️', name: '정보 공작', on: 'country', desc: '그 나라 지도자 흔들기: 관계 -3, 60% 확률로 정권 교체', w: s => 1.5,
    run: (s, k) => { relBump(s, k, -3, 0); if (['us', 'cn', 'ru'].includes(k)) return '🕵️ 강대국은 흔들리지 않았습니다. 공작이 들통났습니다.'; if (Math.random() < 0.6 && typeof replaceLeader === 'function') { replaceLeader(s, k, 'coup'); return `🕵️ ${cname(k)}에 정권 교체가 일어났습니다!`; } return `🕵️ ${cname(k)} 공작 실패.`; } },
  airstrike: { icon: '✈️', name: '공습', on: 'enemy', desc: '그 지역 적 방어 -30%(12일)', w: s => s.war ? 5 : 0,
    run: (s, k, pid) => { const T = s.war.theater; (T.strikes = T.strikes || {})[pid] = { def: 0.7, until: T.days + 12, icon: '✈️' }; return `✈️ ${T.provs.find(p => p.id === pid)?.n} 공습 성공`; } },
  commando: { icon: '🥷', name: '특수부대', on: 'enemy', desc: '그 지역 방어 -20%(20일), 적 조직력 -8', w: s => s.war ? 4 : 0,
    run: (s, k, pid) => { const T = s.war.theater; (T.strikes = T.strikes || {})[pid] = { def: 0.8, until: T.days + 20, icon: '🥷' }; T.en.org = Math.max(5, T.en.org - 8); return `🥷 특수부대가 ${T.provs.find(p => p.id === pid)?.n} 후방을 교란했습니다`; } },
  mobilize: { icon: '🪖', name: '총동원', on: 'kr', desc: '전쟁 중: 아군 병력 +8, 조직력 +10, 성장률 -0.2', w: s => s.war ? 3 : 0,
    run: s => { if (!s.war?.theater) return { ok: false, msg: '전쟁 중에만 쓸 수 있습니다.' }; const T = s.war.theater; T.kr.mp += 8; T.kr.org = Math.min(100, T.kr.org + 10); s.stats.gdp -= 0.2; return '🪖 총동원령: 병력 +8, 조직력 +10'; } },
  ceasefire: { icon: '🕊️', name: '휴전 제안', on: 'enemy', desc: '전황이 유리하면(적 항복 40%↑) 배상 받고 종전', w: s => s.war && (s.war.score || 0) > 30 ? 2 : 0,
    run: s => { if ((s.war.score || 0) < 40) return { ok: false, msg: '아직 적이 휴전할 만큼 밀리지 않았습니다(40% 필요).' }; s.pcap += 30; endWar(s, 'white'); return '🕊️ 유리한 조건으로 휴전: 배상금 +₩3조'; } },
};
function handState(s) { if (!s.hand) s.hand = []; return s.hand; }
function drawCards(s, n = 5) {
  const H = handState(s); const ids = Object.keys(CARDS);
  while (H.length < n) {
    const w = ids.map(id => H.filter(x => x === id).length >= 2 ? 0 : Math.max(0, CARDS[id].w(s) || 0) / (1 + H.filter(x => x === id).length * 2)); const tot = w.reduce((a, b) => a + b, 0); if (!tot) break;
    let r = Math.random() * tot, i = 0; for (; i < ids.length - 1; i++) if ((r -= w[i]) <= 0) break;
    H.push(ids[i]);
  }
}
HOOKS.postTurn.push(s => { const H = handState(s); s.hand = H.filter(id => (CARDS[id]?.w(s) || 0) > 0 || CARDS[id]?.on !== 'enemy'); drawCards(s, 5); });
HOOKS.migrate.push(s => { if (!s.hand?.length) drawCards(s, 5); });
// 전쟁이 시작되면 전투 카드 1장 바로 지급
if (typeof startWar === 'function') { const _sw = startWar; startWar = function (s, ...a) { const r = _sw(s, ...a); try { const H = handState(s); if (H.length >= 6) H.shift(); H.push('airstrike'); } catch {} return r; }; }

function playCard(s, idx, tg) {
  const id = handState(s)[idx], C = CARDS[id]; if (!C) return { ok: false, msg: '카드가 없습니다.' };
  let res;
  try { res = C.run(s, tg?.k, tg?.pid); } catch (e) { res = { ok: false, msg: '지금은 쓸 수 없습니다.' }; }
  if (res && typeof res === 'object' && res.ok === false) return res;
  handState(s).splice(idx, 1);
  addLog(s, 'good', `🃏 ${C.name}: ${typeof res === 'string' ? res : res?.msg || ''}`);
  return { ok: true, msg: typeof res === 'string' ? res : res?.msg || C.name, card: C };
}
// 끌어다 놓기와 연결
if (typeof dragPlan === 'function') {
  const _dp2 = dragPlan;
  dragPlan = function (tok, tg) {
    if (tok.card == null) return _dp2(tok, tg);
    const C = CARDS[handState(S)[tok.card]]; if (!C || !tg?.k) return { ok: false, label: '카드를 놓을 곳을 고르세요' };
    if (C.on === 'kr') return tg.k === 'kr' ? { ok: true, label: `${C.icon} ${C.name} 발동`, run: () => playCard(S, tok.card, tg) } : { ok: false, label: '🇰🇷 대한민국 위에 놓으세요' };
    if (C.on === 'country') { if (tg.k === 'kr' || S.annexed?.[tg.k]) return { ok: false, label: '다른 나라 위에 놓으세요' }; return { ok: true, label: `${C.icon} ${cflag(tg.k)} ${cname(tg.k)}: ${C.name}`, run: () => playCard(S, tok.card, tg) }; }
    if (C.on === 'enemy') { const p = S.war?.theater?.provs.find(x => x.id === tg.pid); if (!p || p.owner === 'kr') return { ok: false, label: '적 지역 위에 놓으세요' }; return { ok: true, label: `${C.icon} ${p.n}: ${C.name}`, run: () => playCard(S, tok.card, tg) }; }
    return { ok: false, label: '' };
  };
}
// 대한민국 땅도 놓을 곳으로 인식
if (typeof dragTargetAt === 'function') {
  const _dt = dragTargetAt;
  dragTargetAt = function (x, y) { const t = _dt(x, y); if (t) return t; const el = document.elementFromPoint(x, y); const kr = el?.closest?.('#geo [data-c="kr"]'); return kr ? { el: kr, k: 'kr', pid: kr.dataset.p } : null; };
}
// 카드 발동 연출
{
  const _de = dragEnd;
  dragEnd = function (e) {
    const tok = drag?.tok, tg = drag?.tg, ok = drag?.plan?.ok;
    _de(e);
    if (tok?.card != null && ok && tg) { const at = tg.pid && S.war?.theater?.provs.find(p => p.id === tg.pid)?.c || mapXY(tg.k); if (at) { if (tg.k === 'kr') mapBoom(at, 'shield'); else mapFly(mapXY('kr'), at, tok.icon, { dur: 1100, trail: '#ffd86b', boom: ['airstrike', 'commando'].includes(tok.cid) ? 'big' : null }); } stampFx?.('발동', tok.name || '', 'red'); renderHand(); }
  };
}
// 손패 화면
function renderHand() {
  const stage = document.querySelector('.stage'); if (!stage || !S) return;
  let h = $('hand-bar'); if (!h) { h = document.createElement('div'); h.id = 'hand-bar'; stage.appendChild(h); }
  const H = handState(S), key = H.join(',');
  if (h.dataset.key === key) return; h.dataset.key = key;
  const n = H.length;
  h.innerHTML = `<button class="hb-toggle">🃏 손패 ${n}</button><div class="hb-lbl">🃏 손패 ${n}장<small>분기마다 5장 · 끌어서 사용</small></div><div class="hb-cards">${H.map((id, i) => { const C = CARDS[id]; const tgt = C.on === 'kr' ? '🇰🇷에' : C.on === 'enemy' ? '적 지역에' : '나라에';
    return `<div class="hb-card t-${C.on}" data-card="${i}" style="--r:${(i - (n - 1) / 2) * 6}deg;--i:${i}" title="${esc(C.desc)}"><span class="hb-ic">${C.icon}</span><b>${esc(C.name)}</b><small>${esc(C.desc)}</small><em>${tgt} 놓기</em></div>`; }).join('')}</div>`;
  h.querySelector('.hb-toggle').onclick = () => h.classList.toggle('open');
  h.querySelectorAll('[data-card]').forEach(el => el.addEventListener('pointerdown', e => { const i = +el.dataset.card, C = CARDS[H[i]]; dragStart({ card: i, cid: H[i], icon: C.icon, name: C.name }, e); if (innerWidth <= 700) setTimeout(() => h.classList.remove('open'), 0); }));
}
{ const _ra = renderAll; renderAll = function () { _ra(); try { renderHand(); } catch (e) { console.error(e); } }; }

/* ---------------- 실시간 전투: 군단 체력 막대 ---------------- */
if (typeof warOverlay === 'function') {
  const _wo = warOverlay;
  warOverlay = function (s) {
    let h = _wo(s); const T = s?.war?.theater; if (!T?.armies || typeof h !== 'string') return h;
    for (const a of T.armies) {
      const str = clamp(a.str ?? 1, 0, 1), org = clamp((a.org ?? T.kr.org ?? 60) / 100, 0, 1), col = str > 0.6 ? '#3ccf8e' : str > 0.3 ? '#ffb703' : '#e2382c';
      const bar = `<rect class="abar-bg" x="-15" y="13" width="30" height="4" rx="1"></rect><rect class="abar" x="-15" y="13" width="${(30 * str).toFixed(1)}" height="4" rx="1" fill="${col}"></rect><rect class="abar-org" x="-15" y="18" width="${(30 * org).toFixed(1)}" height="2" rx="1"></rect>${a.order === 'attack' ? '<text class="aclash" y="-15">⚔️</text>' : ''}`;
      h = h.replace(`data-army="${a.id}">`, `data-army="${a.id}">${bar}`);
    }
    return h;
  };
}
