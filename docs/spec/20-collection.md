# Star-Road collection rules (M4 and M5)

Everything outside a battle: the profile, growth, the Reliquary, parties, Stargazing, rewards, the Road, the Board, the Sky and the camp. Same conventions as [10-rules.md](10-rules.md): every rule has an id, every number is a key in `src/data/tuning.json` (value in brackets), tests are named by rule id, rulings go in the last section.

The code is `src/meta/`. It is pure: plain-JSON profile in, new profile out, no DOM, no clock, and randomness only from `profile.rng`. Content (weapons, road, banners, task table, starter kit) is `src/data/weapons.json` and `src/data/road.json`.

## 1. Profile (PRF)
- **PRF-1** The profile is plain JSON: version `prf.version` [1], `rng`, Stardust, star-glass, leagues, pilgrims (level, xp, uncap, stars), weapon instances, constellations, three parties, the Reliquary, Guiding Star counters, clears per node, camp tasks and the draw count. Storage key `starroad-profile`.
- **PRF-2** A new profile owns the starter kit (five pilgrims, three weapons, one constellation), `eco.startStardust` [3000] Stardust, the starter pilgrims placed in party 1 and the starter weapons equipped.
- **PRF-3** A profile that cannot be read, is from another game or version, or names content this build does not have is refused with a reason; nothing is repaired silently.

## 2. Levels and uncaps (LVL, UNC)
- **LVL-1** A pilgrim needs `col.xpBase` [100] x its level in experience to gain a level. Experience past the level cap is dropped.
- **LVL-2** The level cap is `col.levelBase` [20] + `col.levelPerUncap` [10] x uncap stage; the highest stage is `col.maxUncap` [3].
- **LVL-3** Each level above 1 adds `col.statPerLevel` [0.03] of base HP and base attack.
- **UNC-1** Drawing a pilgrim already owned gives one **star** for that pilgrim. Uncap stage n costs n stars of that pilgrim.
- **UNC-2** Uncap stage `col.skill4Uncap` [2] unlocks the pilgrim's fourth skill (SKL-6).

## 3. The Reliquary (REL)
- **REL-1** The Reliquary has `rel.slots` [10] slots shared by every party. A weapon instance fills at most one slot.
- **REL-2** A weapon's **power** is its base power x (1 + `rel.powerPerLevel` [0.05] x (level - 1)). The sum of equipped power raises every pilgrim's attack by `rel.atkPerPower` [0.001] and HP by `rel.hpPerPower` [0.0005] per point.
- **REL-3** Each weapon carries one **weapon skill** in a bracket (sigil, crest or relic) for attack or HP. It applies only to pilgrims of the weapon's element. Skills in the same bracket add; brackets multiply with each other and with REL-2 and LVL-3.
- **REL-4** If a party's main constellation shares the pilgrim's element, that pilgrim's sigil bracket is multiplied by `rel.auraSigilMult` [1.5].
- **REL-5** Weapon level costs `rel.glassPerLevel` [10] x current level in star-glass. The cap is `rel.weaponLevelCap` [10] + `rel.weaponLevelPerUncap` [5] x uncap. Merging a second copy of the same weapon into the first raises its uncap by one (highest `rel.weaponMaxUncap` [3]) and removes the copy.
- **REL-6** `stats(profile, party, pilgrim)` returns the HP and attack multipliers with every term of the breakdown; the interface shows these and computes nothing (ARCH-4).

## 4. Parties (BLD)
- **BLD-1** There are `col.partySlots` [3] parties. Party 1 holds up to six pilgrims (`party.frontline` + `party.backline`); the others hold up to `col.sidePartySize` [4]. A pilgrim is in at most one party; only owned pilgrims and constellations can be placed; a constellation appears once per party.
- **BLD-2** Auto-fill puts the strongest owned pilgrims (by attack x HP after REL-6, favouring the element strong against a named enemy element) into party 1, then the next into parties 2 and 3.
- **BLD-3** A quest is fought by party 1. A raid is fought by every party that has at least one pilgrim; party 1 is the one the player leads (RAID-2).
- **BLD-4** The battle setup carries each pilgrim's multipliers and unlocked skills (UNIT-4) and the node's enemy scale (ENM-5).

## 5. Stargazing (GAZ)
- **GAZ-1** One draw costs `gaz.costOne` [300] Stardust, ten cost `gaz.costTen` [3000]. A draw that cannot be paid for is refused.
- **GAZ-2** Each draw rolls a rarity: SSR `gaz.rate.ssr` [0.03], SR `gaz.rate.sr` [0.15], otherwise R.
- **GAZ-3** In a ten-draw, if the first nine gave no SR or better, the tenth is SR unless it rolls SSR.
- **GAZ-4** On an SSR, `gaz.featuredShare` [0.5] of the time the result is one of the banner's featured items, chosen evenly; otherwise it is another SSR.
- **GAZ-5** Outside the featured share the kind is rolled first: pilgrim `gaz.typeWeight.pilgrim` [0.3], weapon `gaz.typeWeight.weapon` [0.55], constellation `gaz.typeWeight.constellation` [0.15] (a kind with nothing of that rarity is skipped and the rest renormalised); then one item of that kind and rarity, evenly.
- **GAZ-6** **Guiding Star:** every draw on a banner adds one to that banner's counter. At `gaz.guidingStar` [150] the player may take one featured item of their choice; the counter drops by 150.
- **GAZ-7** A new pilgrim joins at level 1; a duplicate gives a star (UNC-1). Every weapon is a new instance. A new constellation is added; a duplicate becomes `gaz.dupConstellationDust` [150] Stardust.
- **GAZ-8** Draws use only `profile.rng`, and each result carries its rolls, so the same profile and the same request always give the same results.

## 6. Rewards and the economy (ECO)
- **ECO-1** A victory gives the node's experience to every pilgrim that was in the battle, its star-glass, and its Stardust: the first-clear amount the first time, the repeat amount afterwards. It adds one league and one clear.
- **ECO-2** A defeat gives `eco.defeatXpShare` [0.25] of the experience and nothing else.
- **ECO-3** Stardust comes only from clears, camp tasks and duplicate constellations. Nothing is bought, timed or gated by waiting.

## 7. The Road, the Board and the Sky (ROAD)
- **ROAD-1** The Road is a line of chapters; a chapter opens when the one before it is cleared.
- **ROAD-2** Board quests and Sky raids open when the chapter they name is cleared, and can be repeated without limit.
- **ROAD-3** Each node names an encounter, an enemy scale and its rewards; `nodes(profile)` lists every node with whether it is open and how often it was cleared.

## 8. The camp (CAMP)
- **CAMP-1** Each time the league count reaches a multiple of `camp.taskEveryLeagues` [3], the camp replaces its task list with `camp.taskCount` [3] different tasks drawn from the task table with `profile.rng`.
- **CAMP-2** Tasks count Zeniths, Conjunctions and cancels by the led party, battles and raids won, and draws made. A finished task pays `camp.taskDust` [300] Stardust once.

## 9. Invariants (MINV) - checked by `npm run growth` after every step
- **MINV-1** Stardust, star-glass, stars and counters are never negative; levels stay within 1 and the cap; uncaps within their maximum.
- **MINV-2** No pilgrim is in two parties, no weapon instance is in two slots, and everything placed is owned.
- **MINV-3** Serialise then parse gives a deep-equal profile.

## 10. Screens (UIX)
- **UIX-1** The camp is the hub: it shows Stardust, star-glass, leagues, the camp tasks and the way to the Road, the Board, the Sky, Stargazing, Parties, the Reliquary and the Pilgrims.
- **UIX-2** Every screen passes the layout check at 390 x 844, 360 x 640, 844 x 390, 1280 x 800 and 1920 x 1080: no sideways scroll, no control cut off or clipped, every control large enough to tap.
- **UIX-3** A battle started from a node returns to the camp with a results panel that lists what was gained (ECO-1, ECO-2, CAMP-2).
- **UIX-4** Stargazing shows the banner, its featured items, the rates, the cost, the Guiding Star counter, and each result with its rarity and whether it was new.

## 11. Growth sim results (bot, 6 journeys, seed 1, 2026-12-24)
`npm run growth -- --journeys 6 --maxBattles 70`. The bot draws ten whenever it can, uncaps, merges and levels weapons, auto-equips and auto-fills against the enemy's element before every battle.

| Node | First-try win % | Tries per journey | Avg seconds | Fallen per try | Top level on arrival |
|---|---|---|---|---|---|
| ch1 | 100 | 1.0 | 68 | 0.0 | 1 |
| ch2 | 100 | 1.0 | 82 | 0.0 | 3 |
| ch3 | 100 | 1.0 | 166 | 0.0 | 4 |
| ch4 | 100 | 1.0 | 101 | 0.0 | 5 |
| ch5 | 100 | 1.0 | 253 | 0.0 | 6 |
| ch6 | 100 | 1.0 | 96 | 0.0 | 9 |
| ch7 | 83 | 1.2 | 199 | 0.0 | 10 |
| ch8 | 83 | 1.2 | 190 | 0.0 | 13 |
| sky-vhal-1 | 100 | 1.0 | 361 | 0.3 | 7 |
| sky-vhal-2 | 100 | 1.0 | 369 | 1.0 | 11 |
| sky-vhal-3 | 83 | 2.3 | 535 | 0.6 | 14 |

Per journey: 13.3 battles, 31,500 Stardust from battles and tasks, 93 draws, 3.0 SSR. All six journeys finished the Road and the Sky; 0 invariant failures.

What this does not show: how a person fares. The bot loses chapters 7 and 8 to the clock or a wipe one time in six, yet almost nobody falls in a won chapter, so the Road may be too safe for a careful player and too long for a careless one. The first numbers were much worse (chapter 7 never won first try, 45 draws a journey); see C-5.

## 12. Rulings log
- RULING: C-1 | REL-1 | One Reliquary serves all three parties | A grid per party triples the bookkeeping before the build puzzle has proved itself | provisional
- RULING: C-2 | GAZ-7 | Duplicate constellations become Stardust instead of uncapping | Constellation uncaps need battle rules that do not exist yet | provisional
- RULING: C-3 | ECO-1 | Every pilgrim in the battle gets the full experience, fallen or not | Splitting experience punishes bringing a full party and makes raids worse than quests | provisional
- RULING: C-4 | GAZ-6 | The Guiding Star counter is kept per banner and never expires | The slice has no banner rotation or clock (ECO-3) | provisional

- RULING: C-5 | ECO-1, ROAD-3, LVL-3 | Rewards roughly tripled, level growth raised to 3 percent, raid scales cut (first raid at 0.45 HP) | Growth sim: at the first numbers no journey finished in 120 battles | provisional
- RULING: C-6 | UIX-3 | Rewards are paid when the battle ends, not when the result panel is closed | Closing the tab on the result panel must not lose a clear | provisional

## Sources
[GAME-DESIGN.md](../GAME-DESIGN.md) sections on collection, growth and the hub; [PLAN.md](../../PLAN.md) decisions (owner, 2026-12-24): earned-currency draws, quest board and raid bosses, slice with draws and hub.
