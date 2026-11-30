/* =========================================================
 *  커지는 대한민국 · 뭉치는 세계
 *  1) 국호: 먹은 땅이 늘면 국호가 바뀜(직접 고름) — 대한민국 → 대한연방 → 대한제국 → 세계연방 …
 *     편입한 나라는 지도에서 따로 표시되지 않고 하나의 나라로, 큰 이름표 하나
 *  2) 세계 인구·경제의 절반 이상을 먹으면, 남은 나라들이 '반한 대동맹'으로 뭉침
 *     → 3분의 2를 넘으면 아예 하나의 나라(통합 저항국)로 합쳐져 대립
 *     대동맹 회원국 하나와 싸우면 모두가 참전, 통합국은 단일 국가로 지도에 표시
 * ========================================================= */
const TITLES = [
  { need: 0, names: ['대한민국'] },
  { need: 0.08, names: ['대한연방', '동아시아 연방', '대한공화국연합'] },
  { need: 0.22, names: ['대한제국', '대한 대제국', '팍스 코리아나'] },
  { need: 0.45, names: ['세계연방 대한', '지구 대한제국', '대한 세계국'] },
];
// 세계 비중: 우리 땅(본국+편입+직할 점령지)의 경제 규모 합 / 전체
function worldShare(s) {
  let mine = 0, all = 0;
  for (const k of allCountryKeys()) { const c = cinfo(k); if (!c || c.isBloc) continue; all += c.eco || 0; if (isOurs(s, k)) mine += c.eco || 0; }
  if (!allCountryKeys().includes('kr')) { const e = cinfo('kr')?.eco || 40; mine += e; all += e; }
  return clamp(mine / Math.max(1, all), 0, 1);
}
const isOurs = (s, k) => k === 'kr' || !!(s.annexed?.[k] || (s.terr?.[k] && !(typeof RULES !== 'undefined' && RULES[s.terr[k].rule]?.puppet)));
const nationName = s => s?.nation?.name || '대한민국';
function titleTier(s) { const sh = worldShare(s); let t = 0; TITLES.forEach((x, i) => { if (sh >= x.need) t = i; }); return t; }

// 국호 바꾸기 제안(단계가 오를 때 한 번)
HOOKS.postTurn.push(s => {
  s.nation = s.nation || { name: '대한민국', tier: 0 };
  const t = titleTier(s);
  if (t > (s.nation.offered ?? 0)) { s.nation.offered = t; s.nation.pendingTitle = t; addLog(s, 'good', `👑 영토가 넓어져 새 국호를 정할 수 있습니다 (${Math.round(worldShare(s) * 100)}% 세계 지배)`); }
});

/* ---------------- 뭉치는 세계 ---------------- */
function alliance(s) { return s.grand || null; }
const grandMember = (s, k) => !!s.grand?.members?.includes(k);
HOOKS.postTurn.push(s => {
  const sh = worldShare(s);
  const rest = allCountryKeys().filter(k => { const c = cinfo(k); return c && !c.isBloc && k !== 'kr' && !isOurs(s, k) && !s.world?.owner?.[k] && !(s.league?.members?.includes(k) && (s.league.legit || 0) >= 40) && !dip(s, k).alliance && !(s.heg?.sphere?.[k] != null); });
  if (!s.grand && sh >= 0.5) {
    s.grand = { name: '반한 대동맹', members: rest, formed: s.turn, unified: false, leader: rest.slice().sort((a, b) => (cinfo(b).mil + cinfo(b).eco) - (cinfo(a).mil + cinfo(a).eco))[0] };
    for (const k of rest) { relBump(s, k, -20, -12); dip(s, k).fta = false; }
    if (s.world) s.world.tension = 100;
    if (typeof addThreat === 'function') addThreat(s, 20, '반한 대동맹 결성');
    s.grandNews = 'formed';
    addLog(s, 'bad', `⚔️ 세계의 절반이 대한민국 손에 들어가자, 남은 ${rest.length}개국이 '반한 대동맹'을 맺었습니다. 맹주: ${cname(s.grand.leader)}`);
  }
  if (s.grand) {
    s.grand.members = s.grand.members.filter(k => !isOurs(s, k) && !s.world?.owner?.[k] && cinfo(k));
    // 새로 겁먹은 나라 합류
    for (const k of rest) if (!s.grand.members.includes(k) && Math.random() < 0.3) s.grand.members.push(k);
    if (!s.grand.unified && sh >= 0.67 && s.grand.members.length >= 3) {
      s.grand.unified = true; s.grand.name = '통합 저항국'; s.grandNews = 'unified';
      addLog(s, 'bad', `🌐 남은 ${s.grand.members.length}개국이 하나의 나라 '통합 저항국'으로 합쳤습니다. 이제 세계는 둘로 나뉘었습니다.`);
    }
    if (!s.grand.members.length) { addLog(s, 'good', `🏁 ${s.grand.name}이(가) 소멸했습니다.`); s.grand = null; }
  }
});
// 대동맹 회원국과 싸우면 회원 전체(강한 순 최대 8)가 참전
{
  const _wa = warAllies;
  warAllies = function (s, k, side, aggressor) {
    const r = _wa(s, k, side, aggressor);
    if (side === 'them' && grandMember(s, k)) { const extra = s.grand.members.filter(x => x !== k && !r.includes(x)).sort((a, b) => cinfo(b).mil - cinfo(a).mil).slice(0, 8); return [...r, ...extra]; }
    return r;
  };
}
// 대동맹 회원국은 반드시 반한 연합 판단
if (typeof judge === 'function') { const _j2 = judge; judge = function (s, k) { if (grandMember(s, k)) return { ..._j2(s, k), stance: 'coalition', why: `${s.grand.name} 회원국` }; return _j2(s, k); }; }

/* ---------------- 지도 표시 ---------------- */
const GRAND_COLOR = '#7a1420';
if (typeof landFill === 'function') {
  const _lf = landFill;
  landFill = function (k) {
    if (S && k !== 'kr' && isOurs(S, k)) return 'var(--kr-fill)';
    if (S?.grand && grandMember(S, k) && (mapMode === 'rel' || mapMode === 'stance')) return S.grand.unified ? GRAND_COLOR : `color-mix(in srgb, ${GRAND_COLOR} 55%, ${_lf(k)})`;
    return _lf(k);
  };
}
if (typeof updateMap === 'function') {
  const _um = updateMap;
  updateMap = function (...a) {
    const r = _um.apply(this, a); if (!S || !mapBuilt) return r;
    const nm = nationName(S);
    for (const t of mapBuilt.lbl) {
      const k = t.dataset.k;
      const ours = k !== 'kr' && isOurs(S, k);
      t.style.display = ours || (S.grand?.unified && grandMember(S, k) && k !== S.grand.leader) ? 'none' : '';
      if (k === 'kr') { t.textContent = nm; t.style.display = allCountryKeys().filter(x => x !== 'kr' && isOurs(S, x)).length >= 3 ? 'none' : ''; }
      if (S.grand?.unified && k === S.grand.leader) t.textContent = `🌐 ${S.grand.name}`;
    }
    // 편입한 나라 사이 국경선은 흐리게(하나의 나라처럼)
    for (const el of mapBuilt.land) { const k = el.dataset.c; const ours = isOurs(S, k), gu = S.grand?.unified && grandMember(S, k); el.classList.toggle('ours', ours); el.classList.toggle('grand-u', !!gu); }
    // 큰 국호 이름표: 우리 땅 중 가장 큰 나라 위에
    const svg = mapBuilt.svg; let big = svg.querySelector('.empire-lbl');
    const owned = allCountryKeys().filter(k => k !== 'kr' && isOurs(S, k) && MAP_DATA.countries?.[k]);
    if (owned.length >= 3) {
      const k = owned.sort((a, b) => (MAP_DATA.countries[b].a || 0) - (MAP_DATA.countries[a].a || 0))[0], c = MAP_DATA.countries[k].c;
      if (!big) { big = document.createElementNS('http://www.w3.org/2000/svg', 'text'); big.setAttribute('class', 'empire-lbl'); svg.querySelector('.g-lbl')?.appendChild(big); }
      big.setAttribute('x', c[0]); big.setAttribute('y', c[1]); big.textContent = nm;
    } else big?.remove();
    return r;
  };
}
// 상단 정부 이름
if (typeof renderHeader === 'function') {
  const _rh = renderHeader;
  renderHeader = function () { _rh(); if (!S) return; const nm = nationName(S); if (nm !== '대한민국') { const el = $('hdr-term'); el.textContent = el.textContent.replace('제', `${nm} 제`); } const sh = worldShare(S); if (sh > 0.05) { let b = $('hdr-share'); if (!b) { b = document.createElement('span'); b.id = 'hdr-share'; $('hdr-term').after(b); } b.textContent = `🌍 세계 ${Math.round(sh * 100)}%${S.grand ? ` · ⚔️ ${S.grand.name} ${S.grand.members.length}개국` : ''}`; } };
}

/* ---------------- 국호 고르기 · 대동맹 알림 카드 ---------------- */
function openTitleCard() {
  const t = S.nation?.pendingTitle; if (t == null) return; S.nation.pendingTitle = null;
  const names = TITLES[t].names;
  openModal(`<div class="event"><div class="ev-banner ev-good"><span class="ev-art">👑</span><span class="ev-kind">국호 제정</span></div>
    <h2>나라의 이름을 새로 정하십시오</h2><p class="lead">우리 영토가 세계의 ${Math.round(worldShare(S) * 100)}%에 이르렀습니다. 더 이상 '대한민국'만으로는 이 나라를 다 담을 수 없습니다.</p>
    <div class="ev-opts">${names.map(n => `<button class="ev-opt" data-nm="${esc(n)}"><span class="ev-lbl">👑 ${esc(n)}</span></button>`).join('')}
    <div class="lg-row"><input id="nm-own" maxlength="12" placeholder="직접 짓기"><button class="btn primary sm" id="nm-go">선포</button></div>
    <button class="ev-opt" data-nm="${esc(nationName(S))}"><span class="ev-lbl">지금 이름(${esc(nationName(S))}) 유지</span></button></div></div>`, { closable: false });
  const set = n => { S.nation.name = n.trim() || S.nation.name; addLog(S, 'good', `👑 국호를 '${S.nation.name}'(으)로 선포했습니다.`); stampFx?.('선포', S.nation.name, 'red'); saveGame(S); closeModal(); renderAll(); updateMap(); };
  document.querySelectorAll('[data-nm]').forEach(b => b.onclick = () => set(b.dataset.nm));
  $('nm-go').onclick = () => set($('nm-own').value);
}
function openGrandCard() {
  const kind = S.grandNews; S.grandNews = null; if (!S.grand) return;
  const G = S.grand, top = G.members.slice().sort((a, b) => cinfo(b).mil - cinfo(a).mil).slice(0, 10);
  openModal(`<div class="event extreme"><div class="ev-banner ev-extreme"><span class="ev-art">${kind === 'unified' ? '🌐' : '⚔️'}</span><span class="ev-kind">🚨 세계가 뭉쳤습니다</span></div>
    <h2>${kind === 'unified' ? '남은 세계가 하나의 나라가 되었습니다' : '반한 대동맹 결성'}</h2>
    <p class="lead">${kind === 'unified' ? `${G.members.length}개국이 국경을 지우고 '${esc(G.name)}'으로 합쳤습니다. 이제 세계는 ${esc(nationName(S))}과 ${esc(G.name)}, 둘뿐입니다. <b>맹주 ${esc(cname(G.leader))}를 꺾으면 ${esc(G.name)} 전체가 무너집니다 — 최종 결전.</b>` : `맹주 ${esc(cname(G.leader))}를 중심으로 ${G.members.length}개국이 군사동맹을 맺었습니다. 회원국 하나와 싸우면 동맹 전체가 참전합니다.`}</p>
    <div class="lg-flags" style="font-size:26px">${top.map(cflag).join('')}${G.members.length > 10 ? ` +${G.members.length - 10}` : ''}</div>
    <div class="modal-actions"><button class="btn primary" onclick="closeModal()">맞서 싸운다</button></div></div>`);
}
if (typeof afterQuarter === 'function') {
  const _aq4 = afterQuarter;
  afterQuarter = function (...a) {
    const r = _aq4.apply(this, a);
    if (S?.grandNews) eventQueue.push(() => openGrandCard());
    if (S?.nation?.pendingTitle != null) eventQueue.push(() => openTitleCard());
    if ((S?.grandNews || S?.nation?.pendingTitle != null) && $('modal').classList.contains('hidden')) nextEvent();
    return r;
  };
}

/* ---------------- 최종 결전: 통합 저항국의 맹주를 꺾으면 남은 세계 전체가 무너짐 ---------------- */
// 통합 저항국 회원과 싸우면 맹주는 반드시 참전
{
  const _wa2 = warAllies;
  warAllies = function (s, k, side, aggressor) {
    const r = _wa2(s, k, side, aggressor);
    if (side === 'them' && s.grand?.unified && grandMember(s, k) && k !== s.grand.leader && !r.includes(s.grand.leader)) r.push(s.grand.leader);
    return r;
  };
}
const isFinalWar = (s, w) => !!(w && s.grand?.unified && (w.k === s.grand.leader || w.enemyAllies?.includes(s.grand.leader)));
function finalVictory(s) {
  const G = s.grand; if (!G) return;
  const fallen = G.members.filter(k => cinfo(k) && !isOurs(s, k) && !s.world?.owner?.[k]);
  for (const k of fallen) {
    s.annexed[k] = true; if (s.dip?.[k]) s.dip[k].sanction = false;
    if (typeof createTerritory === 'function' && !s.terr?.[k]) createTerritory(s, k, 'direct', false);
    s.occupied = s.occupied || {}; s.occupied[k] = s.turn; s.rel[k] = 50;
  }
  // 대동맹 밖에 있던 동맹·우호국은 스스로 합류
  const joined = typeof worldRivals === 'function' ? worldRivals(s) : [];
  for (const k of joined) { s.annexed[k] = true; if (typeof createTerritory === 'function' && !s.terr?.[k]) createTerritory(s, k, 'autonomy', true); s.rel[k] = 90; }
  s.stats.debt += 15; s.approval = clamp(s.approval + 20, 0, 100); s.scoreBonus = (s.scoreBonus || 0) + 30;
  s.finalNews = { leader: G.leader, n: fallen.length, joined: joined.length, name: G.name };
  addLog(s, 'good', `🏁 최종 결전 승리! ${G.name}의 맹주 ${cname(G.leader)}이(가) 항복하며 ${fallen.length}개국이 한꺼번에 무너졌습니다.${joined.length ? ` 남은 ${joined.length}개국도 스스로 합류했습니다.` : ''}`);
  s.grand = null;
}
{
  const _ew = endWar;
  endWar = function (s, outcome) {
    const w = s.war;
    if (outcome === 'victory' && isFinalWar(s, w)) {
      const ui = s.uiPeace; s.uiPeace = false; w.goal = 'annex';
      try { _ew(s, outcome); } finally { s.uiPeace = ui; }
      finalVictory(s);
      if (typeof document !== 'undefined') setTimeout(() => { if (S?.finalNews && $('modal').classList.contains('hidden')) openFinalCard(); }, 700);
      return;
    }
    return _ew(s, outcome);
  };
}
function openFinalCard() {
  const F = S.finalNews; S.finalNews = null; if (!F) return;
  openModal(`<div class="event extreme"><div class="ev-banner ev-good"><span class="ev-art">🏁</span><span class="ev-kind">최종 결전</span></div>
    <h2>${esc(F.name)}이(가) 무너졌습니다</h2>
    <p class="lead">맹주 ${cflag(F.leader)} ${esc(cname(F.leader))}이(가) 항복하자 ${F.n}개국이 한꺼번에 무너졌습니다.${F.joined ? ` 끝까지 중립을 지키던 ${F.joined}개국도 스스로 ${esc(nationName(S))}에 합류했습니다.` : ''}</p>
    <p class="lead">이제 세계에 ${esc(nationName(S))}에 맞설 나라는 없습니다.</p>
    <div class="modal-actions"><button class="btn primary" onclick="finalToEnding()">천하를 손에 넣다</button></div></div>`, { closable: false });
  stampFx('통일', nationName(S), 'red');
}
if (typeof afterQuarter === 'function') {
  const _aq5 = afterQuarter;
  afterQuarter = function (...a) {
    const r = _aq5.apply(this, a);
    if (S?.finalNews) { eventQueue.unshift(() => openFinalCard()); if ($('modal').classList.contains('hidden')) nextEvent(); }
    return r;
  };
}
function finalToEnding() {
  closeModal();
  if (typeof VICTORIES === 'undefined') return;
  const V = vicState(S), v = VICTORIES.find(x => x.id === 'conquest');
  if (!v || V.won.some(w => w.id === 'conquest') || !v.done(S)) return;
  const sc = typeof finalScore === 'function' ? finalScore(S) : null;
  V.won.push({ id: 'conquest', turn: S.turn, grade: sc?.grade }); V.pending = 'conquest';
  addLog(S, 'good', `🏆 엔딩 달성: ${v.icon} ${v.name} — ${v.title}`);
  setTimeout(() => openVictoryCard(), 400);
}
