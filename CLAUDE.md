# Genshin pull tracker

Static page: open `index.html`. Tracks the Character Event Wish (limited 5★) pity, and the Weapon Event Wish pity separately.

## When the user sends a wish screenshot
1. Confirm it is the **Character Event Wish** history (this covers both "Character Event Wish" and "Character Event Wish-2") or the **Weapon Event Wish** history. Ignore the Standard and Chronicled banners. Weapon rows go in `LEDGER.weapon` (its own `syncedAt`, `baseline` with `fate` = Fate Points 0/1, and `pulls`); everything below applies to it the same way, except that a weapon 5★ needs `chosen: true/false` (was it the Epitomized Path weapon? ask if unsure) instead of `featured`.
2. Replace any rows marked `approx: true` with the real rows from the screenshot. Append the new rows to `pulls` in `data.js`, **oldest first** (the game lists newest first). Skip rows already stored. Identical timestamps are normal for 10-pulls, so compare the whole batch.
3. Each 5★ needs `featured: true/false` (false if in `STANDARD_FIVES` in `data.js`; ask if unsure).
4. If pages are missing between the stored pulls and the screenshot, ask for them. Don't guess.
5. On the first sync, set `baseline` to the state before the oldest stored pull. If history doesn't reach a previous 5★, ask for older pages or the user's current pity.
6. Set `syncedAt` to the current ISO time. This replaces anything logged by hand before it, so make sure `baseline` + `pulls` give the full current pity.
7. If primogems/fates are visible, set `resources: { primogems, fates, at }`.
8. Tell the user the resulting pity and guarantee status (for weapons: pity and whether they hold a Fate Point).

## When the user sends a character screenshot
Add or update the character in `roster` in `data.js`: `"Name": { level, cons, at: <current ISO time> }`, using the exact name from `CHARACTERS` in `data.js`. Only record what is visible; ask for a missing level or constellation. Page edits newer than `at` win.

All data lives in `data.js`: `LEDGER` (wishes, roster), `CHARACTERS` (one readable object per character, grouped by region), `BANNERS` and `STANDARD_FIVES`. Only `hoyolab.js` is separate, because the sync script rewrites it. New characters go in `CHARACTERS`; their portraits are found by name at `images/icon/<slug>.webp` and `images/card/<slug>.webp` (lower-case, dashes; add `card: false` if there's no card art). Banner line-ups and exact end times are `BANNERS`; the target list, countdowns, forecasts and header chip all come from it. The user plays on the Asia server (UTC+8), so wish timestamps are server time.

## HoYoLAB sync (characters, builds, exploration, endgame)
When the user asks to sync HoYoLAB / their characters / Abyss etc., run `python sync_hoyolab.py` (needs `pip install genshin`). It reads `ltuid_v2` and `ltoken_v2` from `.env` (git-ignored; never print or commit it) and rewrites `hoyolab.js`. That gives the full roster (level, cons, weapon, artifacts, talents, stats), oculi and region exploration, and Spiral Abyss / Imaginarium Theater / Stygian Onslaught. It overrides `roster` in `data.js` for every synced character (page edits made after the sync still win). If the script lists names missing from `CHARACTERS`, add them (HoYoLAB name differences go in `RENAME`). Oculus totals are hard-coded in `OCULI`; update them when a patch adds more. If the cookies have expired, ask the user to copy fresh ones from hoyolab.com into `.env`. The same script also runs as the GitHub Action `.github/workflows/sync.yml` (daily, and from the page's Sync button), using repo secrets `LTUID_V2` / `LTOKEN_V2`; it commits `hoyolab.js` itself, so always `git pull --rebase` before pushing.

## Who can edit
The page is read-only (`LOCKED` in `app.js`) until GitHub confirms a token belonging to the repo owner; opening it with `?owner` shows the Unlock button. The owner's Sync button also sends `publicState()` (primogems, fates, hand-logged pulls, target, income; never the notes) to the workflow, and `sync_hoyolab.py` stores it as `shared` in `hoyolab.js`, which is what visitors see. Syncs without it (daily or local) keep the last `shared`. Mark new editing controls `class="owner-only"`, or make sure they end up disabled when `LOCKED`.

## Publishing
The site is hosted on GitHub Pages from the `main` branch. After any change (screenshot syncs included), commit and push so the live site updates. When `style.css` changes, bump the `?v=` number on its link in `index.html` so browsers don't keep the old stylesheet (scripts are fetched fresh automatically).
