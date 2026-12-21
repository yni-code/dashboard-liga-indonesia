#!/usr/bin/env python3
"""
Ambil data dashboard liga Indonesia dari ileague.id -> data.json

Sumber per liga (halaman publik ileague.id):
  - Klasemen   : /table/index/<SLUG>
  - Jadwal/hasil: /fixtures/index/<SLUG>[/<pekan>]  (pekan sebelum, berjalan, sesudah)
  - Top skor   : widget GOALS di /home/index/<SLUG>
  - Berita     : /news/index/<SLUG> (5 judul terbaru untuk ticker)
  - Foto pemain: /clubs/singleplayer/<SLUG>/<slug-pemain> (di-cache di data.json)

Hanya memakai standard library Python. Jalankan dari root project:
  python3 scripts/fetch_data.py
data.json hanya ditulis ulang kalau isinya benar-benar berubah
(generated_at tidak ikut dibandingkan), supaya workflow GitHub Actions
tidak commit tiap 15 menit saat tidak ada pertandingan.
"""

import html
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE = "https://ileague.id"
ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "data.json"
USER_AGENT = (
    "dashboard-liga-indonesia/1.0 "
    "(+https://github.com/yni-code/dashboard-liga-indonesia; "
    "dashboard TV informasi liga Indonesia)"
)
WIB = timezone(timedelta(hours=7))

LEAGUES = [
    {
        "key": "super",
        "name": "Super League",
        "full_name": "BRI Super League 2026-27",
        "slug": "BRI_SUPER_LEAGUE_2026-27",
        "comp_id": 95,
        "accent": "#22c55e",
    },
    {
        "key": "championship",
        "name": "Championship",
        "full_name": "Pegadaian Championship 2026-27",
        "slug": "PEGADAIAN_CHAMPIONSHIP_2026-27",
        "comp_id": 96,
        "accent": "#38bdf8",
    },
    {
        "key": "nusantara",
        "name": "Liga Nusantara",
        "full_name": "Liga Nusantara 2026-27",
        "slug": "LIGA_NUSANTARA_2026-27",
        "comp_id": 101,
        "accent": "#f59e0b",
    },
    {
        "key": "cup",
        "name": "I.League Cup",
        "full_name": "I.League Cup 2026-2027",
        "slug": "I.LEAGUE_CUP_2026-2027",
        "comp_id": 102,
        "accent": "#f43f5e",
    },
    {
        "key": "women",
        "name": "Women's League",
        "full_name": "Indonesia Women's League 2026-27",
        "slug": "INDONESIA_WOMENS_LEAGUE_2026-27",
        "comp_id": 97,
        "accent": "#ec4899",
    },
]

MONTHS_ID = {
    "januari": 1, "februari": 2, "maret": 3, "april": 4, "mei": 5,
    "juni": 6, "juli": 7, "agustus": 8, "september": 9, "oktober": 10,
    "november": 11, "desember": 12,
}
DATE_HEADING_RE = re.compile(
    r"(?:Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu),\s*"
    r"(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})"
)


def fetch(url, retries=3):
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=30) as resp:
                return resp.read().decode("utf-8", "replace")
        except Exception as err:  # noqa: BLE001 - retry semua kegagalan jaringan
            last_err = err
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"gagal mengambil {url}: {last_err}")


def url_exists(url):
    try:
        req = urllib.request.Request(
            url, headers={"User-Agent": USER_AGENT}, method="HEAD"
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            return resp.status == 200
    except Exception:  # noqa: BLE001
        return False


def text_of(fragment):
    return re.sub(
        r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))
    ).strip()


def logo_id(logo_url):
    m = re.search(r"/logo/\d+/h/\d+/([^./]+)\.", logo_url or "")
    return m.group(1) if m else None


def parse_standings(page):
    """Kembalikan (groups, club_by_logo_id)."""
    group_names = []
    for m in re.finditer(r">([^<>]*(?:Grup|GRUP)\s*[A-Z][^<>]*)<", page):
        name = text_of(m.group(1))
        if name and name not in group_names:
            group_names.append(name)

    groups = []
    club_by_logo = {}
    tables = re.findall(r"<table.*?</table>", page, re.S)
    for idx, table in enumerate(tables):
        rows = []
        for tr in re.findall(r"<tr.*?</tr>", table, re.S):
            cells = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
            if len(cells) < 10:
                continue
            values = [text_of(c) for c in cells]
            if not values[0].isdigit():
                continue
            imgs = re.findall(r'<img[^>]+src="([^"]+)"', tr)
            logo = imgs[0] if imgs else None
            club_raw = values[1]
            deduction = None
            m = re.search(r"\((-\d+)\)\s*$", club_raw)
            if m:
                deduction = int(m.group(1))
                club_raw = club_raw[: m.start()].strip()
            club = club_raw.rstrip("*").strip()
            form = [f for f in values[10].split() if f in ("W", "D", "L")] \
                if len(values) > 10 else []
            row = {
                "pos": int(values[0]),
                "club": club,
                "logo": logo,
                "played": int(values[2]),
                "won": int(values[3]),
                "drawn": int(values[4]),
                "lost": int(values[5]),
                "gf": int(values[6]),
                "ga": int(values[7]),
                "gd": int(values[8]),
                "points": int(values[9]),
                "form": form,
            }
            if deduction:
                row["deduction"] = deduction
            rows.append(row)
            if logo:
                club_by_logo[logo_id(logo)] = {"club": club, "logo": logo}
        if rows:
            name = group_names[idx] if idx < len(group_names) else ""
            groups.append({"name": name, "standings": rows})
    if not groups:
        raise RuntimeError("klasemen tidak ditemukan di halaman table")
    return groups, club_by_logo


def parse_fixtures(page, week):
    """Parse satu halaman fixtures; tanggal dari heading sebelum tiap laga."""
    matches = []
    # Token berurutan: heading tanggal ATAU tabel laga.
    token_re = re.compile(
        r"(?P<date>(?:Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu),\s*"
        r"\d{1,2}\s+[A-Za-z]+\s+\d{4})"
        r"|<table[^>]*>(?P<table>.*?)</table>",
        re.S,
    )
    current_date = None
    for m in token_re.finditer(page):
        if m.group("date"):
            dm = DATE_HEADING_RE.search(m.group("date"))
            day, month_name, year = dm.groups()
            month = MONTHS_ID.get(month_name.lower())
            if month:
                current_date = f"{int(year):04d}-{month:02d}-{int(day):02d}"
            continue
        table = m.group("table")
        for tr in re.findall(r"<tr.*?</tr>", table, re.S):
            cells = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
            if len(cells) < 6:
                continue
            values = [text_of(c) for c in cells]
            imgs = re.findall(r'<img[^>]+src="([^"]+)"', tr)
            home, away = values[0], values[4]
            if not home or not away or not current_date:
                continue
            centre = values[2]
            match = {
                "date": current_date,
                "week": week,
                "home": home,
                "home_logo": imgs[0] if len(imgs) > 0 else None,
                "away": away,
                "away_logo": imgs[1] if len(imgs) > 1 else None,
                "venue": values[5] or None,
                "status": "scheduled",
                "time": None,
                "score_home": None,
                "score_away": None,
            }
            score = re.match(r"(?:FT\s*)?(\d+)\s*[:\-]\s*(\d+)$", centre)
            kickoff = re.match(r"(\d{1,2})[:.](\d{2})$", centre)
            if centre.upper().startswith("FT") and score:
                match["status"] = "finished"
                match["score_home"] = int(score.group(1))
                match["score_away"] = int(score.group(2))
            elif kickoff:
                match["time"] = f"{int(kickoff.group(1)):02d}:{kickoff.group(2)}"
            elif score:  # skor tanpa FT = sedang berjalan / jeda
                match["status"] = "live"
                match["score_home"] = int(score.group(1))
                match["score_away"] = int(score.group(2))
            else:
                match["time"] = centre or None
            matches.append(match)
    return matches


def current_week(page):
    m = re.search(r'<option value="(\d+)"[^>]*selected', page)
    return int(m.group(1)) if m else None


# Foto manual dari user untuk pemain yang halaman ileague.id-nya error.
MANUAL_PHOTOS = {
    "balŠa_sekulic": "https://assets.ileague.id/uploads/images/player/95/11/PE26011898.jpg",
}


def parse_top_scorers(home_page, slug, club_by_logo, photo_cache):
    start = home_page.find('id="goals"')
    if start < 0:
        raise RuntimeError("widget GOALS tidak ditemukan di halaman home")
    end = home_page.find('id="assists"', start)
    pane = home_page[start:end if end > start else start + 20000]

    scorers = []
    item_re = re.compile(
        r'<span class="position">\s*(\d+)\s*</span>\s*'
        r'<a href="https://ileague\.id/clubs/singleplayer/[^/]+/([^"]+)">'
        r'(.*?)</a>\s*<span class="points">\s*(\d+)\s*</span>',
        re.S,
    )
    # Foto peringkat 1 ada di kartu besar sebelum daftar.
    hero_photo = None
    hero = re.search(
        r'uploads/images/player/[^"]+', pane[: pane.find('class="position"')]
        if 'class="position"' in pane else pane[:2000],
    )
    if hero:
        hero_photo = "https://assets.ileague.id/" + hero.group(0)

    for pos, player_slug, anchor, goals in item_re.findall(pane):
        club_logo_match = re.search(r'<img[^>]+src="([^"]+)"', anchor)
        club_logo = club_logo_match.group(1) if club_logo_match else None
        club_info = club_by_logo.get(logo_id(club_logo), {})
        photo = MANUAL_PHOTOS.get(player_slug) or photo_cache.get(player_slug)
        if photo is None:
            if int(pos) == 1 and hero_photo:
                photo = hero_photo
            else:
                photo = fetch_player_photo(slug, player_slug)
            if photo and not url_exists(photo):
                photo = None  # foto resmi belum tersedia -> fallback logo klub
        scorers.append(
            {
                "pos": int(pos),
                "name": text_of(anchor),
                "slug": player_slug,
                "club": club_info.get("club"),
                "club_logo": club_logo,
                "photo": photo,
                "goals": int(goals),
            }
        )
    if not scorers:
        raise RuntimeError("top skor tidak ditemukan di widget GOALS")
    return scorers[:5]


def fetch_player_photo(slug, player_slug):
    try:
        page = fetch(f"{BASE}/clubs/singleplayer/{slug}/"
                     + urllib.parse.quote(player_slug))
    except RuntimeError:
        return None
    m = re.search(r"https://assets\.ileague\.id/uploads/images/player/[^\"']+", page)
    return m.group(0) if m else None


def parse_news(page, limit=5):
    """Judul berita terbaru dari /news/index/<SLUG> (urut terbaru dulu)."""
    news = []
    seen = set()
    for block in page.split('class="post-item"')[1:]:
        m = re.search(
            r'<h2[^>]*>\s*<a href="https://ileague\.id/news/detail/([^"]+)">'
            r'(.+?)</a>', block, re.S)
        if not m or m.group(1) in seen:
            continue
        seen.add(m.group(1))
        title = text_of(m.group(2))
        when = re.search(
            r'fa-calendar[^>]*></i>\s*([^<]+?)&nbsp.*?fa-clock-o[^>]*></i>\s*([0-9:]+)',
            block, re.S)
        date = text_of(when.group(1)) if when else ""
        clock = when.group(2).strip() if when else ""
        news.append({"title": title, "date": date, "time": clock,
                     "url": f"{BASE}/news/detail/{m.group(1)}"})
        if len(news) >= limit:
            break
    return news


def load_existing():
    if OUTPUT.exists():
        try:
            return json.loads(OUTPUT.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            return None
    return None


def build_league(cfg, existing_league):
    slug = cfg["slug"]
    photo_cache = {}
    if existing_league:
        for scorer in existing_league.get("top_scorers", []):
            if scorer.get("photo"):
                photo_cache[scorer["slug"]] = scorer["photo"]

    table_page = fetch(f"{BASE}/table/index/{slug}")
    groups, club_by_logo = parse_standings(table_page)
    if len(groups) > 1:
        for i, group in enumerate(groups):
            if not group["name"]:
                group["name"] = f"Grup {chr(65 + i)}"
    time.sleep(0.3)

    fixtures_page = fetch(f"{BASE}/fixtures/index/{slug}")
    week = current_week(fixtures_page)
    matches = parse_fixtures(fixtures_page, week)
    # Pekan sebelum (hasil hari ini bila pekan baru sudah berganti)
    # dan pekan sesudah (jadwal terdekat bila pekan ini habis).
    for neighbour in (week - 1 if week else None, week + 1 if week else None):
        if neighbour and neighbour >= 1:
            time.sleep(0.3)
            try:
                page = fetch(f"{BASE}/fixtures/index/{slug}/{neighbour}")
                matches.extend(parse_fixtures(page, neighbour))
            except RuntimeError as err:
                print(f"  ! fixtures pekan {neighbour} dilewati: {err}",
                      file=sys.stderr)
    seen = set()
    unique_matches = []
    for match in sorted(matches, key=lambda m: (m["date"], m["time"] or "")):
        key = (match["date"], match["home"], match["away"])
        if key not in seen:
            seen.add(key)
            unique_matches.append(match)

    time.sleep(0.3)
    home_page = fetch(f"{BASE}/home/index/{slug}")
    top_scorers = parse_top_scorers(home_page, slug, club_by_logo, photo_cache)

    time.sleep(0.3)
    try:
        news = parse_news(fetch(f"{BASE}/news/index/{slug}"))
    except RuntimeError as err:
        print(f"  ! berita dilewati: {err}", file=sys.stderr)
        news = []
    if not news and existing_league:
        news = existing_league.get("news", [])

    return {
        **cfg,
        "logo": f"https://assets.ileague.id/assets/img/competition-logo/{cfg['comp_id']}.png",
        "current_week": week,
        "groups": groups,
        "matches": unique_matches,
        "top_scorers": top_scorers,
        "news": news,
    }


def main():
    existing = load_existing()
    existing_by_key = {}
    if existing:
        existing_by_key = {l["key"]: l for l in existing.get("leagues", [])}

    leagues = []
    failures = []
    for cfg in LEAGUES:
        print(f"Mengambil {cfg['name']} ({cfg['slug']}) ...")
        try:
            league = build_league(cfg, existing_by_key.get(cfg["key"]))
            leagues.append(league)
            total_clubs = sum(len(g["standings"]) for g in league["groups"])
            print(
                f"  ok: {len(league['groups'])} grup, {total_clubs} klub, "
                f"{len(league['matches'])} laga, "
                f"top skor {league['top_scorers'][0]['name']} "
                f"({league['top_scorers'][0]['goals']} gol)"
            )
        except Exception as err:  # noqa: BLE001
            failures.append(cfg["key"])
            print(f"  ! gagal: {err}", file=sys.stderr)
            if cfg["key"] in existing_by_key:
                print("  memakai data lama untuk liga ini", file=sys.stderr)
                leagues.append(existing_by_key[cfg["key"]])
        time.sleep(0.5)

    if len(leagues) < len(LEAGUES):
        print("Data tidak lengkap dan tidak ada cadangan; batal menulis.",
              file=sys.stderr)
        return 1

    payload = {
        "source": "ileague.id",
        "leagues": leagues,
    }
    if existing:
        comparable_old = {k: v for k, v in existing.items()
                          if k != "generated_at"}
        if comparable_old == payload:
            print("Tidak ada perubahan data; data.json tidak ditulis ulang.")
            return 0

    payload = {
        "generated_at": datetime.now(WIB).isoformat(timespec="seconds"),
        **payload,
    }
    OUTPUT.write_text(
        json.dumps(payload, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    print(f"data.json diperbarui ({payload['generated_at']})"
          + (f"; liga gagal: {', '.join(failures)}" if failures else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
