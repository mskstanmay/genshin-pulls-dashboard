"""Pull your account data from HoYoLAB's Battle Chronicle into hoyolab.js.

    pip install genshin
    python sync_hoyolab.py

Needs ltuid_v2 and ltoken_v2 in .env (copied from hoyolab.com cookies; .env is git-ignored),
or as LTUID_V2 / LTOKEN_V2 environment variables (the GitHub Action passes them from repo secrets).
The UID and nickname are left out on purpose, because the site is public.
"""
import asyncio
import json
import os
import pathlib
import re
from datetime import datetime, timezone

import genshin

ROOT = pathlib.Path(__file__).resolve().parent
OUT = ROOT / "hoyolab.js"

# HoYoLAB name -> name used in CHARACTERS (data.js)
RENAME = {"Manekin": "Wonderland Manekin"}

# Oculi: (stat key, display name, region, total). Totals are community counts for the
# current version; HoYoverse doesn't publish them. Update when a patch adds more.
OCULI = [
    ("anemoculi", "Anemoculus", "Mondstadt", 65),
    ("geoculi", "Geoculus", "Liyue", 131),
    ("electroculi", "Electroculus", "Inazuma", 181),
    ("dendroculi", "Dendroculus", "Sumeru", 271),
    ("hydroculi", "Hydroculus", "Fontaine", 271),
    ("pyroculi", "Pyroculus", "Natlan", 271),
    ("lunoculi", "Lunoculus", "Nod-Krai", 271),
    ("cryoculi", "Cryoculus", "Snezhnaya", 140),
]
WEAPON_TYPES = {1: "Sword", 10: "Catalyst", 11: "Claymore", 12: "Bow", 13: "Polearm"}
THEATER_MODES = {1: "Easy", 2: "Normal", 3: "Hard", 4: "Visionary", 5: "Lunar"}


def read_env():
    env = {k: os.environ[k.upper()] for k in ("ltuid_v2", "ltoken_v2") if os.environ.get(k.upper())}
    if env or not (ROOT / ".env").exists():
        return env
    for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


# what the page's Sync button may publish for visitors (publicState in app.js)
SHARED = ("primogems", "fates", "resourcesAt", "manual", "wmanual", "target", "income", "plan", "claimed", "extras")


def shared_state():
    """The state sent by the Sync button, or the one already published if this run didn't get any."""
    raw = os.environ.get("PAGE_STATE", "").strip()
    if raw:
        state = json.loads(raw)
        return {k: state[k] for k in SHARED if k in state}
    if not OUT.exists():
        return None
    found = re.search(r"window\.HOYOLAB = (\{.*\});", OUT.read_text(encoding="utf-8"), re.S)
    return json.loads(found[1]).get("shared") if found else None


def iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if dt else None


def plain(text):
    """Drop the game's <color> tags."""
    return re.sub(r"</?color[^>]*>", "", text or "").replace("\\n", "\n")


def stat(p):
    out = {"name": p.info.name, "value": str(p.final)}
    if str(p.add or "").strip():                       # base + bonus split, as HoYoLAB shows it
        out["base"], out["add"] = str(p.base), str(p.add)
    return out


def character(c):
    sets = {}
    for a in c.artifacts:
        sets.setdefault(a.set.name, {"count": 0, "effects": a.set.effects})["count"] += 1
    return {
        "name": RENAME.get(c.name, c.name),
        "element": c.element,
        "rarity": c.rarity,
        "level": c.level,
        "cons": c.constellation,
        "friendship": c.friendship,
        "art": c.display_image,
        "constellations": [{"name": k.name, "icon": k.icon, "on": k.activated, "effect": plain(k.effect)}
                           for k in sorted(c.constellations, key=lambda k: k.pos)],
        "weapon": {
            "name": c.weapon.name, "rarity": c.weapon.rarity, "level": c.weapon.level,
            "type": WEAPON_TYPES.get(c.weapon.type, ""), "ascension": c.weapon.ascension,
            "refinement": c.weapon.refinement, "icon": c.weapon.icon,
            "main": stat(c.weapon.main_stat),
            "sub": stat(c.weapon.sub_stat) if c.weapon.sub_stat else None,
        },
        "artifacts": [{
            "slot": a.pos_name, "name": a.name, "set": a.set.name, "rarity": a.rarity,
            "level": a.level, "icon": a.icon,
            "main": {"name": a.main_stat.info.name, "value": str(a.main_stat.value)},
            "subs": [{"name": s.info.name, "value": str(s.value), "rolls": s.times} for s in a.sub_stats],
        } for a in sorted(c.artifacts, key=lambda a: a.pos)],
        "sets": [{"name": name, "count": s["count"],
                  "bonuses": [plain(e.effect) for e in s["effects"] if e.required_piece_num <= s["count"]]}
                 for name, s in sets.items() if s["count"] >= 2],
        # the three active talents: Normal Attack, Elemental Skill, Elemental Burst
        "talents": [{"name": s.name, "level": s.level, "icon": s.icon} for s in c.skills if s.skill_type == 1][:3],
        "stats": [stat(p) for p in c.selected_properties],
    }


def abyss(a):
    return {
        "start": iso(a.start_time), "end": iso(a.end_time),
        "maxFloor": a.max_floor, "stars": a.total_stars,
        "battles": a.total_battles, "wins": a.total_wins,
        "floors": [{"floor": f.floor, "stars": f.stars, "max": f.max_stars,
                    "chambers": [ch.stars for ch in f.chambers]} for f in a.floors],
    }


def theater(t):
    if not t.datas:
        return None
    d = max(t.datas, key=lambda d: d.schedule.start_time)
    return {
        "start": iso(d.schedule.start_datetime), "end": iso(d.schedule.end_datetime),
        "played": d.has_data,
        "mode": THEATER_MODES.get(d.stats.difficulty, str(d.stats.difficulty)) if d.has_data else None,
        "acts": d.stats.best_record, "medals": d.stats.medal_num,
        "flowers": d.stats.fantasia_flowers_used, "arcana": d.stats.lunar_arcana_completed,
        "stellas": d.stats.star_challenge_stellas,
    }


def stygian_season(s):
    def mode(data):
        if not data.has_data or not data.best_record:
            return None
        return {"difficulty": data.best_record.difficulty, "seconds": data.best_record.time_used,
                "fights": [{"name": ch.name, "seconds": ch.time_used,
                            "team": [m.name for m in ch.team]} for ch in data.challenges]}
    return {"name": s.season.name, "start": iso(s.season.start_at), "end": iso(s.season.end_at),
            "solo": mode(s.single_player), "coop": mode(s.multi_player)}


async def main():
    env = read_env()
    client = genshin.Client({"ltuid_v2": env["ltuid_v2"], "ltoken_v2": env["ltoken_v2"]},
                            game=genshin.Game.GENSHIN)
    accounts = [a for a in await client.get_game_accounts() if a.game == genshin.Game.GENSHIN]
    acc = max(accounts, key=lambda a: a.level)          # your main account
    uid = acc.uid

    user = await client.get_genshin_user(uid)
    chars = await client.get_genshin_detailed_characters(uid)
    out = {
        "syncedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "server": acc.server,
        "account": {"ar": acc.level, "days": user.stats.days_active,
                    "achievements": user.stats.achievements,
                    "waypoints": user.stats.unlocked_waypoints, "domains": user.stats.unlocked_domains},
        "oculi": [{"name": name, "region": region, "found": getattr(user.stats, key, 0), "total": total}
                  for key, name, region, total in OCULI],
        "regions": [{"name": e.name, "explored": e.raw_explored / 10,
                     "areas": [{"name": a.name, "explored": a.raw_explored / 10} for a in e.area_exploration_list]}
                    for e in sorted(user.explorations, key=lambda e: e.id) if e.parent_id == 0 and e.raw_explored],
        "characters": [character(c) for c in chars.characters],
    }

    for name, call in [("abyss", lambda: client.get_genshin_spiral_abyss(uid)),
                       ("theater", lambda: client.get_imaginarium_theater(uid)),
                       ("stygian", lambda: client.get_stygian_onslaught(uid))]:
        try:
            raw = await call()
            out[name] = (abyss(raw) if name == "abyss" else theater(raw) if name == "theater"
                         else [stygian_season(s) for s in raw[:2]])
        except Exception as e:                           # one locked mode shouldn't stop the sync
            print(f"  {name}: skipped ({type(e).__name__}: {e})")
            out[name] = None

    shared = shared_state()
    if shared is not None:
        out["shared"] = shared

    OUT.write_text("/* Written by sync_hoyolab.py from HoYoLAB's Battle Chronicle. Don't edit by hand. */\n"
                   "window.HOYOLAB = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n",
                   encoding="utf-8")
    known = set(re.findall(r'\{ name: "([^"]+)"', (ROOT / "data.js").read_text(encoding="utf-8")))
    unknown = [c["name"] for c in out["characters"] if c["name"] not in known]
    print(f"Synced {len(out['characters'])} characters, AR {acc.level} -> {OUT.name}")
    if unknown:
        print("Not in CHARACTERS in data.js (add them):", ", ".join(unknown))


if __name__ == "__main__":
    asyncio.run(main())
