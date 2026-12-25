# Star-Road STATUS

Rewrite this file at the end of every milestone; do not append.

**As of:** 2026-12-25 | **Milestone:** M6 art done (sprite animation, portraits, item art); M6 audio waits for the owner | **Next:** owner playtest and audio sign-in

## What works now
| Area | State | Evidence |
|---|---|---|
| Battle sim | ATB, skills (three, a fourth at uncap 2), Zeniths with hold and release, Conjunctions, statuses, Omens and cancels, modes, knock-outs and swaps, constellations, raids with three AI parties, summons, per-battle growth and enemy scaling | `src/engine/`, `docs/spec/10-rules.md` |
| Battle screen | Sprites for all 12 pilgrims and 6 enemies standing on painted backdrops (road, ford, sky), shadows, hit sparks, Zenith and Conjunction effects, lit HUD with portraits; touch, keyboard and gamepad; Focus; save and Continue | `src/client/battle/`, `docs/status/battle-*.png`, `raid-*.png` |
| Collection rules | Profile, levels, uncaps, the Reliquary (10 slots, three brackets), three parties, Stargazing with Guiding Star, rewards, Road / Board / Sky, camp tasks | `src/meta/`, `docs/spec/20-collection.md` |
| Camp screens | Hub, the Road (8 chapters), the Board (3 quests), the Sky (3 raid tiers), Stargazing (3 banners), Parties, the Reliquary, Pilgrims; results panel after every battle | `src/client/camp.ts`, `docs/status/*.png` |
| Data | 12 pilgrims, 5 enemies and a practice post, 6 constellations, 18 weapons, 9 encounters, 114 tuning keys | `src/data/` |
| Tests | 126 unit tests named by rule id; a test fails if a spec rule has no test or a unit has no sprite | `npm test` |
| Layout tests | 38 Playwright tests: every battle and camp screen at 390x844, 360x640, 844x390, 1280x800 and 1920x1080, plus draw, battle-and-reward, builder and Reliquary flows | `npx playwright test` |
| Bots | Battle bot per encounter; growth bot that plays whole journeys with draws and builds | `npm run sim`, `npm run growth` |
| Hosting | Local repo only, no remote | PLAN Q3 |

## Balance
Battle bot per encounter and per AI order: `docs/spec/10-rules.md` section 19. Growth bot: `docs/spec/20-collection.md` section 11 (six journeys all finish the Road and the Sky in about 13 battles; chapters 7, 8 and the top raid are won first try 83% of the time; 93 draws and 3 SSR per journey).

## Gates
`npm run gate` = typecheck, tests, validate:data, sim (20 games), growth (2 journeys), build. Then `npx playwright test`. All green on 2026-12-24.

## Not done / known gaps
| Gap | Note |
|---|---|
| No human has played it | Every difficulty number comes from bots. The Road may be too safe: in won chapters the bot loses almost nobody |
| Art not yet judged by the owner | Every unit has a frame-animated sprite sheet (direction approved 2026-12-25); 12 style-B portraits, 18 weapon icons and 6 constellation pictures were generated overnight and are unreviewed. Hesper and Tamsin loop on 6 frames, the boss on 8; the practice post is a still |
| Portraits vs sprites | Portraits and sprites were generated separately, so small costume details differ between them |
| Sound | Synth placeholder voices only; no music. Waits for the owner to sign in to the audio service through its CLI |
| Story | Chapter names only |
| "Save for Eclipsed" AI order | Still weaker than "on cooldown" (spec 10, section 19) |
| Supporting constellations in the builder | Chosen by tap order; no drag to reorder party slots |

## Open (owner)
PLAN Q1 layout, Q2 presentation concept, Q3 hosting, Q4 GPU runs, Q5 title, Q6 captain and callings; verdict on the sprite style now in the build.
