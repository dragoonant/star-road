# Star-Road art style (draft 1, awaiting the owner's approval)

Set once and not re-litigated after approval (arcade-kb rule 7). An original style in the broad tradition of painted anime fantasy illustration; it must not be mistaken for the inspiration named in GAME-DESIGN section 1 (rules 3, 18, 37). Prompts describe subjects in measurements and materials only (rule 23), never name an artist, a studio or a game, and never contain a character's name (a proper noun invites lettering).

## 1. The style, in measurements
| Aspect | Rule |
|---|---|
| Medium | Watercolor and gouache washes over fine sepia ink line; visible cold-press paper grain; edges soften into the paper at the feet and hems |
| Line | Thin, slightly broken sepia line, heavier on the shadow side; no black outline |
| Proportions | Adults about 7.5 head-heights; hands and feet drawn at true size; faces with small, calm features and eyes no wider than one fifth of the face |
| Palette | Night indigo, vellum cream and lamp amber carry every picture; each character adds one accent hue taken from their element; saturation stays low except the accent and the light source |
| Light | One warm lantern light from below one side, one cool sky light from above the other |
| Costume language | Travel-worn layers: long coats, wraps, satchels, bedrolls; star-chart embroidery; brass astrolabe and sextant fittings; small glass lanterns; nothing pristine |
| Element marks | Ember copper-orange, Tide teal-blue, Stone slate and ochre, Gale pale jade, Dawn gold-white, Dusk violet-black |
| Enemies | Fallen constellations: bodies of pale star-glass and tarnished silver, joined by lines of light like a star chart, with dark sky showing through the gaps |
| Backdrops | Night landscapes crossed by a faintly glowing road of star-glass; a torn sky; small warm camp lights for scale |

## 2. Uses and formats
| Use | Format | Facing |
|---|---|---|
| Character illustration (draw screen, party screen) | 2:3, full figure, plain cream ground | Three-quarter view |
| Battle figure | 2:3, full figure, plain cream ground, keyed to alpha later | Side view facing right (party stands on the left, PLAN D-art) |
| Boss and enemy | 16:9 or 2:3, dark ground | Facing left |
| Backdrop | 16:9, full-bleed, wordless | |

## 3. The style sentence (repeated in every prompt)
> finished fantasy character illustration, soft watercolor and gouache washes over fine sepia ink linework, realistic adult proportions about seven and a half head-heights tall, small calm facial features, muted palette of night indigo, vellum cream and lamp amber with one accent color, travel-worn layered costume with star-chart embroidery and brass astrolabe fittings, warm lantern light from the lower left and cool sky light from the upper right, visible cold-press paper grain, wordless and untitled

## 4. Sample set 1 (2026-12-24)
Manifest `tools/art/samples.json`, 9 assets x 4 candidates, Flux Studio (klein), about 3 minutes of GPU. Sheets and boards in `art/samples/`; raw images in the ignored `art/raw/samples/`.

| Direction | What it is | Result |
|---|---|---|
| A (`style`) | Storybook watercolor and gouache over sepia ink, about 7.5 head-heights, weathered materials | Consistent, grounded, reads as western picture-book |
| B (`styleB`) | Japanese fantasy RPG illustration, about 8 head-heights, cleaner line, layered ornate costume, ribbons | Consistent, closer to the look the owner first asked for |

Boss and backdrop (direction A) passed the gates on all four candidates. Battle-stance side views are usable as sprite references; the brazier-staff shape varies between candidates, so props need a reference image at production time. One stone-defender-b candidate (3) shows lettering on the shield and is rejected.

**Owner verdict (2026-12-24):** "We can use style B for character pics, but make the battle sprites like" the source genre's: short-proportioned sprites. Direction B is approved for character portraits. Direction A is dropped for characters.

### Sample set 2: battle sprites (2026-12-24)
`styleSprite` in the manifest: side view facing right, about two and a half head-heights, head about forty percent of the height, clean outline, soft-gradient coloring, plain white background. Four assets (three pilgrims, one enemy), board `art/samples/board-4-battle-sprites.jpg`. Measured result: figures came out nearer three to four head-heights (the gale figure is the tallest), and the glaive and brazier split into two props on some candidates. Owner verdict (2026-12-24): "make the sprites shorter with bigger heads".

### Sample set 3: shorter battle sprites (2026-12-24)
`styleSprite2`: two head-heights asked for, head half of the height and wider than the shoulders. Sheet `art/samples/sheet-sprites-v2.jpg`. Measured result: about two and a half to three head-heights; the pole weapon is now one prop on three of four candidates. Owner verdict: pending.

## 5. Gates for every generated image (rule 13)
Reject: lettering or a signature anywhere (check the corners), extra or fused limbs or weapons, eyes wider than one fifth of the face, a head larger than one seventh of the height, a second figure, a cropped head or feet, saturated colour outside the accent and the light.

## 5. Battle art in the build (2026-12-24)

Owner feedback on the first battle screen: the scene looked dull, one character floated above the ground, the interface was flat, and units without art were shown as letters. Fixed in the build:

- Every pilgrim (12) and every enemy (5, plus the practice post) has its own sprite in `public/art/sprites/`, generated from `tools/art/sprites.json` in the two-head-height style on a magenta ground and cut out with `tools/art/key.mjs`. A test fails if a unit has no sprite.
- Three painted backdrops in `public/art/bg/` (road, ford, sky) from `tools/art/backdrops.json`.
- Units stand on the ground band with soft shadows; hits spark and flash; Zeniths dim the stage; skill names ride on small ribbons.

These sprites are build art pending the owner's verdict, not final production art.

## 6. Battle animation (owner-approved direction, 2026-12-25)
- Owner verdict on the first generated sheet: "Yes this is a millions times better." Two earlier routes were rejected: separate still frames ("the same pose over and over") and frames cut from image-to-video clips ("not usable").
- Each unit has one 8-column, 6-row sheet on a flat magenta ground, generated with its approved sprite attached as the reference. Rows: idle, run (enemies: move), attack, cast (enemies: charged special), hit, defeated.
- A cast always shows a charge: a magic circle under the feet, an aura that grows, then the release. An attack shows the wind-up, one arc with an element trail, the impact and the recovery. The unit keeps the same gear in hand in every frame.
- `tools/art/atlas.mjs` keys the sheets into `public/art/anim/<id>.webp` and writes `src/data/anim.json` (cell size, figure box, frames and speed per animation). A test fails if a unit has no atlas.
- In battle: the party runs in, then idles; a basic attack plays attack, a skill or Zenith plays cast, damage plays hit, an enemy readying an Omen loops its charge frames, and a defeated enemy plays defeated and fades.
- Known gaps: idle and run are 6 to 8 frames; a second sheet (6 columns, 4 rows: run, idle) gave one pilgrim a better run and can be done per unit. Knocked-out pilgrims leave the line without playing defeated.

## 7. Portraits and item art (2026-12-25)
- Source of truth: `tools/art/portraits.json` (36 assets, two candidates each, local image studio). Picks live in `tools/art/portrait-picks.json`; `node tools/art/cards.mjs --sheets` builds `public/art/portraits/<unit>.webp` (512x768) and `public/art/items/<id>.webp` (256x256) plus contact sheets.
- Portraits: style B, full figure on cream paper with a faint star-chart. Weapons: one object on night indigo, element-tinted. Constellations: starlight figures on a night sky.
- Used on the draw screen, Reliquary, constellation list and pilgrim sheet. Test UIX-4 fails if any unit, weapon or constellation lacks art.
- Known: portraits were not generated from the sprite as reference, so costume details differ slightly. Owner verdict: pending.
