"use strict";
/* Dashboard Liga Indonesia — slide 12 detik per grup klasemen
   (Championship Grup A->B, Liga Nusantara Grup A->B->C),
   polling data.json tiap menit, tanpa klik. */

const ROTATE_MS = 12000;
// Liga multi-grup (Championship, Liga Nusantara) total tampil 20 detik,
// dibagi rata ke slide tiap grup di panel klasemen saja.
const GROUP_TOTAL_MS = 20000;
const POLL_MS = Math.max(1000, parseInt(new URLSearchParams(location.search).get("pollms") || "60000", 10) || 60000);
const params = new URLSearchParams(location.search);

const state = {
  data: null,
  leagueIndex: Math.max(0, parseInt(params.get("league") || "0", 10) || 0),
  groupIndex: {}, // key liga -> grup berikutnya yang ditampilkan
  startedAt: Date.now(),
  fetchFailed: false,
};
if (params.get("group")) {
  state.forcedGroup = parseInt(params.get("group"), 10) || 0;
}

const $ = (id) => document.getElementById(id);
/* Gambar ileague.id kadang gagal sesaat: coba sekali lagi sebelum fallback. */
window.__imgRetry = function (el, fallback) {
  if (!el.dataset.retried) {
    el.dataset.retried = "1";
    const src = el.src.split("?")[0];
    setTimeout(() => { el.src = src + "?r=" + Date.now(); }, 800);
  } else if (fallback) {
    el.onerror = null;
    el.src = fallback;
    el.classList.add("crest");
  } else {
    el.style.visibility = "hidden";
  }
};

const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
const longClass = (name, limit) => (String(name || "").length > limit ? " long" : "");

/* ---------- Skala 16:9 ke ukuran TV apa pun ---------- */
function fitStage() {
  const scale = Math.min(innerWidth / 1920, innerHeight / 1080);
  $("stage").style.transform = `translate(-50%, -50%) scale(${scale})`;
}
addEventListener("resize", fitStage);
fitStage();

/* ---------- Jam WIB ---------- */
const clockFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit",
  second: "2-digit", hour12: false,
});
const dateFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta", weekday: "long", day: "numeric",
  month: "long", year: "numeric",
});
function todayWIB() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  return parts; // YYYY-MM-DD
}
function tickClock() {
  const now = new Date();
  $("clock").textContent = clockFmt.format(now).replace(/\./g, ":") + " WIB";
  $("date-line").textContent = dateFmt.format(now);
}
setInterval(tickClock, 1000);
tickClock();

/* ---------- Zona klasemen per liga ---------- */
function zoneClass(leagueKey, pos, total) {
  switch (leagueKey) {
    case "super":
      if (pos >= total - 2) return "zone-down"; // 3 terbawah degradasi
      return "";
    case "championship":
      if (pos === 1) return "zone-up"; // final + promosi
      if (pos === 2) return "zone-playoff"; // playoff promosi
      if (pos === total) return "zone-down"; // degradasi
      if (pos === total - 1) return "zone-down-soft"; // playoff degradasi
      return "";
    case "nusantara":
      if (pos <= 2) return "zone-up"; // babak 8 besar
      if (pos === 3) return "zone-maybe"; // peluang peringkat 3 terbaik
      return "";
    case "women":
      if (pos <= 4) return "zone-up"; // semifinal
      return "";
    case "cup":
      if (pos === 1) return "zone-up"; // juara grup lolos 12 besar
      return "";
    default:
      return "";
  }
}
const ZONE_LEGENDS = {
  super: [["#22c55e", "Pemuncak"], ["#ef4444", "Zona degradasi"]],
  championship: [
    ["#22c55e", "Final & promosi"], ["#38bdf8", "Playoff promosi"],
    ["rgba(239,68,68,.45)", "Playoff degradasi"], ["#ef4444", "Degradasi"],
  ],
  nusantara: [["#22c55e", "Babak 8 besar"], ["#f59e0b", "Peluang 3 terbaik"]],
  women: [["#22c55e", "Zona semifinal"]],
  cup: [["#22c55e", "Juara grup • lolos 12 besar"]],
};

/* ---------- Render ---------- */
function formDots(form) {
  return `<span class="st-form">${(form || [])
    .slice(-5)
    .map((f) => `<span class="form-dot form-${f}">${f}</span>`)
    .join("")}</span>`;
}

function standingsRow(league, row, total, leaderPoints, delay, twoCol) {
  const zone = zoneClass(league.key, row.pos, total);
  const barPct = leaderPoints > 0
    ? Math.max(0, Math.min(100, (row.points / leaderPoints) * 100))
    : 0;
  const deduct = row.deduction
    ? ` <span class="deduct">(${row.deduction})</span>` : "";
  const cols = twoCol
    ? "32px 40px 1fr 42px 112px 56px"
    : "48px 56px 1fr 54px 64px 150px 78px";
  return `
  <div class="st-row ${zone} ${row.pos === 1 ? "leader" : ""}"
       style="flex:1;grid-template-columns:${cols};animation-delay:${delay}ms">
    <span class="st-pos">${row.pos}</span>
    <img class="st-logo" src="${esc(row.logo)}" alt="" loading="eager"
         onerror="__imgRetry(this)">
    <span class="st-club${longClass(row.club, twoCol ? 21 : 30)}">${esc(row.club)}${deduct}</span>
    ${twoCol ? "" : `<span class="st-num" title="Main">${row.played}</span>`}
    <span class="st-num" title="Selisih gol">${row.gd > 0 ? "+" : ""}${row.gd}</span>
    ${formDots(row.form)}
    <span class="st-points">${row.points}</span>
    <span class="points-bar" style="width:${barPct}%"></span>
  </div>`;
}

function renderStandings(league, group) {
  if (league.key === "cup") {
    // Cup sudah masuk babak gugur: panel jadi bagan, bukan klasemen.
    $("standings-title").textContent = "Bagan";
    $("standings-group").textContent = "Babak Gugur";
    const knockout = league.matches.filter((m) => m.date >= "2027-01-01");
    const winners = knockout
      .filter((m) => m.status === "finished")
      .map((m) => (m.score_home > m.score_away ? m.home : m.away));
    const card = (m) => `
      <div class="ko-card">
        <div class="ko-team"><img class="st-logo" src="${esc(m.home_logo)}" alt=""
             onerror="__imgRetry(this)"><span>${esc(m.home)}</span>
             ${m.status !== "scheduled" ? `<b>${m.score_home}</b>` : ""}</div>
        <div class="ko-mid">${m.status === "scheduled"
          ? `${esc(m.date.slice(8, 10))} Jan • ${esc(m.time || "")} WIB`
          : m.status === "live" ? "LIVE" : "FT"}</div>
        <div class="ko-team"><img class="st-logo" src="${esc(m.away_logo)}" alt=""
             onerror="__imgRetry(this)"><span>${esc(m.away)}</span>
             ${m.status !== "scheduled" ? `<b>${m.score_away}</b>` : ""}</div>
      </div>`;
    // Hasil undian 8 besar (10 Des 2026): Persib & Borneo lolos langsung,
    // 6 pemenang 12 besar mengisi slot lainnya. 26-27 Jan 2027, satu leg.
    const win = (home) => {
      const m = knockout.find((x) => x.home === home);
      if (!m) return `Pemenang ${home}…`;
      if (m.status === "finished")
        return m.score_home > m.score_away ? m.home : m.away;
      const short = (n) => n.replace(/ (FC|UNITED BANTEN FC|JAKARTA|LAMPUNG FC|TORNADO FC|KEDIRI)$/, "");
      return `Pemenang ${short(m.home)} / ${short(m.away)}`;
    };
    const qf = [
      ["BORNEO FC", win("PSM MAKASSAR")],
      [win("PERSIJA JAKARTA"), win("AREMA FC")],
      [win("KENDAL TORNADO FC"), "PERSIB BANDUNG"],
      [win("PERSIKAD"), win("MADURA UNITED FC")],
    ];
    const qfCard = (pair, i) => `
      <div class="ko-card qf">
        <div class="ko-mid qf-label">QF${i + 1} • 26-27 Jan 2027</div>
        <div class="ko-team qf-team"><span>${esc(pair[0])}</span></div>
        <div class="ko-team qf-team"><span>${esc(pair[1])}</span></div>
      </div>`;
    $("standings").innerHTML = `
      <div class="ko-bracket">
        <div class="ko-col">
          <div class="ko-title">12 BESAR</div>
          ${knockout.map(card).join("")}
        </div>
        <div class="ko-arrow">›</div>
        <div class="ko-col ko-next">
          <div class="ko-title">8 BESAR</div>
          ${qf.map(qfCard).join("")}
          <div class="ko-note">Persib &amp; Borneo lolos langsung • semifinal 21 Apr • final 19 Mei 2027</div>
        </div>
      </div>`;
    $("zone-legend").innerHTML = "";
    return;
  }
  $("standings-title").textContent = "Klasemen";
  const rows = group.standings;
  const leaderPoints = rows.length ? rows[0].points : 0;
  $("standings-group").textContent = league.groups.length > 1
    ? `${group.name} • ${league.groups.indexOf(group) + 1}/${league.groups.length}`
    : (group.name || league.full_name);
  const box = $("standings");
  if (rows.length > 10) {
    const half = Math.ceil(rows.length / 2);
    const col = (slice, offset) =>
      `<div style="display:flex;flex-direction:column;height:100%">` +
      slice.map((row, i) =>
        `<div style="flex:1;display:flex;flex-direction:column;justify-content:stretch">
           ${standingsRow(league, row, rows.length, leaderPoints,
             (offset + i) * 45, true)}
         </div>`).join("") +
      `</div>`;
    box.innerHTML =
      `<div class="standings-cols">${col(rows.slice(0, half), 0)}` +
      `${col(rows.slice(half), half)}</div>`;
  } else {
    box.innerHTML =
      `<div class="standings-single">` +
      rows.map((row, i) =>
        `<div style="flex:1;display:flex;flex-direction:column">
           ${standingsRow(league, row, rows.length, leaderPoints, i * 45, false)}
         </div>`).join("") +
      `</div>`;
  }
  $("zone-legend").innerHTML = (ZONE_LEGENDS[league.key] || [])
    .map(([color, label]) =>
      `<span><i style="background:${color}"></i>${esc(label)}</span>`)
    .join("");
}

function matchCentre(match) {
  if (match.status === "finished") {
    return `<span class="match-centre">${match.score_home} - ${match.score_away}</span>`;
  }
  if (match.status === "live") {
    return `<span class="match-centre live">${match.score_home} - ${match.score_away}</span>`;
  }
  return `<span class="match-centre time">${esc(match.time || "—")}</span>`;
}

function renderMatches(league) {
  const today = todayWIB();
  const todays = league.matches.filter((m) => m.date === today);
  let shown, title, dateLabel;
  if (todays.length) {
    shown = todays;
    title = todays.some((m) => m.status !== "scheduled")
      ? "Hasil Hari Ini" : "Jadwal Hari Ini";
    dateLabel = dateFmt.format(new Date());
  } else {
    const upcoming = league.matches.filter((m) => m.date > today);
    const nextDate = upcoming.length ? upcoming[0].date : null;
    shown = nextDate ? upcoming.filter((m) => m.date === nextDate) : [];
    title = "Jadwal Terdekat";
    dateLabel = nextDate
      ? new Intl.DateTimeFormat("id-ID", {
          weekday: "long", day: "numeric", month: "long", year: "numeric",
          timeZone: "UTC",
        }).format(new Date(nextDate + "T00:00:00Z"))
      : "";
  }
  $("matches-title").textContent = title;
  $("matches-date").textContent = dateLabel;
  const box = $("matches");
  if (!shown.length) {
    box.innerHTML = `<div class="match-empty">Belum ada jadwal terdekat</div>`;
    return;
  }
  const side = $("side-column");
  side.className = side.className.replace(/\bmatches-\d+\b/g, "").trim();
  side.classList.add(`matches-${Math.min(shown.length, 8)}`);
  side.classList.toggle("many-matches", shown.length > 4);
  box.classList.toggle("compact", shown.length > 4);
  box.innerHTML = shown.map((m, i) => `
    <div class="match-row" style="animation-delay:${i * 60}ms">
      <span class="match-team home${longClass(m.home, 18)}">${esc(m.home)}</span>
      <img class="match-logo" src="${esc(m.home_logo)}" alt=""
           onerror="__imgRetry(this)">
      ${matchCentre(m)}
      <img class="match-logo" src="${esc(m.away_logo)}" alt=""
           onerror="__imgRetry(this)">
      <span class="match-team${longClass(m.away, 18)}">${esc(m.away)}</span>
    </div>${shown.length <= 2 && m.venue
      ? `<div class="match-venue">${esc(m.venue)}</div>` : ""}`).join("");
}

function renderScorers(league) {
  const [first, ...rest] = league.top_scorers;
  if (!first) { $("scorers").innerHTML = ""; return; }
  const heroImg = first.photo
    ? `<img class="photo" src="${esc(first.photo)}" alt="${esc(first.name)}"
            onerror="if(this.dataset.retried){this.classList.add('crest-fallback');this.classList.remove('photo')}__imgRetry(this,'${esc(first.club_logo)}')">`
    : `<img class="crest-fallback" src="${esc(first.club_logo)}" alt="">`;
  const rows = rest.slice(0, 4).map((s, i) => {
    const img = s.photo
      ? `<img class="scorer-photo" src="${esc(s.photo)}" alt="${esc(s.name)}"
              onerror="__imgRetry(this,'${esc(s.club_logo)}')">`
      : `<img class="scorer-photo crest" src="${esc(s.club_logo)}" alt="">`;
    return `
    <div class="scorer-row" style="animation-delay:${120 + i * 70}ms">
      <span class="scorer-pos">${s.pos}</span>
      ${img}
      <span>
        <span class="scorer-name${s.name.length > 12 ? " xlong" : longClass(s.name, 9)}">${esc(s.name)}</span>
        <div class="scorer-club">${esc(s.club || "")}</div>
      </span>
      <span class="scorer-goals">${s.goals}</span>
    </div>`;
  }).join("");
  $("scorers").innerHTML = `
    <div class="scorer-hero">
      ${heroImg}
      <div class="hero-info">
        <span class="hero-rank">#1 TOP SKOR</span>
        <div class="hero-name${longClass(first.name, 9)}">${esc(first.name)}</div>
        <div class="hero-club">${esc(first.club || "")}</div>
        <div class="hero-goals">${first.goals} gol</div>
      </div>
    </div>
    <div class="scorer-list">${rows}</div>`;
}

function renderTicker(data) {
  const items = [];
  for (const league of data.leagues) {
    for (const n of (league.news || []).slice(0, 5)) {
      items.push(
        (league.logo
          ? `<img class="tick-logo" src="${esc(league.logo)}" alt="">`
          : "") + `${esc(n.title)}`);
    }
  }
  if (!items.length) {
    items.push("Berita liga Indonesia segera hadir");
  }
  // Sisipan tiap 7 berita lewat.
  const withPromo = [];
  items.forEach((item, i) => {
    withPromo.push(item);
    if ((i + 1) % 7 === 0) {
      withPromo.push(
        '<span class="tick-promo">Baca berita selengkapnya di ileague.id</span>');
    }
  });
  const line = withPromo.join('<span class="tick-sep">•</span>');
  const ticker = $("ticker");
  ticker.innerHTML =
    `<span>${line}</span><span class="tick-sep">•</span><span>${line}</span>`;
  const chars = withPromo.join("").length;
  ticker.style.animationDuration = `${Math.max(75, Math.round(chars / 22))}s`;
}

function renderDataLine() {
  const el = $("data-line");
  if (!state.data) return;
  const when = new Date(state.data.generated_at);
  const label = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta", day: "numeric", month: "short",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(when).replace(/\./g, ":");
  el.textContent = state.fetchFailed
    ? `data per ${label} WIB • menunggu koneksi`
    : `data per ${label} WIB • ileague.id`;
  el.classList.toggle("stale", state.fetchFailed);
}

function currentLeague() {
  return state.data.leagues[state.leagueIndex % state.data.leagues.length];
}

function render(animate) {
  if (!state.data) return;
  const league = currentLeague();
  const groupIdx = state.forcedGroup != null
    ? state.forcedGroup % league.groups.length
    : (state.groupIndex[league.key] || 0) % league.groups.length;
  const group = league.groups[groupIdx];

  $("league-name").textContent = league.name;
  const logoEl = $("league-logo");
  if (league.logo && logoEl.getAttribute("src") !== league.logo) {
    logoEl.style.visibility = "visible";
    logoEl.src = league.logo;
  }
  $("league-subtitle").textContent = league.key === "cup"
    ? league.full_name + " • Babak 12 Besar"
    : league.full_name + (group.name ? ` • ${group.name}` : "") +
      (league.current_week ? ` • Pekan ${league.current_week}` : "");
  $("league-accent").style.background = league.accent;
  $("progress").style.background = league.accent;
  $("league-segments").innerHTML = state.data.leagues.map((l, i) =>
    `<span class="segment ${i === state.leagueIndex ? "active" : ""}">${esc(l.name)}</span>`
  ).join("");

  renderStandings(league, group);
  renderMatches(league);
  renderScorers(league);
  renderDataLine();

  if (animate) {
    const content = $("content");
    content.classList.remove("switching");
    void content.offsetWidth; // restart animasi
    content.classList.add("switching");
  }
}

/* Slide grup di liga yang sama: hanya panel klasemen yang berganti,
   header, jadwal, dan top skor tetap diam. */
function renderGroupSlide() {
  const league = currentLeague();
  const groupIdx = (state.groupIndex[league.key] || 0) % league.groups.length;
  const group = league.groups[groupIdx];
  $("league-subtitle").textContent =
    league.full_name + (group.name ? ` • ${group.name}` : "") +
    (league.current_week ? ` • Pekan ${league.current_week}` : "");
  renderStandings(league, group);
  const panel = $("standings-panel");
  panel.classList.remove("switching");
  void panel.offsetWidth; // restart animasi
  panel.classList.add("switching");
}

/* ---------- Rotasi ---------- */
function advance() {
  const league = currentLeague();
  const groupIdx = (state.groupIndex[league.key] || 0) % league.groups.length;
  state.startedAt = Date.now();
  if (league.key !== "cup" && groupIdx < league.groups.length - 1) {
    // Masih ada grup lain di liga ini: hanya klasemen yang slide.
    state.groupIndex[league.key] = groupIdx + 1;
    renderGroupSlide();
  } else {
    // Grup terakhir selesai: reset ke Grup A, lanjut liga berikutnya.
    state.groupIndex[league.key] = 0;
    state.leagueIndex = (state.leagueIndex + 1) % state.data.leagues.length;
    render(true);
  }
}

setInterval(() => {
  if (!state.data || params.get("static") === "1") return;
  const elapsed = Date.now() - state.startedAt;
  const league = currentLeague();
  const groups = league.key === "cup" ? 1 : league.groups.length;
  const duration = groups > 1 ? GROUP_TOTAL_MS / groups : ROTATE_MS;
  $("progress").style.width = Math.min(100, (elapsed / duration) * 100) + "%";
  if (elapsed >= duration) advance();
}, 100);

/* ---------- Ambil & polling data.json ---------- */
async function loadData(isPoll) {
  try {
    const resp = await fetch(`data.json?t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    const fresh = await resp.json();
    const changed = !state.data ||
      fresh.generated_at !== state.data.generated_at;
    state.fetchFailed = false;
    if (changed) {
      const first = !state.data;
      state.data = fresh;
      renderTicker(fresh);
      render(!first);
      if (first) {
        state.startedAt = Date.now();
        $("loading").classList.add("hidden");
      }
    } else if (isPoll) {
      renderDataLine();
    }
  } catch (err) {
    state.fetchFailed = true;
    if (state.data) {
      renderDataLine(); // tetap tampilkan data terakhir yang bagus
    } else {
      $("loading").textContent = "Menunggu data… periksa koneksi internet TV";
    }
  }
}

loadData(false);
if (params.get("poll") !== "0") {
  setInterval(() => loadData(true), POLL_MS);
}

/* Musik latar: coba putar otomatis, ulangi tiap ada interaksi
   (browser memblokir suara sebelum user berinteraksi). */
(function initBgm() {
  const bgm = document.getElementById("bgm");
  if (!bgm) return;
  bgm.volume = 0.5;
  const hint = document.getElementById("bgm-hint");
  bgm.addEventListener("playing", () => hint && hint.classList.add("hidden"));
  const tryPlay = () => { if (bgm.paused) bgm.play().catch(() => {}); };
  tryPlay();
  ["pointerdown", "keydown", "touchstart"].forEach((ev) =>
    window.addEventListener(ev, tryPlay));
  setInterval(tryPlay, 15000);
})();

/* Anti-screensaver: TV menganggap halaman diam kalau tidak ada interaksi.
   Dua lapis: Wake Lock API + video mungil bisu yang loop terus
   (browser/TV menganggapnya "sedang memutar media", seperti nonton video). */
(function keepAwake() {
  let wakeLock = null;
  const requestWakeLock = async () => {
    try {
      if ("wakeLock" in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; });
      }
    } catch (err) { /* tidak didukung: andalkan video loop */ }
  };

  const vid = document.createElement("video");
  vid.muted = true; vid.volume = 0.01;
  vid.loop = true;
  vid.playsInline = true;
  vid.setAttribute("playsinline", "");
  vid.src = "data:video/mp4;base64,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";
  vid.style.cssText =
    "position:fixed;width:320px;height:180px;opacity:0.02;pointer-events:none;bottom:0;left:0;z-index:0";
  document.body.appendChild(vid);
  const playVid = () => { if (vid.paused) vid.play().catch(() => {}); };

  const arm = () => { requestWakeLock(); playVid(); };
  const armGesture = () => {
    arm();
    vid.muted = false; playVid();
    if (!document.fullscreenElement &&
        document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    try {
      if ("mediaSession" in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: "Dashboard Liga Indonesia", artist: "I.League" });
        navigator.mediaSession.playbackState = "playing";
      }
    } catch (err) {}
  };
  arm();
  ["pointerdown", "keydown", "touchstart"].forEach((ev) =>
    window.addEventListener(ev, armGesture));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") arm();
  });
  setInterval(arm, 20000);
})();

/* ---------- Refresh halaman tiap 25 menit (permintaan user) ----------
   Dicek berkala pakai jam dinding (timer panjang bisa ditahan browser TV),
   dan reload pakai penanda waktu supaya cache TV tidak menyajikan
   halaman lama. */
if (params.get("static") !== "1") {
  const REFRESH_MS =
    Math.max(5, parseInt(params.get("refreshsec") || "1500", 10) || 1500) * 1000;
  const loadedAt = Date.now();
  setInterval(() => {
    if (Date.now() - loadedAt >= REFRESH_MS) {
      const url = new URL(location.href);
      url.searchParams.set("r", String(Date.now()));
      location.replace(url.toString());
    }
  }, 15000);
}
