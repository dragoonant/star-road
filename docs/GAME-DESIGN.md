# Star-Road: game design (working title)

An original single-player collection RPG for the browser, phone first, credited to **evilgouki**. Where this document and [spec/10-rules.md](spec/10-rules.md) disagree, the spec wins. Numbers here are illustrations; the real ones are keys in `src/data/tuning.json`.

## 1. Inspiration and the IP line
- **Stated openly (arcade-kb rules 3, 18, 37):** the inspiration is Granblue Fantasy (Cygames): party battles with charge attacks that chain, an element wheel with light and dark, telegraphed boss specials, raid bosses, and the thrill of drawing rare characters. The owner's brief, 2026-12-24: "a single player game, that's similar to the way Granblue Fantasy plays", combat "like final fantasy's atb - enemy is attacking while you're thinking your moves, and you can time your moves to make a larger combo with your party".
- **Own the genre, not the franchise:** original title, world, cast, names for every mechanic, art, interface and copy. No names, characters, icons, screens or art from the inspiration. The owner asked for the same art style; an exact copy was declined on 2026-12-24 and the agreed route is an original style bible in the same broad tradition (painted anime illustration, ornate fantasy costume) with its own measured rules.
- **What is deliberately different:** no real money anywhere, no multiplayer, no stamina, no real-time timers or daily logins; battles run in active time rather than turns; other players are replaced by AI parties built from the player's own roster.

## 2. World
The night sky broke. Constellations fell to earth as living beasts, and where each one fell a road of star-glass runs across the land. The player leads a caravan of **pilgrims** walking those roads from one fallen constellation to the next, to set each back in the sky. Tone: mythic, warm lamplight against deep indigo night; weary travellers, not shining knights.

| Game term | What it is |
|---|---|
| Pilgrim | A playable character |
| Zenith | A character's finishing move, used when the Zenith bar is full |
| Conjunction | The bonus burst when several Zeniths fire inside one short window |
| Omen | A pip on an enemy; full pips start a telegraphed special |
| Ascendant / Eclipsed | An enemy's enraged and broken modes |
| Constellation | A summon: one main with a passive aura, four subs to invoke |
| Reliquary | The grid of 10 equipped weapons |
| Stardust | The earned currency spent on draws |
| Stargazing | The draw screen |
| Guiding Star | The counter that guarantees a chosen pick after enough draws |
| League | One step of the caravan's journey; one quest clear |

Elements: **Ember** beats **Gale** beats **Stone** beats **Tide** beats Ember; **Dawn** and **Dusk** beat each other.

## 3. Battle (spec sections 1 to 17)
- A party is 4 in front and 2 in reserve. Every unit, friend and foe, has an action gauge that fills in real time. Enemies never wait.
- When a pilgrim's gauge fills they attack on their own (with a chance of a double or triple attack), unless a **strike** skill is queued. **Instant** skills (buffs, heals, debuffs) cost no action and can be used at any moment off cooldown.
- Hits fill the **Zenith** bar. At 100% the pilgrim fires their Zenith on their next action, or **holds** it: a holding pilgrim stops attacking and waits. Release several held Zeniths together and they link into a **Conjunction** for an extra burst (2, 3 or 4 links). Holding is the gamble: the party deals less and keeps taking hits while it waits.
- Enemies gain **Omen** pips as they act. Full pips start a named special with a visible cast time and often a **cancel condition** (land 12 hits, deal 400,000 damage, land 2 debuffs, fire 3 Zeniths). Meet it in time and the special fizzles and the enemy staggers. Held Zeniths are the natural answer, which ties the two systems together.
- Bosses have a mode gauge: damage drives them **Ascendant** (faster, harder, more pips), more damage drives them **Eclipsed** (frozen and taking extra damage), the window to unload everything.
- Buffs and debuffs sit in brackets that multiply each other; the same effect does not stack with itself; debuffs can miss and bosses grow resistant to repeats.
- Opening a skill tray slows time (Focus). It never pauses.
- Battles have a time limit, and losing is expected against bosses fought under-prepared (rule 40).

## 4. Raids (spec sections 18 and 19)
A raid boss is fought by up to four parties at once, all from the player's own roster (owner, 2026-12-24: "Multiple ai parties, not just a second"). The player controls one; the others follow a **behavior** set per party: when to fire Zeniths (at once, chain them, save for Eclipsed), when to spend skills, whether to heal, whether to chase cancel conditions, whom to target. Their damage, debuffs and Zeniths land on the shared boss in real time. If the controlled party is wiped, control passes to the next living party. A roster that is deep across elements is what wins raids, which is what gives the draws their point.

## 5. First slice content (M1 to M5)
Names are placeholders until the style bible and world pass (M6).

| Pilgrim | Element | Role | Rarity | Kit sketch |
|---|---|---|---|---|
| Ishara Venn | Ember | Attacker | SSR | Self attack-up, multi-hit strike, Zenith applies burn |
| Dob the Lampwright | Ember | Support | R | Party double-attack up, small heal, bar gift to one ally |
| Maelis Orrow | Tide | Healer | SR | Party heal, cleanse, regen; Zenith heals |
| Junia Marrow | Tide | Attacker | SR | Strike that hits harder on slowed targets, slow, self haste |
| Oren Halvecht | Stone | Defender | SR | Taunt with shield, party defence-up, stall (removes a pip) |
| Kestrel Dain | Gale | Debuffer | SSR | Defence-down, blind, triple-attack self buff, many small hits (good for hit-count cancels) |
| Sister Aurelle | Dawn | Buffer | SSR | Party attack-up, party bar gain, revive on a long cooldown |
| Vesk | Dusk | Attacker | SR | Pays HP for a huge strike, poison, stronger at low HP |

- **Enemies:** three ordinary star-beasts (one fast multi-attacker, one armoured that needs defence-down, one that buffs itself and needs dispel) for the quest fights.
- **Raid boss:** *Vhal, the Unstrung Lyre* (Gale, fallen harp constellation). Three phases by HP: (1) single-target strikes and a party-wide special cancelled by 12 hits; (2) at 60% changes script, casts a raid-wide special cancelled by 2 debuffs, summons string-wisps; (3) at 25% turns Dusk, enters Ascendant at once, and a final special cancelled only by 3 Zeniths.
- **Constellations:** four for the slice (an attack aura, a defence aura, a heal invoke, a damage invoke).

## 6. Collection (M5; spec `20-collection.md` to come)
- **Stargazing:** rarity tiers R, SR, SSR (first guess 82% / 15% / 3%); a ten-draw guarantees SR or better; a featured banner takes half of the SSR chance; the **Guiding Star** counter gives a free pick from the banner after 150 draws on it.
- Pilgrims, weapons and constellations share the pool. A duplicate pilgrim becomes star fragments for uncapping; duplicate weapons uncap that weapon.
- Stardust comes only from play: first clears, raid milestones, camp tasks. No purchases, no ads, no timers.
- The draw RNG has its own saved stream, so reloading does not change the next draw.
- Banners rotate with the journey (every 20 leagues), not with the calendar.

## 7. Growth (M4)
- Pilgrim level from battle experience; uncap stages raise the level cap and unlock a fourth skill.
- **Reliquary:** 10 weapons. Each adds attack and HP, and carries weapon skills in three brackets (sigil, crest, relic) that add within a bracket and multiply across brackets, boosting only pilgrims of the weapon's element. The main constellation's aura boosts one bracket. This is the long-term build puzzle.
- Raid bosses drop their own weapons, so farming a raid has a target.
- **Deferred, to be decided with the owner:** a player-avatar captain with switchable callings (classes).

## 8. Hub loop (M5)
Camp screen with: the Road (story chapters, linear), the Board (repeatable quests with material tables), the Sky (raids, unlocked by chapter, in tiers), Stargazing, Party and Reliquary. Each clear moves the caravan one league; every few leagues the camp offers three small tasks for Stardust.

## 9. Presentation
See [presentation-concept.md](presentation-concept.md) (pending the owner's reaction). The art style bible and three sample pilgrims are pulled forward to run beside M1.

## Sources
The owner's messages and multiple-choice answers of 2026-12-24 (recorded in [PLAN.md](../PLAN.md)); arcade-kb `rules.md` and `recipe.md` (read 2026-12-24).
