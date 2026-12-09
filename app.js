let selId = 'oct', yrF = 'ALL', chartIdx = 1;
const $ = id => document.getElementById(id);
const mk = (t, c, txt) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (txt !== undefined) e.textContent = txt;
  return e;
};

const LOGOS = {
  FED: { bg: '#064e3b', fg: '#34d399', txt: 'FR', ring: '#34d399' },
  POLY: { bg: '#1d4ed8', fg: '#ffffff', txt: 'P', ring: '#60a5fa' },
  KALSHI: { bg: '#047857', fg: '#ffffff', txt: 'K', ring: '#34d399' },
  'BTC-USD': { bg: '#f7931a', fg: '#ffffff', txt: '₿' },
  'ETH-USD': { bg: '#627eea', fg: '#ffffff', txt: 'Ξ' },
  SPY: { bg: '#b91c1c', fg: '#ffffff', txt: '500' },
  QQQ: { bg: '#0369a1', fg: '#ffffff', txt: 'Q' },
  '^TNX': { bg: '#334155', fg: '#f8fafc', txt: '10Y' },
  'DX-Y.NYB': { bg: '#15803d', fg: '#ffffff', txt: '$' },
  'GC=F': { bg: '#d97706', fg: '#ffffff', txt: 'Au' },
  '^VIX': { bg: '#7e22ce', fg: '#ffffff', txt: 'VIX' }
};

function makeLogo(key, lg) {
  const cfg = LOGOS[key] || { bg: '#334155', fg: '#fff', txt: '•' };
  const sz = lg ? 28 : 20;
  const el = document.createElement('span');
  el.textContent = cfg.txt;
  el.style.cssText = [
    'display:inline-flex',
    'align-items:center',
    'justify-content:center',
    'width:' + sz + 'px',
    'height:' + sz + 'px',
    'border-radius:50%',
    'background:' + cfg.bg,
    'color:' + cfg.fg,
    'font-weight:800',
    'flex-shrink:0',
    'user-select:none',
    'box-sizing:border-box',
    'font-size:' + (cfg.txt.length >= 3 ? '9px' : (cfg.txt.length === 2 ? '11px' : '13px')),
    cfg.ring ? ('border:1.5px solid ' + cfg.ring) : 'border:1px solid rgba(255,255,255,0.15)'
  ].join(';');
  return el;
}

function setTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  localStorage.setItem('fomc_theme', t);
  if ($('tbtn')) $('tbtn').textContent = t === 'dark' ? 'Light Mode' : 'Dark Mode';
}
function toggleTheme() {
  setTheme((document.documentElement.getAttribute('data-theme') || 'dark') === 'dark' ? 'light' : 'dark');
}
setTheme(localStorage.getItem('fomc_theme') || 'dark');

function tickCd() {
  const targets = [
    { l: 'Dec 9 Decision', iso: '2026-12-09T14:00:00-05:00' },
    { l: "Jan 27 '27 Decision", iso: '2027-01-27T14:00:00-05:00' }
  ];
  const now = Date.now(), nxt = targets.find(x => new Date(x.iso).getTime() > now);
  if (!nxt || !$('cd-pill')) return;
  const diff = Math.max(0, new Date(nxt.iso).getTime() - now);
  const d = Math.floor(diff / 86400000), h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000), s = Math.floor((diff % 60000) / 1000);
  const p = n => String(n).padStart(2, '0');
  $('cd-pill').textContent = '⏱ ' + nxt.l + ': ' + (d > 0 ? d + 'd ' : '') + p(h) + 'h ' + p(m) + 'm ' + p(s) + 's';
}
tickCd();
setInterval(tickCd, 1000);

function setFilter(f) {
  yrF = f;
  ['ALL', 'FY26', 'FY27'].forEach(k => { if ($('f-' + k)) $('f-' + k).classList.toggle('active', k === f); });
  renderStrip();
}
function selectMeeting(id) { selId = id; renderStrip(); renderSel(); }

function renderStrip() {
  const st = $('year-strip'), br = $('bar-markers');
  if (!st || !br) return;
  st.innerHTML = ''; br.innerHTML = '';
  MEETINGS.forEach(m => {
    const dim = (yrF !== 'ALL' && m.fy !== yrF), sel = (m.id === selId);
    const ch = mk('div', 'chip' + (sel ? ' sel' : '') + (dim ? ' dim' : ''));
    ch.onclick = () => selectMeeting(m.id);
    const r1 = mk('div', '', m.short + ' · ' + m.fy); r1.style.cssText = 'font-size:11px;color:var(--mut);font-weight:700';
    const r2 = mk('div', '', m.score.toFixed(1)); r2.style.cssText = 'font-size:18px;font-weight:800;margin:4px 0';
    const r3 = mk('div', '', m.rate); r3.style.cssText = 'font-size:11px;color:var(--sub)';
    ch.append(r1, r2, r3); st.appendChild(ch);
    if (!dim) {
      const d = mk('div', 'mk' + (sel ? ' sel' : ''));
      d.style.left = ((m.score - 1) / 9 * 100) + '%'; d.onclick = () => selectMeeting(m.id);
      d.append(mk('div', 'mkl', m.short + ' · ' + m.score.toFixed(1)), mk('div', 'mkd'));
      br.appendChild(d);
    }
  });
  const ds = window._decScore || 8.6, dr = window._decRate || '4.00–4.25% (Est)', dDim = (yrF !== 'ALL' && yrF !== 'FY27');
  const dc = mk('div', 'chip live' + (dDim ? ' dim' : ''));
  const dr1 = mk('div', '', "Dec '26 · FY27"); dr1.style.cssText = 'font-size:11px;color:var(--hk);font-weight:700';
  const dr2 = mk('div', '', ds.toFixed(1)); dr2.style.cssText = 'font-size:18px;font-weight:800;color:var(--hk);margin:4px 0';
  const dr3 = mk('div', '', dr); dr3.style.cssText = 'font-size:11px;color:var(--sub)';
  dc.append(dr1, dr2, dr3); st.appendChild(dc);
  if (!dDim) {
    const dm = mk('div', 'mk mk-live'); dm.style.left = ((ds - 1) / 9 * 100) + '%';
    dm.append(mk('div', 'mkl', "Dec '26 · " + ds.toFixed(1)), mk('div', 'mkd'));
    br.appendChild(dm);
  }
}

function renderSel() {
  const m = MEETINGS.find(x => x.id === selId) || MEETINGS[MEETINGS.length - 1];
  $('sel-title').textContent = 'COMPARE · ' + m.date.toUpperCase() + ' (' + m.fy + ')';
  $('sel-score').textContent = m.score.toFixed(1) + ' / 10 · ' + m.rate;
  $('sel-badge').className = 'badge ' + m.tone; $('sel-badge').textContent = m.badge;
  $('sel-sum').textContent = m.summary; $('th-sel').textContent = m.date + ' (' + m.rate + ')';
  [['rate_action','l-rate'],['vote_unity','l-vote'],['future_cuts','l-cuts'],['hike_risk','l-hike'],['inflation_view','l-inf'],['balance_sheet','l-bs']].forEach(([k, id]) => {
    const f = m.factors[k], td = $(id); td.innerHTML = '';
    const p = mk('p', '', f[2]); p.style.margin = '6px 0 0';
    td.append(mk('span', 'badge ' + f[1], f[0]), p);
  });
}

function setF(id, it) {
  if (!it) return;
  const td = $(id); td.innerHTML = '';
  const p = mk('p', '', it.text); p.style.margin = '6px 0 0';
  td.append(mk('span', 'badge ' + it.tone, it.badge), p);
}

function barColor(lbl) {
  const s = lbl.toLowerCase();
  if (s.includes('increase') || s.includes('hike') || s.includes('>')) return 'var(--hk)';
  if (s.includes('decrease') || s.includes('cut') || s.includes('<')) return 'var(--dv)';
  return 'var(--nt)';
}

function renderChart(box, list, emptyMsg) {
  box.innerHTML = '';
  if (!list || !list.length) { box.textContent = emptyMsg; return; }
  const tabs = mk('div', 'mtabs');
  list.slice(0, 3).forEach((ev, i) => {
    const t = mk('button', 'mtab' + (i === Math.min(chartIdx, list.length - 1) ? ' act' : ''), ev.event);
    t.onclick = () => { chartIdx = i; if (window._d) { renderChart($('odds'), window._d.fomc_odds, 'No Polymarket data.'); renderChart($('kalshi'), window._d.kalshi_odds, 'No Kalshi data.'); } };
    tabs.appendChild(t);
  });
  box.appendChild(tabs);
  const ev = list[Math.min(chartIdx, list.length - 1)];
  const grid = mk('div', 'cgrid');
  ev.outcomes.slice(0, 5).forEach(o => {
    const row = mk('div', 'crow'), lbl = mk('div', 'clbl', o.outcome); lbl.title = o.outcome;
    const wrap = mk('div', 'cbarw'), bar = mk('div', 'cbar');
    bar.style.width = Math.min(82, Math.max(1.5, o.probability_pct * 0.82)) + '%';
    bar.style.background = barColor(o.outcome);
    wrap.append(bar, mk('span', 'cval', o.probability_pct.toFixed(1) + '%'));
    row.append(lbl, wrap); grid.appendChild(row);
  });
  const axis = mk('div', 'caxis');
  ['0%','25%','50%','75%','100%'].forEach(k => axis.appendChild(mk('span', '', k)));
  box.append(grid, axis);
}

function renderMarkets(list) {
  const box = $('mkt-grid'); box.innerHTML = '';
  (list || []).forEach(m => {
    const c = mk('div', 'acard'), top = mk('div', 'atop'), left = mk('div', 'icrow');
    left.append(makeLogo(m.sym, false), mk('span', 'acat', m.cat));
    const cls = m.chg_pct > 0.02 ? 'up' : (m.chg_pct < -0.02 ? 'dn' : 'flat');
    const sign = m.chg_pct > 0 ? '+' : '';
    top.append(left, mk('span', 'achg ' + cls, sign + m.chg_pct.toFixed(2) + '%'));
    const nm = mk('div', 'aname', m.name + ' (' + m.sym.replace('-USD','').replace('^','').replace('=F','') + ')');
    const bs = mk('div', 'abias', 'FOMC Impact: ' + m.bias);
    c.append(top, mk('div', 'aprice', m.price), nm, bs);
    box.appendChild(c);
  });
}

async function sync() {
  try {
    const r = await fetch('/api/fomc');
    const d = await r.json();
    window._d = d;
    $('st').textContent = d.error ? 'Error: ' + d.error : 'Live · Synced ' + (d.updated_at_utc ? new Date(d.updated_at_utc).toLocaleTimeString() : 'now');
    const dec = d.dec_meeting;
    if (dec) {
      window._decScore = dec.score; window._decRate = dec.is_official ? 'Official' : '4.00–4.25% (Est)';
      $('d-st').textContent = 'DEC 8–9, 2026 (FY27) · ' + dec.status.toUpperCase();
      $('d-sc').textContent = dec.score.toFixed(1) + ' / 10'; $('d-bg').textContent = dec.label; $('d-sm').textContent = dec.summary;
      setF('f-rate', dec.factors.rate_action); setF('f-vote', dec.factors.vote_unity);
      setF('f-cuts', dec.factors.future_cuts); setF('f-hike', dec.factors.hike_risk);
      setF('f-inf', dec.factors.inflation_view); setF('f-bs', dec.factors.balance_sheet);
      renderStrip();
    }
    renderMarkets(d.markets);
    renderChart($('odds'), d.fomc_odds, 'No Polymarket data.');
    renderChart($('kalshi'), d.kalshi_odds, 'No Kalshi data.');
    const rEl = $('rss'); rEl.innerHTML = '';
    (d.fed_releases || []).slice(0, 6).forEach(x => {
      const row = mk('div', 'orow'), a = mk('a', '', x.title); a.href = x.link; a.target = '_blank';
      const dt = mk('span', '', x.published.slice(0, 16)); dt.style.cssText = 'color:var(--mut);font-size:11px;margin-left:8px;white-space:nowrap';
      row.append(a, dt); rEl.appendChild(row);
    });
  } catch (e) { $('st').textContent = 'Disconnected'; }
}

$('hdr-logo').append(makeLogo('FED', true));
$('poly-logo').append(makeLogo('POLY', false));
$('kalshi-logo').append(makeLogo('KALSHI', false));
$('fed-logo').append(makeLogo('FED', false));
renderStrip(); renderSel(); sync(); setInterval(sync, 5000);
