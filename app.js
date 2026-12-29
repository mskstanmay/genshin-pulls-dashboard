(async function () {
"use strict";
const $ = id => document.getElementById(id);

/* ---------- who's looking? ----------
 * The page is read-only until GitHub confirms a token that belongs to the repo's owner. Visitors see
 * the published data: data.js, plus `shared` in hoyolab.js (what the owner's Sync button last sent).
 * Open the page with ?owner to get the Unlock button. */
const REPO = "mskstanmay/genshin-pulls-dashboard", WORKFLOW = "sync.yml", TOKEN_KEY = "astrolabe-gh-token", OWNER_KEY = "astrolabe-owner";
const github = (path, token, options = {}) => fetch(`https://api.github.com${path}`, {
  cache: "no-store", ...options, headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } });
async function checkToken(token) {                       /* "ok", "bad" or "offline" */
  try {
    const r = await github("/user", token, { signal: AbortSignal.timeout(8000) });
    if (r.status === 401) return "bad";
    if (!r.ok) return "offline";
    return (await r.json()).login.toLowerCase() === REPO.split("/")[0].toLowerCase() ? "ok" : "bad";
  } catch { return "offline"; }
}
const savedToken = localStorage.getItem(TOKEN_KEY);
const tokenState = savedToken ? await checkToken(savedToken) : "none";
const LOCKED = tokenState !== "ok";
if (tokenState === "bad") localStorage.removeItem(TOKEN_KEY);
if (tokenState === "ok" || new URLSearchParams(location.search).has("owner")) localStorage.setItem(OWNER_KEY, "1");
document.body.classList.toggle("locked", LOCKED);

const KEY = "wishing-astrolabe-v1";
const COST = 160, HARD = 90, SOFT = 74, WIN = 0.55;
const L = window.LEDGER;
const chars = window.CHARACTERS;
const byName = Object.fromEntries(chars.map(c => [c.name, c]));
const ALL_BANNERS = window.BANNERS.map((b, i, all) => ({
  ...b, end: Date.parse(b.endsAt), start: i ? Date.parse(all[i - 1].endsAt) : null
}));
const banners = ALL_BANNERS.filter(b => Date.now() < b.end);
const targets = new Set(banners.flatMap(b => b.five));
/* portraits live at images/icon/<slug>.webp and images/card/<slug>.webp, e.g. "Hu Tao" -> hu-tao */
const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const art = name => byName[name] && byName[name].art !== false ? { icon: `images/icon/${slug(name)}.webp`, ...(byName[name].card === false ? {} : { card: `images/card/${slug(name)}.webp` }) } : {};
/* portrait if we have one, otherwise the first letter */
const face = name => art(name).icon ? `<img src="${art(name).icon}" alt="" loading="lazy">` : esc(String(name)[0]);
const fmt = n => Math.round(n).toLocaleString("en-US");
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- saved state ---------- */
const INCOME = { commissions: 60, self: 0, welkin: false, abyss: { 9: 9, 10: 9, 11: 0, 12: 0 }, theater: { mode: "Easy", acts: 3, arcana: 0 }, shop: 5 };
const defaults = { manual: [], wmanual: [], banner: "character", primogems: 0, fates: 0, resourcesAt: null, target: "", owned: {}, income: INCOME, claimed: {}, plan: {}, extras: [], affix: {} };
/* the owner's own saved data; visitors (and the owner on a new device) start from what was published */
const shared = window.HOYOLAB?.shared || null;
let stored = null;
if (!LOCKED) try { stored = JSON.parse(localStorage.getItem(KEY)); } catch (e) { console.warn("Saved data unreadable", e); }
let S = { ...defaults, ...(stored || shared) };
S.income = { ...INCOME, ...S.income };
/* older saves stored Abyss/Theater as plain numbers and ticked cycles in `claimed` */
if (typeof S.income.abyss !== "object") S.income.abyss = { ...INCOME.abyss };
if (typeof S.income.theater !== "object") S.income.theater = { ...INCOME.theater };
delete S.income.other;
for (const k of Object.keys(S.claimed)) if (/^(abyss|theater):/.test(k)) { S.plan[k] = "done"; delete S.claimed[k]; }
const save = () => { if (!LOCKED) localStorage.setItem(KEY, JSON.stringify(S)); };

/* a newer balance (from a screenshot, or published from another device) overrides what was typed earlier */
for (const r of [L.resources, shared && { ...shared, at: shared.resourcesAt }]) {
  if (r?.at && (!S.resourcesAt || Date.parse(r.at) > Date.parse(S.resourcesAt))) {
    S.primogems = r.primogems; S.fates = r.fates; S.resourcesAt = r.at; save();
  }
}

/* ---------- pity maths ---------- */
const rate = n => n >= HARD ? 1 : n >= SOFT ? Math.min(1, 0.006 + 0.06 * (n - SOFT + 1)) : 0.006;

/* manual entries made after the last screenshot sync still count */
const liveManual = () => S.manual.filter(e => !L.syncedAt || Date.parse(e.at) > Date.parse(L.syncedAt));

function compute() {
  let { pity, pity4, guaranteed } = L.baseline;
  const history = [], fives = [];
  const pull = (p, source) => {
    pity++; pity4++;
    const item = { ...p, source };
    if (p.rarity === 5) {
      item.atPity = pity; item.wasGuaranteed = guaranteed;
      fives.push(item); pity = 0; guaranteed = !p.featured;
    } else if (p.rarity === 4) pity4 = 0;
    history.push(item);
  };
  L.pulls.forEach(p => pull(p, "screenshot"));
  liveManual().forEach(e => {
    if (e.kind === "set") { ({ pity, pity4, guaranteed } = e); return; }
    if (e.kind === "five") {
      /* fill the gap so the 5-star lands on the stated pity */
      for (let i = pity; i < e.pity - 1; i++) pull({ rarity: 3, time: e.at }, "manual");
      pity = e.pity - 1;
      pull({ rarity: 5, name: e.name, featured: e.featured, time: e.at }, "manual");
      return;
    }
    for (let i = 0; i < e.count; i++) pull({ rarity: e.rarity, time: e.at }, "manual");
  });
  return { pity, pity4, guaranteed, history, fives };
}

/* ---------- weapon banner (Epitomized Invocation) ----------
 * community-measured: 0.7% base, soft pity from about pull 63 (+7 points a pull), hard pity 80.
 * fate: Fate Points (0 or 1). A 5★ that isn't the Epitomized Path weapon sets it to 1, making the next 5★ that weapon. */
const W_HARD = 80, W_SOFT = 63;
const wRate = n => n >= W_HARD ? 1 : n >= W_SOFT ? Math.min(1, 0.007 + 0.07 * (n - W_SOFT + 1)) : 0.007;
const WL = L.weapon || { syncedAt: null, baseline: { pity: 0, pity4: 0, fate: 0 }, pulls: [] };
const liveWManual = () => S.wmanual.filter(e => !WL.syncedAt || Date.parse(e.at) > Date.parse(WL.syncedAt));
function computeW() {
  let { pity, pity4, fate } = WL.baseline;
  const history = [], fives = [];
  const pull = (p, source) => {
    pity++; pity4++;
    const item = { ...p, source };
    if (p.rarity === 5) {
      item.atPity = pity; item.hadFate = fate;
      fives.push(item); pity = 0; fate = p.chosen ? 0 : 1;
    } else if (p.rarity === 4) pity4 = 0;
    history.push(item);
  };
  WL.pulls.forEach(p => pull(p, "screenshot"));
  liveWManual().forEach(e => {
    if (e.kind === "set") { ({ pity, pity4, fate } = e); return; }
    if (e.kind === "five") {
      for (let i = pity; i < e.pity - 1; i++) pull({ rarity: 3, time: e.at }, "manual");
      pull({ rarity: 5, name: e.name, chosen: e.chosen, time: e.at }, "manual");
      return;
    }
    for (let i = 0; i < e.count; i++) pull({ rarity: e.rarity, time: e.at }, "manual");
  });
  const partial = !!WL.baseline.partial && !fives.length && !liveWManual().some(e => e.kind === "set");
  return { pity, pity4, fate, history, fives, partial };
}

/* cumulative chance of the featured character after k pulls */
function featuredCurve(pity, guaranteed) {
  let states = new Map([[`${Math.min(pity, 89)},${guaranteed ? 1 : 0}`, 1]]);
  let done = 0;
  const curve = [0];
  for (let k = 1; k <= 180 && done < 1 - 1e-9; k++) {
    const next = new Map();
    const add = (key, v) => next.set(key, (next.get(key) || 0) + v);
    for (const [key, prob] of states) {
      const [p, g] = key.split(",").map(Number);
      const r = rate(p + 1);
      if (g) done += prob * r;
      else { done += prob * r * WIN; add("0,1", prob * r * (1 - WIN)); }
      if (r < 1) add(`${p + 1},${g}`, prob * (1 - r));
    }
    states = next;
    curve.push(Math.min(1, done));
  }
  curve[curve.length - 1] = 1;
  return curve;
}

/* ---------- income & resets (Asia server: UTC+8, daily reset 04:00 server time) ---------- */
const HOUR = 3600e3, DAY = 24 * HOUR, OFFSET = 8 * HOUR, RESET = 4 * HOUR;
const gameDay = t => Math.floor((t + OFFSET - RESET) / DAY);          /* day number, rolls over at reset */
const gameDate = t => new Date(t + OFFSET - RESET);                    /* read with getUTC* */
const resetAt = (y, m, d) => Date.UTC(y, m, d) - OFFSET + RESET;       /* that day's 04:00 server time */
/* monthly cycles: Abyss resets on the 16th, Theater and the shop on the 1st */
const MONTHLY = { abyss: 16, theater: 1, shop: 1 };
const monthKey = t => new Date(t + OFFSET).toISOString().slice(0, 7);    /* server month a reset falls in */
/* the cycle running now, then every one that starts by `to` */
function cycles(kind, to) {
  const day = MONTHLY[kind], now = Date.now(), g = gameDate(now);
  const y = g.getUTCFullYear(), m0 = g.getUTCMonth() - (g.getUTCDate() < day ? 1 : 0);
  const list = [];
  for (let m = m0; ; m++) {
    const start = resetAt(y, m, day), end = resetAt(y, m + 1, day);
    if (list.length && start > to) return list;
    const key = kind + ":" + monthKey(start);
    list.push({ kind, key, start, end, current: start <= now, state: S.plan[key] || "will" });
  }
}
const ABYSS_STEPS = [[3, 50], [6, 50], [9, 100]];                       /* stars on a floor -> primogems */
const floorValue = stars => ABYSS_STEPS.filter(([n]) => stars >= n).reduce((a, [, p]) => a + p, 0);
const ACT_PRIMOS = [60, 60, 100, 60, 60, 100, 60, 120, 60, 120];          /* Theater acts 1-10 */
const THEATER_MODES = { Easy: 3, Normal: 6, Hard: 8, Visionary: 10, Lunar: 10 };
const abyssValue = () => Object.values(S.income.abyss).reduce((a, st) => a + floorValue(st), 0);
const theaterValue = () => {
  const t = S.income.theater, acts = Math.min(t.acts, THEATER_MODES[t.mode]);
  return ACT_PRIMOS.slice(0, acts).reduce((a, b) => a + b, 0) + (t.mode === "Lunar" ? t.arcana * 100 : 0);
};
const cycleValue = kind => kind === "abyss" ? abyssValue() : kind === "theater" ? theaterValue() : S.income.shop;
/* what one kind adds by `to`: every cycle you still plan to do (not done, not skipped) */
const fromCycles = (kind, to) => to <= Date.now() ? 0 : cycles(kind, to).filter(c => c.state === "will").length * cycleValue(kind);
const dailyKey = t => "daily:" + gameDay(t);
const claimedToday = () => !!S.claimed[dailyKey(Date.now())];

/* primogems earned from now until time `to` */
function incomeUntil(to) {
  const now = Date.now(), inc = S.income;
  if (to <= now) return 0;
  const days = gameDay(to) - gameDay(now) + (claimedToday() ? 0 : 1);
  const extras = S.extras.filter(e => e.day >= gameDay(now) && e.day <= gameDay(to)).reduce((a, e) => a + e.amount, 0);
  return days * (inc.commissions + inc.self + (inc.welkin ? 90 : 0)) + fromCycles("abyss", to) + fromCycles("theater", to) + extras;
}
/* a yyyy-mm-dd date (server calendar) as a game-day number, and back */
const dayOf = str => Math.floor(Date.parse(str) / DAY);
const dayStr = day => new Date(day * DAY).toISOString().slice(0, 10);
const avgDaily = () => S.income.commissions + S.income.self + (S.income.welkin ? 90 : 0) + (abyssValue() + theaterValue()) / 30.4;
const wishesAt = to => S.fates + fromCycles("shop", to) + Math.floor((S.primogems + incomeUntil(to)) / COST);
/* first daily reset by which you'd have `pulls` wishes */
function whenSaved(pulls) {
  if (wishesAt(Date.now()) >= pulls) return Date.now();
  const first = (gameDay(Date.now()) + 1) * DAY - OFFSET + RESET; /* next daily reset */
  for (let i = 0; i < 1500; i++) {
    const t = first + i * DAY;
    if (wishesAt(t) >= pulls) return t;
  }
  return null;
}
const dateText = t => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: new Date(t).getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
function countdown(t) {
  const ms = t - Date.now();
  if (ms <= 0) return "now";
  const d = Math.floor(ms / DAY), h = Math.floor(ms % DAY / HOUR), m = Math.floor(ms % HOUR / 60e3);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

/* ---------- pity strip: one slot per pull since the last 5★, coloured by rarity ---------- */
let stripIntro = true;
function renderStrip({ pity, history, hard, soft }) {
  const last = history.map(p => p.rarity).lastIndexOf(5);
  const since = pity ? history.slice(last + 1).slice(-pity) : [];
  const unknown = Math.max(0, pity - since.length);       /* pulls from before the stored history */
  let cells = "";
  for (let i = 0; i < hard; i++) {
    const p = i >= unknown && i < pity ? since[i - unknown] : null;
    const cls = i < unknown ? "unk" : p ? "r" + p.rarity : i === pity ? "next" : "";
    const title = i < unknown ? `Pull ${i + 1}: before your stored history` : p ? `Pull ${i + 1}: ${p.name || "3★ item"}` : i === pity ? `Pull ${i + 1}: your next pull` : `Pull ${i + 1}`;
    cells += `<i class="${cls}${i >= soft - 1 ? " soft" : ""}" style="--i:${i}" title="${esc(title)}"></i>`;
  }
  const el = $("strip");
  el.style.setProperty("--n", hard);
  el.classList.toggle("intro", stripIntro); stripIntro = false;
  el.innerHTML = cells;
  $("legendUnk").hidden = !unknown;
  el.setAttribute("aria-label", `Pity ${pity} of ${hard}. Soft pity starts at pull ${soft}.`);
  $("scale").style.setProperty("--n", hard);
  $("scale").innerHTML = `<span>1</span><span class="s-soft" style="grid-column:${soft} / span ${hard - soft}">${soft} soft pity</span><span style="grid-column:${hard}">${hard}</span>`;
}

/* ---------- charts ---------- */
const tip = $("tip");
function lineChart(el, values, { first, label, markers = [], done = 0 }) {
  /* drawn at the box's real width so labels stay readable on phones */
  const W = Math.round(Math.min(960, Math.max(300, el.clientWidth || 960))), H = W < 600 ? 220 : 260, m = { l: 46, r: 16, t: 22, b: 32 };
  const n = values.length, last = first + n - 1;
  const x = i => m.l + (n === 1 ? 0 : i / (n - 1)) * (W - m.l - m.r);
  const y = v => m.t + (1 - v) * (H - m.t - m.b);
  const path = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  let grid = "";
  [0, .25, .5, .75, 1].forEach(v => grid += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${v * 100}%</text>`);
  const step = (n > 120 ? 30 : n > 50 ? 15 : n > 20 ? 5 : 1) * (W < 600 ? 2 : 1);
  for (let k = Math.ceil(first / step) * step; k <= last; k += step) grid += `<text x="${x(k - first)}" y="${H - 10}" text-anchor="middle">${k}</text>`;
  const marks = markers.filter(k => k.at >= first && k.at <= last).map(k => {
    const i = k.at - first, px = x(i), anchor = px > W * .75 ? "end" : px < W * .2 ? "start" : "middle";
    return `<line x1="${px}" x2="${px}" y1="${m.t}" y2="${H - m.b}" class="mk"/><circle class="mkd" cx="${px}" cy="${y(values[i])}" r="6"/><text class="hl" x="${px}" y="13" text-anchor="${anchor}">${esc(k.text)}</text>`;
  }).join("");
  /* shaded block for pulls already made */
  const past = done ? `<rect x="${m.l}" y="${m.t}" width="${x(done - first) - m.l}" height="${H - m.t - m.b}" class="past"/><text class="hl" x="${(m.l + x(done - first)) / 2}" y="${m.t + (H - m.t - m.b) / 2}" text-anchor="middle">${done > 20 ? done + " pulls done" : ""}</text>` : "";
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label(last, values[n - 1]))}">${grid}${past}
    <path class="area" d="${path}L${x(n - 1)} ${y(0)}L${x(0)} ${y(0)}Z"/>
    <path class="line" d="${path}"/>${marks}
    <line class="cross" y1="${m.t}" y2="${H - m.b}" opacity="0"/></svg>`;
  const svg = el.firstElementChild, cross = svg.querySelector(".cross");
  svg.onpointerdown = svg.onpointermove = ev => {
    const box = svg.getBoundingClientRect();
    const sx = (ev.clientX - box.left) / box.width * W;
    const i = Math.max(0, Math.min(n - 1, Math.round((sx - m.l) / (W - m.l - m.r) * (n - 1))));
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("opacity", ".5");
    tip.textContent = label(first + i, values[i]); tip.hidden = false;
    tip.style.left = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 8) + "px";
    tip.style.top = (ev.clientY - 36) + "px";
  };
  /* a finger "leaves" as soon as it lifts, so on touch the tip stays until the next tap elsewhere */
  svg.onpointerleave = ev => { if (ev.pointerType === "mouse") hideTip(); };
}
function hideTip() { tip.hidden = true; document.querySelectorAll(".chart .cross").forEach(c => c.setAttribute("opacity", "0")); }
document.addEventListener("pointerdown", e => { if (!e.target.closest(".chart svg")) hideTip(); });
const pct = v => v >= .9995 ? "100%" : (v * 100).toFixed(v < .1 ? 1 : 0) + "%";

/* ---------- hero: the pity of whichever banner is picked ---------- */
function renderHero(h) {
  document.querySelectorAll("#heroTabs button").forEach(b => b.setAttribute("aria-pressed", b.dataset.banner === S.banner));
  renderStrip(h);
  $("pityNum").textContent = h.pity + (h.partial ? "+" : "");
  $("zone").textContent = h.pity >= h.soft - 1 ? "You're in soft pity: each pull is far likelier to be a 5★." : "";
  $("toHard").textContent = h.hard - h.pity;
  $("toSoft").textContent = h.pity >= h.soft - 1 ? "Now" : h.soft - h.pity;
  $("nextRate").textContent = pct(h.rate(h.pity + 1));
  $("to4").textContent = Math.max(1, 10 - h.pity4);
  $("guarantee").className = "status" + (h.sure ? " sure" : "");
  $("guarantee").innerHTML = h.status;
  $("banked").innerHTML = `You have <b>${fmt(h.pity * COST)}</b> primogems' worth of pulls banked toward your next 5★${S.banner === "weapon" ? " weapon" : ""}. They stay when the banner changes.`;
}
$("heroTabs").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  S.banner = b.dataset.banner; save(); render();
};

/* ---------- weapon banner section ---------- */
function renderWeapon(w) {
  $("wTotal").textContent = w.history.length;
  $("wFives").textContent = w.fives.length;
  $("wAvg").textContent = w.fives.length ? Math.round(w.fives.reduce((a, f) => a + f.atPity, 0) / w.fives.length) : "–";
  $("wChosen").textContent = w.fives.length ? `${w.fives.filter(f => f.chosen).length}/${w.fives.length}` : "–";
  $("wFiveList").innerHTML = w.fives.length
    ? [...w.fives].reverse().map(f => `<div class="five"><b>${esc(f.name)}</b><div class="track"><i style="width:${f.atPity / W_HARD * 100}%"></i></div><span>pity ${f.atPity}, ${f.chosen ? (f.hadFate ? "Fate Point" : "chosen weapon") : "not the chosen one"}</span></div>`).join("")
    : `<p class="empty">No 5★ weapon recorded yet.${LOCKED ? "" : " Log pulls above, or send Claude a Weapon Event Wish screenshot."}</p>`;
  $("wRows").innerHTML = w.history.length
    ? [...w.history].reverse().map(p => `<tr class="r${p.rarity}"><td>${esc(p.source === "manual" ? new Date(p.time).toLocaleString() : p.time || "")}</td><td>${esc(p.name || (p.rarity === 3 ? "3★ item" : p.rarity + "★"))}</td><td>${"★".repeat(p.rarity)}</td><td>${p.source}</td></tr>`).join("")
    : `<tr><td colspan="4">Nothing logged yet.</td></tr>`;
  $("wNames").innerHTML = [...new Set(w.fives.map(f => f.name))].map(n => `<option value="${esc(n)}">`).join("");
  $("wUndo").disabled = !liveWManual().length;
  $("wFivePity").min = w.pity + 1;
}

/* ---------- render ---------- */
function render() {
  const st = compute();
  const { pity, pity4, guaranteed, history, fives } = st;

  /* until older history or a manual pity is entered, the count is only a lower bound */
  const partial = L.baseline.partial && !fives.length && !liveManual().some(e => e.kind === "set");
  const w = computeW();
  renderHero(S.banner === "weapon"
    ? { ...w, hard: W_HARD, soft: W_SOFT, rate: wRate, sure: w.fate === 1,
        status: w.fate ? "<b>Your next 5★ is your chosen weapon</b>You have a Fate Point, so the next 5★ is the weapon you set with Epitomized Path."
          : w.partial && !w.history.length ? LOCKED ? "<b>Weapon pity not set yet</b>No weapon pulls have been recorded." : "<b>Weapon pity not set yet</b>Send Claude a Weapon Event Wish screenshot, or set it under <a href=\"#weaponPanel\">Weapon banner</a>."
          : w.partial ? "<b>Older weapon history needed</b>Your weapon pity is at least this high. Whether you hold a Fate Point depends on your last 5★ weapon."
          : `<b>No Fate Point yet</b>The next 5★ is one of the two featured weapons 75% of the time, so your chosen one about 37.5%. Miss it and the one after is guaranteed: at most ${W_HARD - w.pity + W_HARD} pulls.` }
    : { ...st, partial, hard: HARD, soft: SOFT, rate, sure: guaranteed,
        status: guaranteed ? "<b>Featured character guaranteed</b>You lost your last 50/50, so your next 5★ will be the banner character."
          : partial ? "<b>Older history needed</b>Your pity is at least this high. 50/50 or guaranteed depends on your last 5★, so odds here assume 50/50."
          : "<b>You're on the 50/50</b>Your next 5★ is the banner character about 55% of the time. If not, the one after is guaranteed." });
  renderWeapon(w);

  /* treasury */
  const unknown = LOCKED && !S.resourcesAt;               /* nothing published yet: show a dash, not 0 */
  if (document.activeElement !== $("primos")) $("primos").value = unknown ? "" : S.primogems;
  if (document.activeElement !== $("fates")) $("fates").value = unknown ? "" : S.fates;
  const wishes = S.fates + Math.floor(S.primogems / COST);

  /* target */
  const t = targets.has(S.target) ? byName[S.target] : null;
  const tb = t && banners.find(b => b.five.includes(t.name));
  $("targetSel").value = t ? t.name : "";
  const card = $("targetCard");
  card.style.setProperty("--c", t ? `var(--${t.element})` : "var(--gold)");
  const portrait = t && art(t.name).card;
  card.classList.toggle("has-art", !!portrait);
  card.innerHTML = t
    ? `${portrait ? `<img class="portrait" src="${portrait}" alt="${esc(t.name)}">` : `<div class="sigil"><i>${face(t.name)}</i></div>`}<div class="stars">★★★★★</div><h4>${esc(t.name)}</h4><div class="meta">${esc(t.element)}${t.weapon !== "?" ? " · " + esc(t.weapon) : ""} · ${esc(t.region)}${t.upcoming ? `<br>Arriving in ${/^\d/.test(t.version) ? "v" + t.version : "a later version"}` : ""}</div>`
    : `<div class="sigil"><i>?</i></div><h4>Choose a character</h4><div class="meta">Pick a current or upcoming banner character.</div>`;

  const curve = featuredCurve(pity, guaranteed);
  const need = q => curve.findIndex(v => v >= q);
  const worst = (HARD - pity) + (guaranteed ? 0 : HARD);
  const mine = curve[Math.min(wishes, curve.length - 1)];
  const who = t ? t.name : "the featured character";
  $("odds").textContent = pct(mine);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : word.endsWith("sh") ? "es" : "s"}`;
  const goal = pity + worst; /* total pulls, counting the ones already made */
  $("oddsText").textContent = `chance of getting ${who} if you use all ${plural(wishes, "wish")} you have. ` +
    `Each single pull is only ${pct(rate(pity + 1))}, but the chances add up over several pulls.`;
  /* savings plan: one column per milestone, pulls counted from your current pity */
  const cols = [
    { head: "Soft pity", sub: "where 5★ odds start rising fast", more: Math.max(0, SOFT - pity) },
    { head: "Hard pity", sub: "a 5★ is guaranteed", more: HARD - pity }
  ].map(c => {
    const have = Math.min(wishes, c.more);
    const primos = Math.max(0, (c.more - S.fates) * COST - S.primogems);
    return { ...c, have, primos, collect: Math.ceil(primos / COST) };
  });
  const row = (label, cell, cls = "") => `<tr class="${cls}"><th scope="row">${label}</th>${cols.map(c => `<td>${cell(c)}</td>`).join("")}</tr>`;
  $("plan").innerHTML =
    `<thead><tr><td></td>${cols.map(c => `<th scope="col">${c.head}<small>${c.sub}</small></th>`).join("")}</tr></thead><tbody>` +
    row(`Odds of ${esc(who)} by then`, c => `<b class="big-cell">${pct(curve[c.more])}</b>`) +
    row("Pulls you'll make", c => c.more === 0 ? "Already there" : `${c.more}<small class="cell-sub">pity counter reaches ${pity + c.more}/90</small>`) +
    row("Pulls you already have", c => `${c.have}<span class="mini-bar"><i style="width:${c.more ? c.have / c.more * 100 : 100}%"></i></span>`) +
    row("Pulls left to save", c => c.collect === 0 ? `<b class="ready">✓ Ready</b>` : `<b>${c.collect} pulls</b>`, "key-row") +
    row("Primogems left to save", c => c.primos ? fmt(c.primos) : "–") +
    row("Saved up by", c => {
      if (!c.collect) return "–";
      const t = whenSaved(c.more);
      if (!t) return "a long way off";
      const late = tb && t > tb.end;
      return `~${dateText(t)}<small class="cell-sub${late ? " late" : ""}">${tb ? (late ? "after the banner ends" : "before the banner ends") : ""}</small>`;
    }) +
    `</tbody>`;
  $("planNote").textContent = (guaranteed
    ? `You're guaranteed, so the 5★ at hard pity will be ${who}.`
    : `Not guaranteed: hard pity gives a 5★, but it's only about 55% to be ${who}. For a sure thing you could need up to ${worst} pulls.`) +
    (tb ? ` Their banner ends ${dateText(tb.end)}: saving everything until then gets you about ${wishesAt(tb.end)} wishes (${pct(curve[Math.min(wishesAt(tb.end), curve.length - 1)])} chance).` : "");
  const have = Math.min(wishes, curve.length - 1);
  lineChart($("oddsChart"), Array(pity).fill(0).concat(curve), {
    first: 0,
    done: pity,
    label: (k, v) => k < pity ? `Pull ${k}: already done` : `Pull ${k} (${k - pity} more, ${fmt((k - pity) * COST)} primogems): ${pct(v)}`,
    markers: [{ at: pity + have, text: `You: ${pity} pulled + ${wishes} saved → ${pct(mine)}` }]
  });
  lineChart($("rateChart"), Array.from({ length: HARD }, (_, i) => rate(i + 1)), {
    first: 1,
    label: (k, v) => `Pull ${k}: ${pct(v)} chance of a 5★`,
    markers: [{ at: pity + 1, text: `Next pull: #${pity + 1}` }]
  });

  /* history */
  $("sTotal").textContent = history.length;
  $("sFives").textContent = fives.length;
  $("sAvg").textContent = fives.length ? Math.round(fives.reduce((a, f) => a + f.atPity, 0) / fives.length) : "–";
  const flips = fives.filter(f => !f.wasGuaranteed);
  $("s5050").textContent = flips.length ? `${flips.filter(f => f.featured).length}/${flips.length}` : "–";
  $("fiveList").innerHTML = fives.length
    ? [...fives].reverse().map(f => `<div class="five"><b><span class="mini">${face(f.name)}</span>${esc(f.name)}</b><div class="track"><i style="width:${f.atPity / HARD * 100}%"></i></div><span>pity ${f.atPity} · ${f.wasGuaranteed ? "guaranteed" : f.featured ? "won" : "lost"}</span></div>`).join("")
    : `<p class="empty">No 5★ recorded yet. Your first golden meteor will appear here.</p>`;
  $("rows").innerHTML = history.length
    ? [...history].reverse().map(p => `<tr class="r${p.rarity}"><td>${esc(p.source === "manual" ? new Date(p.time).toLocaleString() : p.time || "")}</td><td>${esc(p.name || (p.rarity === 3 ? "3★ item" : p.rarity + "★"))}</td><td>${"★".repeat(p.rarity)}</td><td>${p.source}</td></tr>`).join("")
    : `<tr><td colspan="4">Nothing logged yet.</td></tr>`;

  renderPlanner(st, curve);
  $("incomeHint").innerHTML = `“Saved up by” uses your income of about <b>${fmt(avgDaily())}</b> primogems a day.${LOCKED ? "" : ` <a href="#planner">Change it</a>`}`;

  $("syncChip").textContent = L.syncedAt ? `Wish screenshots synced ${new Date(L.syncedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "No wish screenshots synced yet";
  $("undo").disabled = !liveManual().length;
  renderRoster();
  renderWorld();
  renderEndgame();
  renderCodex();
  if (LOCKED) document.querySelectorAll("#primos, #fates, #targetSel, #planner :is(input, select, button)").forEach(el => { el.disabled = true; });
}

/* ---------- banners & savings ---------- */
function renderPlanner({ pity }, curve) {
  const now = Date.now();
  $("bannerList").innerHTML = banners.map((b, i) => {
    const live = !b.start || b.start <= now;
    const w = wishesAt(b.end), reach = Math.min(HARD, pity + w);
    const mine = b.five.includes(S.target);
    const when = t => new Date(t).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    const before = banners.slice(0, i).filter(x => !x.start || x.start <= now || x.end > now).map(x => x.five.join(" & "));
    const who = mine ? esc(S.target) : "the one you pull for";
    return `<div class="banner${live ? " live" : ""}${mine ? " mine" : ""}">
      <div class="faces">${b.five.map(n => `<span class="mini" title="${esc(n)}">${face(n)}</span>`).join("")}</div>
      <div class="b-main"><b>${b.five.map(esc).join(" & ")}</b><small>${esc(b.label)}${mine ? ' · <span class="tag">your target</span>' : ""}</small></div>
      <div class="b-time"><small class="b-lbl">${live ? "Ends in" : "Starts in"}</small><span class="cd" data-t="${live ? b.end : b.start}">${countdown(live ? b.end : b.start)}</span>
        <small>${when(live ? b.end : b.start)}</small></div>
      <div class="b-fc">
        <p class="fc-lead">If you save everything until this banner ends${!live && before.length ? ` (and skip ${esc(before.join(", "))})` : ""}:</p>
        <div class="fc-stats">
          <div><b>${w}</b><small>wish${w === 1 ? "" : "es"} by then</small></div>
          <div><b>${reach}<i>/90</i></b><small>pity you'd reach${reach >= HARD ? " (hard pity)" : ""}</small></div>
          <div><b class="pc">${pct(curve[Math.min(w, curve.length - 1)])}</b><small>chance of ${who}</small></div>
        </div>
      </div>
    </div>`;
  }).join("") || `<p class="empty">No upcoming banners listed. Ask Claude to refresh the banner info.</p>`;

  const inc = S.income;
  const today = gameDay(now);
  const upcoming = S.extras.filter(e => e.day >= today).sort((a, b) => a.day - b.day);
  const extraTotal = upcoming.reduce((a, e) => a + e.amount, 0);
  $("extraList").innerHTML = upcoming.map(e => `<li><span class="when">${e.day === today ? "Today" : e.day === today + 1 ? "Tomorrow" : dateText(Date.parse(dayStr(e.day)))}</span>
    <b>+${fmt(e.amount)}</b><span class="note">${esc(e.note || "")}</span>
    <button type="button" class="ghost" data-id="${e.id}" aria-label="Remove ${fmt(e.amount)} on ${dayStr(e.day)}">×</button></li>`).join("");
  const shop = S.income.shop;
  $("incomeSum").innerHTML = `About <b>${fmt(avgDaily())}</b> primogems a day · <b>${fmt(avgDaily() * 30.4)}</b> a month · <b>${(avgDaily() * 30.4 / COST + shop).toFixed(1)}</b> wishes a month` +
    (shop ? ` (${shop} of them shop fates)` : "") + (extraTotal ? `<br>plus <b>${fmt(extraTotal)}</b> you've added under Earned by yourself` : "");
  $("dailyClaim").checked = claimedToday();
  /* what the self-earned daily average adds by the end of each banner */
  const self = S.income.self;
  if (self > 0) {
    S.income.self = 0;
    const without = banners.map(b => wishesAt(b.end));
    S.income.self = self;
    $("selfEffect").innerHTML = `<p class="se-lead">Earning <b>${fmt(self)}</b> a day yourself (about ${fmt(self * 30.4)} a month, or ${(self * 30.4 / COST).toFixed(1)} wishes) on top of your other income would give you:</p>
      <div class="tablewrap"><table class="se-table"><thead><tr><th>Banner ends</th><th>Extra wishes from this</th><th>Wishes in total</th><th>Chance</th></tr></thead><tbody>` +
      banners.map((b, i) => {
        const w = wishesAt(b.end);
        return `<tr><td><b>${esc(b.five.join(" & "))}</b><small>${dateText(b.end)}</small></td><td class="gain">+${w - without[i]}</td><td>${w}</td><td class="pc">${pct(curve[Math.min(w, curve.length - 1)])}</td></tr>`;
      }).join("") + `</tbody></table></div>`;
  } else $("selfEffect").innerHTML = LOCKED ? "" : `<p class="fine">Type an amount to see how many extra wishes it gives you by each banner's end.</p>`;
  $("abyssAmt").textContent = `${fmt(abyssValue())} a cycle`;
  $("theaterAmt").textContent = `${fmt(theaterValue())} a month`;
  $("shopAmt").textContent = `${shop} fate${shop === 1 ? "" : "s"} a month`;
  /* list cycles up to the end of the last banner we know about */
  const horizon = banners.length ? banners[banners.length - 1].end : now + 31 * DAY;
  for (const kind of Object.keys(MONTHLY)) $(kind + "Cycles").innerHTML = cycles(kind, horizon).map(cycleRow).join("");
  $("welkinNote").textContent = inc.welkin ? "counted in your income" : LOCKED ? "not counted" : "not counted. Tick it if you buy it";

  const cur = banners.find(b => !b.start || b.start <= now);
  $("bannerChip").innerHTML = cur
    ? `${cur.five.map(esc).join(" & ")} banner ends in <span data-t="${cur.end}">${countdown(cur.end)}</span>`
    : "Ask Claude to refresh the banner info";
}
const THEATER_SEASONS = { "2026-12": "Pyro, Hydro, Geo" };   /* elements, where known */
const VERBS = { abyss: ["Will clear", "Cleared"], theater: ["Will clear", "Cleared"], shop: ["Will buy", "Bought"] };
function cycleName(c) {
  const mk = monthKey(c.start), [y, m] = mk.split("-").map(Number);
  const month = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
  if (c.kind === "abyss") return `${dateText(c.start)} – ${dateText(c.end - DAY)}`;
  if (c.kind === "theater") return `Season ${30 + (y - 2026) * 12 + (m - 12)} · ${month}${THEATER_SEASONS[mk] ? " · " + THEATER_SEASONS[mk] : ""}`;
  return `${month} stock`;
}
function cycleRow(c) {
  const v = cycleValue(c.kind), gain = c.kind === "shop" ? `+${v} fate${v === 1 ? "" : "s"}` : `+${fmt(v)}`;
  const opts = [["will", VERBS[c.kind][0]], ...(c.current ? [["done", VERBS[c.kind][1]]] : []), ["skip", "Skip"]];
  return `<div class="cyc ${c.state}">
    <div><b>${esc(cycleName(c))}</b><small>${c.current ? `on now · <span data-t="${c.end}">${countdown(c.end)}</span> left` : `starts ${dateText(c.start)}`}${c.state === "will" ? ` · <em>${gain} counted</em>` : c.state === "done" ? " · already in your total" : " · not counted"}</small></div>
    <div class="seg" role="group" aria-label="${esc(cycleName(c))}">${opts.map(([st, label]) => `<button type="button" data-key="${c.key}" data-state="${st}" aria-pressed="${c.state === st}">${label}</button>`).join("")}</div>
  </div>`;
}
setInterval(() => document.querySelectorAll("[data-t]").forEach(e => { e.textContent = countdown(+e.dataset.t); }), 30e3);

/* ---------- my characters ---------- */
/* screenshot data and edits made here are merged; whichever is newer wins, per character */
const H = window.HOYOLAB || null;
const hoyo = Object.fromEntries((H ? H.characters : []).map(c => [c.name, c]));
function myRoster() {
  const all = { ...(L.roster || {}) };
  /* a HoYoLAB sync is the full account, so it replaces older screenshot entries */
  for (const c of H ? H.characters : []) {
    if (!all[c.name] || Date.parse(H.syncedAt) >= Date.parse(all[c.name].at)) all[c.name] = { level: c.level, cons: c.cons, at: H.syncedAt };
  }
  for (const [name, mine] of Object.entries(S.owned)) {
    if (!all[name] || Date.parse(mine.at) > Date.parse(all[name].at)) all[name] = mine;
  }
  return Object.fromEntries(Object.entries(all).filter(([name, c]) => byName[name] && !c.removed));
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.floor(+v) || lo));
function setOwned(name, changes) {
  const current = myRoster()[name] || { level: 1, cons: 0 };
  S.owned[name] = { ...current, ...changes, at: new Date().toISOString() };
  save();
}
const mf = { element: "", rarity: "", q: "", sort: "level" };
const talentSum = c => hoyo[c.name] ? hoyo[c.name].talents.reduce((a, t) => a + t.level, 0) : 0;
const SORTS = {
  level: (a, b) => b.level - a.level || b.rarity - a.rarity || b.cons - a.cons,
  rarity: (a, b) => b.rarity - a.rarity || b.level - a.level,
  cons: (a, b) => b.cons - a.cons || b.rarity - a.rarity || b.level - a.level,
  talents: (a, b) => talentSum(b) - talentSum(a) || b.level - a.level,
  name: () => 0,
};
function rosterCard(c) {
  const h = hoyo[c.name], a = art(c.name);
  const pic = a.card ? `<img class="ch-card" src="${esc(a.card)}" alt="" loading="lazy">`
    : a.icon ? `<img class="ch-icon" src="${esc(a.icon)}" alt="" loading="lazy">` : `<span class="ch-letter">${esc(c.name[0])}</span>`;
  return `<button type="button" class="ch r${c.rarity}" style="--c:var(--${c.element})" data-name="${esc(c.name)}"
      aria-label="${esc(c.name)}, level ${c.level}, constellation ${c.cons}">
    <span class="ch-art">${pic}</span>
    <i class="ch-el" title="${esc(c.element)}"></i>
    <b class="ch-cons${c.cons === 6 ? " max" : ""}">C${c.cons}</b>
    ${h ? `<span class="ch-wep r${h.weapon.rarity}" title="${esc(h.weapon.name)} · Lv ${h.weapon.level} · R${h.weapon.refinement}"><img src="${esc(h.weapon.icon)}" alt="" loading="lazy"></span>` : ""}
    <span class="ch-info"><b class="ch-name">${esc(c.name)}</b>
      <span class="ch-meta"><span class="ch-lv">Lv. ${c.level}</span>${h ? `<span class="ch-tal" title="Talents: Normal Attack · Skill · Burst">${h.talents.map(t => t.level).join("/")}</span>` : ""}</span></span>
  </button>`;
}
function renderRoster() {
  const all = Object.entries(myRoster()).map(([name, c]) => ({ ...byName[name], ...c }))
    .sort((a, b) => a.name.localeCompare(b.name));
  $("rOwned").textContent = all.length;
  $("rFive").textContent = all.filter(c => c.rarity === 5).length;
  $("rMaxed").textContent = all.filter(c => c.level >= 90).length;
  $("rC6").textContent = all.filter(c => c.cons === 6).length;
  const shownList = all.filter(c => (!mf.element || c.element === mf.element) && (!mf.rarity || c.rarity === +mf.rarity) &&
    c.name.toLowerCase().includes(mf.q)).sort(SORTS[mf.sort]);
  rosterOrder = shownList.filter(c => hoyo[c.name]).map(c => c.name);
  $("rosterCount").textContent = shownList.length === all.length ? `${all.length} characters` : `${shownList.length} of ${all.length} characters`;
  $("roster").innerHTML = shownList.map(rosterCard).join("")
    || `<p class="empty">${all.length ? "No characters match." : "No characters yet. Sync HoYoLAB, or add them below."}</p>`;
}
$("roster").onclick = e => {
  const card = e.target.closest(".ch"); if (!card) return;
  const name = card.dataset.name;
  if (hoyo[name]) return showBuild(name);
  /* not synced: open the manual editor on this character */
  const c = myRoster()[name];
  $("ownName").value = name; $("ownLevel").value = c.level; $("ownCons").value = c.cons;
  $("manualEdit").open = true; $("manualEdit").scrollIntoView({ behavior: "smooth", block: "center" });
};
$("mSearch").oninput = e => { mf.q = e.target.value.trim().toLowerCase(); renderRoster(); };
$("mSort").onchange = e => { mf.sort = e.target.value; renderRoster(); };
$("ownForm").onsubmit = e => {
  e.preventDefault();
  const name = $("ownName").value;
  setOwned(name, { level: clamp($("ownLevel").value, 1, 100), cons: +$("ownCons").value, removed: false });
  e.target.reset(); render(); toast(`${name} saved`);
};
$("ownRemove").onclick = () => {
  const name = $("ownName").value;
  if (!name || !myRoster()[name]) return toast("Choose a character you own first");
  if (!confirm(`Remove ${name} from your characters?`)) return;
  setOwned(name, { removed: true }); $("ownForm").reset(); render(); toast(`${name} removed`);
};
$("fromWishes").onclick = () => {
  const copies = {};
  compute().history.forEach(p => { if (byName[p.name]) copies[p.name] = (copies[p.name] || 0) + 1; });
  const have = myRoster();
  const fresh = Object.keys(copies).filter(n => !have[n]);
  fresh.forEach(n => setOwned(n, { level: 1, cons: Math.min(6, copies[n] - 1), removed: false }));
  render(); toast(fresh.length ? `Added ${fresh.length}. Now set their real levels and constellations.` : "Everyone from your wish history is already here.");
};

/* ---------- builds (HoYoLAB sync) ---------- */
const TALENT_LABELS = ["Normal Attack", "Elemental Skill", "Elemental Burst"];
const PCT_STATS = new Set(["ATK", "HP", "DEF"]);
const affixKey = (name, value) => PCT_STATS.has(name) && String(value).endsWith("%") ? name + "%" : name;
const affixLabel = k => k.endsWith("%") ? k.slice(0, -1) + " Percentage" : k;
let rosterOrder = [], shown = "";
/* the stats you care about on this character: yours if you've marked any, else crit + the Sands main stat */
function marked(name) {
  if (S.affix && S.affix[name]) return new Set(S.affix[name]);
  const sands = hoyo[name].artifacts.find(a => a.slot === "Sands of Eon");
  return new Set(["CRIT Rate", "CRIT DMG", ...(sands ? [affixKey(sands.main.name, sands.main.value)] : [])]);
}
function toggleAffix(name, key) {
  if (LOCKED) return;
  const set = marked(name);
  set.has(key) ? set.delete(key) : set.add(key);
  S.affix = { ...(S.affix || {}), [name]: [...set] }; save(); showBuild(name);
}
const lock = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17 9h-1V7a4 4 0 0 0-8 0v2H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2Zm-7-2a2 2 0 0 1 4 0v2h-4Z"/></svg>`;
function showBuild(name) {
  const c = hoyo[name]; if (!c) return;
  shown = name;
  const w = c.weapon, mk = marked(name);
  const mainAffixes = c.artifacts.filter(a => ["Sands of Eon", "Goblet of Eonothem", "Circlet of Logos"].includes(a.slot)).map(a => affixKey(a.main.name, a.main.value));
  const minorAffixes = [...new Set(c.artifacts.flatMap(a => a.subs.map(s => affixKey(s.name, s.value))))];
  const chip = k => `<button type="button" class="affix${mk.has(k) ? " on" : ""}" data-affix="${esc(k)}">${esc(affixLabel(k))}</button>`;
  const i = rosterOrder.indexOf(name);
  $("buildBody").innerHTML = `<div class="bd" style="--c:var(--${c.element})">
    <div class="bd-nav">
      <button type="button" class="ghost" data-go="${esc(rosterOrder[i - 1] || "")}" ${i > 0 ? "" : "disabled"} aria-label="Previous character">‹</button>
      <span>${i + 1} / ${rosterOrder.length}</span>
      <button type="button" class="ghost" data-go="${esc(rosterOrder[i + 1] || "")}" ${i >= 0 && i < rosterOrder.length - 1 ? "" : "disabled"} aria-label="Next character">›</button>
    </div>
    <div class="bd-top">
      <div class="bd-art">
        ${c.art ? `<img class="splash" src="${esc(c.art)}" alt="">` : `<span class="orb">${face(name)}</span>`}
        <ol class="bd-cons" aria-label="Constellations">${c.constellations.map((k, n) => `<li class="${k.on ? "on" : ""}" title="C${n + 1} · ${esc(k.name)}${k.on ? "" : " (locked)"}\n\n${esc(k.effect)}">
          <img src="${esc(k.icon)}" alt="" loading="lazy">${k.on ? "" : lock}</li>`).join("")}</ol>
        <div class="bd-foot">
          <p class="friend">♡ Friendship Level: <b>${c.friendship}</b></p>
          <div class="bd-tal">${c.talents.map((t, n) => `<div title="${esc(t.name)}"><span class="ti"><img src="${esc(t.icon)}" alt="" loading="lazy"><b>${t.level}</b></span><small>${TALENT_LABELS[n] || ""}</small></div>`).join("")}</div>
        </div>
      </div>
      <div class="bd-side">
        <div class="bd-title"><i class="el" title="${esc(c.element)}"></i><h2>${esc(name)}</h2><span class="lv">Lv. ${c.level}</span><span class="lv">C${c.cons}</span>
          <div class="stars">${"★".repeat(c.rarity)}</div></div>
        <div class="bd-card"><h4>Character Stats</h4><div class="bd-stats">${c.stats.map(s => `<div><span>${esc(s.name)}</span>
          ${s.add ? `<small>${esc(s.base)}<em>+${esc(s.add)}</em></small>` : "<small></small>"}<b>${esc(s.value)}</b></div>`).join("")}</div></div>
        <div class="bd-card"><h4>Weapon</h4><div class="wep">
          <span class="wep-icon r${w.rarity}"><img src="${esc(w.icon)}" alt=""><i>R${w.refinement}</i></span>
          <div><p><b>${esc(w.name)}</b><span class="lv">Lv. ${w.level}</span></p>
            <small>${"★".repeat(w.rarity)}${w.type ? ` · ${esc(w.type)}` : ""}</small>
            <small>${esc(w.main.name)}: ${esc(w.main.value)}</small>${w.sub ? `<small>${esc(w.sub.name)}: ${esc(w.sub.value)}</small>` : ""}</div>
        </div></div>
      </div>
    </div>
    <div class="bd-card bd-arts"><h4>Artifacts</h4>
      ${c.artifacts.length ? `<div class="affixes"><span>Main Affixes:</span>${[...new Set(mainAffixes)].map(chip).join("")}</div>
      <div class="affixes"><span>Minor Affixes:</span>${minorAffixes.map(chip).join("")}</div>
      <p class="fine owner-only">Tap a stat to mark it. Marked stats are highlighted in gold, the same as HoYoLAB's Mark Affix.</p>
      <div class="arts">${c.artifacts.map(a => {
        const mainKey = affixKey(a.main.name, a.main.value);
        return `<div class="art r${a.rarity}">
          <div class="art-head"><div><b title="${esc(a.name)}">${esc(a.name)}</b><span class="lv">Lv. ${a.level}</span></div>
            <img src="${esc(a.icon)}" alt="" loading="lazy"></div>
          <div class="art-stars">${"★".repeat(a.rarity)}</div>
          <p class="art-main${mk.has(mainKey) ? " on" : ""}"><span>${esc(a.main.name)}</span><b>${esc(a.main.value)}</b></p>
          <ul>${a.subs.map(s => `<li class="${mk.has(affixKey(s.name, s.value)) ? "on" : ""}"><span>${esc(s.name)}${s.rolls ? `<i title="upgraded ${s.rolls}×">${s.rolls}</i>` : ""}</span><b>+${esc(s.value)}</b></li>`).join("")}</ul>
          <small class="art-set" title="${esc(a.set)}">${esc(a.set)}</small>
        </div>`;
      }).join("")}</div>
      ${c.sets.length ? `<div class="sets">${c.sets.map(s => `<div class="setb"><b>${esc(s.name)} <span>(${s.count})</span></b>${s.bonuses.map((b, n) => `<p><em>${n ? 4 : 2}-Piece</em> ${esc(b)}</p>`).join("")}</div>`).join("")}</div>` : ""}`
      : `<p class="fine">No artifacts equipped.</p>`}
    </div>
  </div>`;
  if (!$("buildDlg").open) $("buildDlg").showModal();
}
$("buildBody").onclick = e => {
  const go = e.target.closest("[data-go]"), af = e.target.closest("[data-affix]");
  if (go && go.dataset.go) showBuild(go.dataset.go);
  if (af) toggleAffix(shown, af.dataset.affix);
};
document.addEventListener("keydown", e => {
  if (!$("buildDlg").open || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  const i = rosterOrder.indexOf(shown), to = e.key === "ArrowLeft" ? rosterOrder[i - 1] : e.key === "ArrowRight" ? rosterOrder[i + 1] : null;
  if (to) { e.preventDefault(); showBuild(to); }
});
$("buildClose").onclick = () => $("buildDlg").close();
$("buildDlg").onclick = e => { if (e.target === $("buildDlg")) $("buildDlg").close(); };

/* ---------- sync button: publishes what visitors see and runs the GitHub Action, then reloads once
 * the new data is live. While the page is locked, the same button asks for the token instead. ---------- */
const publicState = () => ({
  primogems: S.primogems, fates: S.fates, resourcesAt: S.resourcesAt, manual: liveManual(), wmanual: liveWManual(),
  target: S.target, income: S.income, plan: S.plan, claimed: S.claimed,
  extras: S.extras.map(({ note, ...e }) => e),            /* notes stay private */
});
async function unlock() {
  const token = (prompt("Paste your GitHub token to unlock editing (fine-grained, only this repository, permission “Actions: Read and write”). It's checked with GitHub and saved only in this browser.") || "").trim();
  if (!token) return;
  const state = await checkToken(token);
  if (state === "bad") return toast("That token isn't valid for this page's owner.");
  if (state === "offline") return toast("Couldn't reach GitHub to check the token. Try again.");
  localStorage.setItem(TOKEN_KEY, token); location.reload();
}
$("lockBtn").onclick = () => { localStorage.removeItem(TOKEN_KEY); location.reload(); };
$("syncBtn").hidden = LOCKED && !savedToken && !localStorage.getItem(OWNER_KEY);
if (LOCKED) { $("syncBtn").textContent = "Unlock editing"; $("syncBtn").title = "Needs the owner's GitHub token"; }
const latestSync = async () => {
  const text = await (await fetch(`hoyolab.js?t=${Date.now()}`, { cache: "no-store" })).text();
  return (text.match(/"syncedAt":"([^"]+)"/) || [])[1];
};
$("syncBtn").onclick = async () => {
  if (LOCKED) return unlock();
  const btn = $("syncBtn");
  btn.disabled = true; btn.textContent = "Syncing…";
  const before = H ? H.syncedAt : "";
  try {
    const r = await github(`/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, savedToken, {
      method: "POST", body: JSON.stringify({ ref: "main", inputs: { state: JSON.stringify(publicState()) } }) });
    if (r.status === 401) throw new Error("GitHub refused the token. Lock editing at the bottom of the page, then unlock with a new one.");
    if (r.status === 403 || r.status === 404) throw new Error("This token can't start the sync. It needs “Actions: Read and write” on this repository.");
    if (!r.ok) throw new Error(`GitHub said ${r.status}`);
    toast("Sync started. This page will refresh in about 2 minutes.");
    for (let n = 0; n < 40; n++) {                      /* up to ~7 minutes */
      await new Promise(ok => setTimeout(ok, 10e3));
      const now = await latestSync().catch(() => null);
      if (now && now !== before) { toast("Synced ✨"); setTimeout(() => location.reload(), 800); return; }
    }
    throw new Error("Still waiting on GitHub. Check the Actions tab.");
  } catch (err) {
    toast(err.message);
  } finally { btn.disabled = false; btn.textContent = "Sync HoYoLAB"; }
};

const pctBar = (label, sub, value, max, extra = "", slack = 0) => {
  const p = max ? Math.min(100, value / max * 100) : 0;
  return `<div class="pbar${value >= max - slack ? " full" : ""}"><div class="pb-label"><b>${label}</b><small>${sub}</small></div>
    <div class="pb-track"><i style="width:${p}%"></i></div><span class="pb-num">${extra || `${value} / ${max}`}</span></div>`;
};
function renderWorld() {
  if (!H) { $("world").hidden = true; return; }
  const found = H.oculi.reduce((a, o) => a + o.found, 0), total = H.oculi.reduce((a, o) => a + o.total, 0);
  $("wOculi").textContent = `${found} / ${total}`;
  $("wAR").textContent = H.account.ar;
  $("wDays").textContent = fmt(H.account.days);
  $("wAch").textContent = fmt(H.account.achievements);
  $("oculi").innerHTML = H.oculi.map(o => pctBar(o.name, o.region, o.found, o.total, "", 1)).join("");
  $("explore").innerHTML = H.regions.map(r => pctBar(esc(r.name), r.areas.length ? `${r.areas.length} areas` : "", r.explored, 100, `${r.explored.toFixed(1)}%`)).join("");
}

const STYGIAN_LEVELS = ["", "Normal", "Advanced", "Hard", "Perilous", "Fearless", "Dire"];
const span = (start, end) => `${dateText(Date.parse(start))} – ${dateText(Date.parse(end))}`;
function seasonState(start, end) {
  const now = Date.now(), s = Date.parse(start), e = Date.parse(end);
  return now < s ? `opens in ${countdown(s)}` : now < e ? `ends in ${countdown(e)}` : "ended";
}
function renderEndgame() {
  if (!H) { $("endgame").hidden = true; return; }
  const a = H.abyss, t = H.theater, sty = H.stygian || [];
  $("abyssCard").innerHTML = a ? `<div class="eg-head"><div><b>Spiral Abyss</b><small>${span(a.start, a.end)} · ${seasonState(a.start, a.end)}</small></div>
      <div class="eg-big">${a.stars}<small>/ 36 ★</small></div></div>
      <p class="eg-line">Deepest: <b>Floor ${esc(a.maxFloor || "–")}</b> · ${a.wins}/${a.battles} battles won</p>
      ${[9, 10, 11, 12].map(n => {
        const f = a.floors.find(f => f.floor === n);
        return `<div class="floor"><span>Floor ${n}</span><div class="chambers">${[0, 1, 2].map(i => {
          const st = f ? f.chambers[i] || 0 : 0;
          return `<i class="${f && f.chambers[i] !== undefined ? "" : "none"}">${"★".repeat(st)}${"☆".repeat(3 - st)}</i>`;
        }).join("")}</div><b>${f ? f.stars : 0}/9</b></div>`;
      }).join("")}` : `<p class="fine">No Spiral Abyss data.</p>`;

  const maxActs = t && t.mode ? THEATER_MODES[t.mode] : 0;
  $("theaterCard").innerHTML = t ? `<div class="eg-head"><div><b>Imaginarium Theater</b><small>${span(t.start, t.end)} · ${seasonState(t.start, t.end)}</small></div>
      <div class="eg-big">${t.played ? t.acts : 0}<small>/ ${maxActs || "–"} acts</small></div></div>
      ${t.played ? `<p class="eg-line">Mode: <b>${esc(t.mode)}</b> · ${t.medals} medals · ${fmt(t.flowers)} Fantasia Flowers used${t.mode === "Lunar" ? ` · ${t.arcana} Arcana cleared` : ""}</p>
      ${pctBar("Acts cleared", esc(t.mode), t.acts, maxActs)}
      <div class="stellas">${t.stellas.map((s, i) => `<i class="${s ? "on" : ""}" title="Star challenge ${i + 1}">✦</i>`).join("")}</div>`
      : `<p class="eg-line">Not attempted this season yet.</p>`}` : `<p class="fine">Imaginarium Theater isn't unlocked.</p>`;

  const record = r => r ? `<b>${STYGIAN_LEVELS[r.difficulty] || "Level " + r.difficulty}</b> in ${r.seconds}s` : "not cleared";
  $("stygianCard").innerHTML = sty.length ? `<div class="eg-head"><b>Stygian Onslaught</b></div>` + sty.map((s, i) => `<div class="sty${i ? " past" : ""}">
      <div class="eg-head"><div><b>${esc(s.name)}</b><small>${span(s.start, s.end)} · ${seasonState(s.start, s.end)}</small></div>
        ${i ? `<span class="tag">previous</span>` : `<span class="tag now">current</span>`}</div>
      <p class="eg-line">Solo: ${record(s.solo)} · Co-op: ${record(s.coop)}</p>
      ${[s.solo, s.coop].filter(Boolean).flatMap(r => r.fights).map(f => `<p class="fight"><span>${esc(f.name)}</span> ${f.seconds}s · ${f.team.map(esc).join(", ")}</p>`).join("")}
    </div>`).join("") : `<p class="fine">No Stygian Onslaught data.</p>`;

  $("hoyoChip").textContent = `HoYoLAB synced ${new Date(H.syncedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`;
}

/* ---------- codex ---------- */
const filt = { element: "", rarity: "", region: "", q: "" };
function renderCodex() {
  const list = chars.filter(c => (!filt.element || c.element === filt.element) && (!filt.rarity || c.rarity === +filt.rarity) &&
    (!filt.region || c.region === filt.region) && c.name.toLowerCase().includes(filt.q));
  $("codexCount").textContent = `${list.length} of ${chars.length} characters · tap a current or upcoming banner 5★ to target it`;
  const have = myRoster();
  $("codex").innerHTML = list.map(c => `<button class="char r${c.rarity}${S.target === c.name ? " sel" : ""}" style="--c:var(--${c.element})" data-name="${esc(c.name)}">
    <span class="orb">${face(c.name)}</span><b>${esc(c.name)}</b><span class="stars">${"★".repeat(c.rarity)}</span><small>${c.element}${c.weapon !== "?" ? " · " + c.weapon : ""}</small><small>${c.region}${c.upcoming ? " · soon" : ""}</small>${have[c.name] ? `<small class="badge">Owned · C${have[c.name].cons} · Lv ${have[c.name].level}</small>` : ""}</button>`).join("") || `<p class="empty">No characters match.</p>`;
}
function pills(el, key, options, state = filt, redraw = () => renderCodex()) {
  el.innerHTML = options.map(([v, text, color]) => `<button type="button" data-v="${v}" aria-pressed="${v === ""}" ${color ? `style="--c:${color}"` : ""}>${text}</button>`).join("");
  el.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    state[key] = b.dataset.v;
    el.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
    redraw();
  };
}

/* ---------- actions ---------- */
let toastTimer;
function toast(msg) {
  $("toast").textContent = msg; $("toast").classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2600);
}
/* spend fates first, then primogems; remember what was taken so undo can refund it */
function spend(n) {
  const fates = Math.min(S.fates, n);
  const primogems = Math.min(S.primogems, (n - fates) * COST);
  S.fates -= fates; S.primogems -= primogems; S.resourcesAt = new Date().toISOString();
  return { fates, primogems };
}
function addEntry(entry, pulls, msg) {
  S.manual.push({ ...entry, at: new Date().toISOString(), spent: spend(pulls) });
  save(); render(); toast(msg);
}

document.querySelectorAll("[data-blank]").forEach(b => b.onclick = () => {
  const n = +b.dataset.blank;
  if (compute().pity + n >= HARD) return toast("Pull 90 is always a 5★. Record it in the 5★ form.");
  addEntry({ kind: "pulls", count: n, rarity: 3 }, n, `Logged ${n} pull${n > 1 ? "s" : ""}`);
});
$("got4").onclick = () => {
  if (compute().pity + 1 >= HARD) return toast("Pull 90 is always a 5★. Record it in the 5★ form.");
  addEntry({ kind: "pulls", count: 1, rarity: 4 }, 1, "Logged a 4★");
};
$("fiveForm").onsubmit = e => {
  e.preventDefault();
  const at = +$("fivePity").value, now = compute();
  if (at <= now.pity) return toast(`You're already at ${now.pity}, so the 5★ must be on ${now.pity + 1} or later.`);
  const name = $("fiveName").value, featured = now.guaranteed || $("fiveFeatured").checked;
  addEntry({ kind: "five", pity: at, name, featured }, at - now.pity, `★ ${name} recorded! Pity reset to 0.`);
  const m = document.createElement("div"); m.className = "meteor"; document.body.append(m); setTimeout(() => m.remove(), 1200);
  e.target.reset();
};
$("fiveName").onchange = e => { $("fiveFeatured").checked = !window.STANDARD_FIVES.includes(e.target.value); };
$("calForm").onsubmit = e => {
  e.preventDefault();
  addEntry({ kind: "set", pity: +$("calPity").value, pity4: +$("calPity4").value, guaranteed: $("calG").checked }, 0, "Pity updated");
};
$("undo").onclick = () => {
  const last = liveManual().pop(); if (!last) return;
  S.manual.splice(S.manual.lastIndexOf(last), 1);
  S.fates += last.spent?.fates || 0; S.primogems += last.spent?.primogems || 0;
  save(); render(); toast("Undone");
};
/* weapon banner logging: same fates and primogems, separate pity */
function addWEntry(entry, pulls, msg) {
  S.wmanual.push({ ...entry, at: new Date().toISOString(), spent: spend(pulls) });
  save(); render(); toast(msg);
}
const wHardHit = n => computeW().pity + n >= W_HARD && (toast("Pull 80 is always a 5★ weapon. Record it in the 5★ form."), true);
document.querySelectorAll("[data-wblank]").forEach(b => b.onclick = () => {
  const n = +b.dataset.wblank;
  if (!wHardHit(n)) addWEntry({ kind: "pulls", count: n, rarity: 3 }, n, `Logged ${n} weapon pull${n > 1 ? "s" : ""}`);
});
$("wGot4").onclick = () => { if (!wHardHit(1)) addWEntry({ kind: "pulls", count: 1, rarity: 4 }, 1, "Logged a 4★ on the weapon banner"); };
$("wFiveForm").onsubmit = e => {
  e.preventDefault();
  const at = +$("wFivePity").value, now = computeW();
  if (at <= now.pity) return toast(`You're already at ${now.pity}, so the 5★ must be on ${now.pity + 1} or later.`);
  const name = $("wFiveName").value.trim(), chosen = now.fate === 1 || $("wFiveChosen").checked;
  addWEntry({ kind: "five", pity: at, name, chosen }, at - now.pity, `${name} recorded. Weapon pity reset to 0.`);
  const m = document.createElement("div"); m.className = "meteor"; document.body.append(m); setTimeout(() => m.remove(), 1200);
  e.target.reset();
};
$("wCalForm").onsubmit = e => {
  e.preventDefault();
  addWEntry({ kind: "set", pity: +$("wCalPity").value, pity4: +$("wCalPity4").value, fate: $("wCalFate").checked ? 1 : 0 }, 0, "Weapon pity updated");
};
$("wUndo").onclick = () => {
  const last = liveWManual().pop(); if (!last) return;
  S.wmanual.splice(S.wmanual.lastIndexOf(last), 1);
  S.fates += last.spent?.fates || 0; S.primogems += last.spent?.primogems || 0;
  save(); render(); toast("Undone");
};
["primos", "fates"].forEach(id => $(id).oninput = e => {
  S[id === "primos" ? "primogems" : "fates"] = Math.max(0, Math.floor(+e.target.value || 0));
  S.resourcesAt = new Date().toISOString(); save(); render();
});
$("incSelf").value = S.income.self;
$("incSelf").oninput = e => { S.income.self = Math.max(0, Math.floor(+e.target.value || 0)); save(); render(); };
$("incCommissions").value = S.income.commissions;
$("incCommissions").oninput = e => { S.income.commissions = Math.max(0, Math.floor(+e.target.value || 0)); save(); render(); };
/* Abyss: stars per floor */
const selectHtml = (attr, label, options, value) => `<label class="pick">${label}<select ${attr}>${options.map(([v, t]) => `<option value="${v}"${v === value ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
$("abyssPick").innerHTML = [9, 10, 11, 12].map(f => selectHtml(`data-floor="${f}"`, `Floor ${f}`,
  [[0, "not doing"], [3, "3★ · 50"], [6, "6★ · 100"], [9, "9★ · 200"]], S.income.abyss[f] || 0)).join("");
$("abyssPick").onchange = e => { S.income.abyss[e.target.dataset.floor] = +e.target.value; save(); render(); };
/* Theater: difficulty, how far you get, Lunar's Arcana challenges */
function theaterPick() {
  const t = S.income.theater, max = THEATER_MODES[t.mode];
  let run = 0;
  $("theaterPick").innerHTML =
    selectHtml('data-t-field="mode"', "Difficulty", Object.keys(THEATER_MODES).map(m => [m, `${m} · ${THEATER_MODES[m]} acts`]), t.mode) +
    selectHtml('data-t-field="acts"', "I clear up to", [[0, "not doing"], ...Array.from({ length: max }, (_, i) => [i + 1, `Act ${i + 1} · ${run += ACT_PRIMOS[i]}`])], t.acts) +
    (t.mode === "Lunar" ? selectHtml('data-t-field="arcana"', "Arcana challenges", [[0, "none"], [1, "1 · 100"], [2, "2 · 200"]], t.arcana) : "");
}
$("theaterPick").onchange = e => {
  const t = S.income.theater, f = e.target.dataset.tField;
  t[f] = f === "mode" ? e.target.value : +e.target.value;
  if (f === "mode") t.acts = THEATER_MODES[t.mode];       /* new difficulty: assume a full clear, adjust if not */
  theaterPick(); save(); render();
};
theaterPick();
/* shop fates */
$("shopPick").innerHTML = selectHtml("data-shop", "Fates I buy each month", [0, 1, 2, 3, 4, 5].map(n => [n, n ? `${n} · ${n * 75} Stardust` : "none"]), S.income.shop);
$("shopPick").onchange = e => { S.income.shop = +e.target.value; save(); render(); };
/* will do / done / skip for each cycle */
$("planner").addEventListener("click", e => {
  const b = e.target.closest(".seg button"); if (!b) return;
  if (b.dataset.state === "will") delete S.plan[b.dataset.key]; else S.plan[b.dataset.key] = b.dataset.state;
  save(); render();
});
$("incWelkin").checked = S.income.welkin;
$("incWelkin").onchange = e => { S.income.welkin = e.target.checked; save(); render(); };
$("dailyClaim").onchange = e => {
  const k = dailyKey(Date.now());
  if (e.target.checked) S.claimed[k] = true; else delete S.claimed[k];
  save(); render();
};
$("extraDay").value = dayStr(gameDay(Date.now()));
$("extraDay").min = dayStr(gameDay(Date.now()));
$("extraForm").onsubmit = e => {
  e.preventDefault();
  const day = dayOf($("extraDay").value), amount = Math.floor(+$("extraAmt").value || 0);
  if (!amount || isNaN(day)) return;
  if (day < gameDay(Date.now())) return toast("That day has passed. Add it to your primogem total instead.");
  S.extras.push({ id: Date.now(), day, amount, note: $("extraNote").value.trim() });
  save(); render(); toast(`+${fmt(amount)} added to your forecast`);
  $("extraAmt").value = ""; $("extraNote").value = "";
};
$("extraList").onclick = e => {
  const b = e.target.closest("button[data-id]"); if (!b) return;
  S.extras = S.extras.filter(x => x.id !== +b.dataset.id);
  save(); render();
};
S.extras = S.extras.filter(x => x.day >= gameDay(Date.now()));
/* forget ticks from past days and plans for cycles that are over */
S.claimed = S.claimed[dailyKey(Date.now())] ? { [dailyKey(Date.now())]: true } : {};
const liveKeys = new Set(Object.keys(MONTHLY).flatMap(k => cycles(k, Date.now() + 400 * DAY).map(c => c.key)));
S.plan = Object.fromEntries(Object.entries(S.plan).filter(([k]) => liveKeys.has(k)));
$("targetSel").onchange = e => { S.target = e.target.value; save(); render(); };
$("codex").onclick = e => {
  const b = e.target.closest(".char"); if (!b) return;
  const c = byName[b.dataset.name];
  if (LOCKED) return;
  if (!targets.has(c.name)) return toast(`${c.name} isn't on a current or upcoming banner.`);
  S.target = c.name; save(); render(); toast(`Now aiming for ${c.name} ✨`);
  $("targetPanel").scrollIntoView();
};
$("search").oninput = e => { filt.q = e.target.value.trim().toLowerCase(); renderCodex(); };
$("fRegion").onchange = e => { filt.region = e.target.value; renderCodex(); };
$("export").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: "application/json" }));
  a.download = "wish-backup.json"; a.click(); URL.revokeObjectURL(a.href);
};
$("import").onchange = async e => {
  try {
    const d = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(d.manual)) throw new Error("not a backup");
    S = { ...defaults, ...d }; save(); render(); toast("Backup restored");
  } catch { toast("That file isn't a wish backup."); }
  e.target.value = "";
};

/* ---------- setup ---------- */
const fiveStars = chars.filter(c => c.rarity === 5).sort((a, b) => a.name.localeCompare(b.name));
const opts = list => list.map(c => `<option value="${esc(c.name)}">${esc(c.name)} (${c.element})</option>`).join("");
$("targetSel").innerHTML = `<option value="">Choose a banner character…</option>` +
  banners.map(x => `<optgroup label="${esc(x.label)}">${opts(x.five.map(n => byName[n]))}</optgroup>`).join("");
$("fiveName").innerHTML = `<option value="">Choose…</option>` + opts(fiveStars.filter(c => !c.upcoming && !["Traveler", "Wonderland Manekin", "Aloy"].includes(c.name)));
$("ownName").innerHTML = `<option value="">Choose…</option>` + opts(chars.filter(c => !c.upcoming).sort((a, b) => a.name.localeCompare(b.name)));
$("ownCons").innerHTML = [0, 1, 2, 3, 4, 5, 6].map(i => `<option value="${i}">C${i}</option>`).join("");
$("fRegion").innerHTML = `<option value="">All regions</option>` + [...new Set(chars.map(c => c.region))].map(r => `<option>${r}</option>`).join("");
pills($("fElement"), "element", [["", "All"], ...["Pyro", "Hydro", "Anemo", "Electro", "Dendro", "Cryo", "Geo"].map(e => [e, e, `var(--${e})`])]);
pills($("fRarity"), "rarity", [["", "Any ★"], ["5", "5★"], ["4", "4★"]]);
pills($("mElement"), "element", [["", "All"], ...["Pyro", "Hydro", "Anemo", "Electro", "Dendro", "Cryo", "Geo"].map(e => [e, e, `var(--${e})`])], mf, renderRoster);
pills($("mRarity"), "rarity", [["", "Any ★"], ["5", "5★"], ["4", "4★"]], mf, renderRoster);

/* charts are drawn to fit their box, so redraw when the width changes (e.g. phone rotated) */
let lastWidth = innerWidth, resizeTimer;
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (innerWidth !== lastWidth) { lastWidth = innerWidth; render(); } }, 200);
});

/* highlight the nav link of the section in view, and keep it visible in the scrolling bar */
const navLinks = [...document.querySelectorAll("#sidenav a")];
const spy = new IntersectionObserver(entries => entries.forEach(en => {
  if (!en.isIntersecting) return;
  navLinks.forEach(a => a.classList.toggle("active", a.hash === "#" + en.target.id));
  const on = navLinks.find(a => a.hash === "#" + en.target.id), bar = $("sidenav");
  if (on) bar.scrollTo({ left: on.offsetLeft - bar.clientWidth / 2 + on.offsetWidth / 2, behavior: "smooth" });
}), { rootMargin: "-45% 0px -50% 0px" });
navLinks.forEach(a => { const sec = document.querySelector(a.hash); if (sec) spy.observe(sec); });

render();
if (tokenState === "bad") toast("Your GitHub token has expired or was revoked. Unlock with a new one.");
if (tokenState === "offline") toast("Couldn't reach GitHub to check your token, so editing is locked. Reload to try again.");
})();
