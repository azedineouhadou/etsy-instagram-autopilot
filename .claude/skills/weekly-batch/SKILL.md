---
name: weekly-batch
description: Create next week's Instagram posts for the PixoraPrintsCrafts shop — plan days, US times and books, write captions in the shop voice, render the images and reels, validate, and hand the owner a review summary. Use when the owner says "weekly batch", "plan next week", "make this week's posts" or runs /weekly-batch.
---

# Weekly batch

Produces one week of posts in `queue/`, ready for the owner to review and
merge. Nothing is published here: merging is the owner's go-ahead, and
GitHub Actions publishes each post at its time.

The owner may add instructions after the command, e.g. "5 posts, feature the
horror book twice, no reel on Friday". Their instructions win over the
defaults below, but never over the ground rules in `CLAUDE.md`.

## 1. Pre-flight

1. `git status` (read-only). If `main` is behind `origin/main`, ask the owner to
   run `git switch main && git pull` first — the publish bot commits there.
2. `npm run intake`. If a book is waiting for `product.json`, run the
   "process new books" procedure from `CLAUDE.md` first, or ask.
3. `npm run validate`. Fix or report errors before adding more posts.

## 2. Plan

```bash
npm run plan:week                       # next week, 5 posts
npm run plan:week -- --posts 4 --days mon,wed,thu,sun --week 2026-11-02
```

- Use the **`scheduledAt` values exactly as printed**. They carry the correct
  US Eastern offset (`-04:00` / `-05:00`); never type an offset by hand.
- The planner already spreads books by the rotation rules and suggests mostly
  reels: 97% of the views from non-followers come from them. If the owner asked for specific books
  or formats, swap them in, then let `npm run validate` re-check rotation.
- Show the owner the plan table before writing if they asked to approve it;
  otherwise continue.

## 3. Write each post

For each planned post:

1. **Read the book's `product.json` in full, including `notes`.** Notes can
   forbid images (e.g. a mockup showing resale badges) or claims.
2. **Look at the images** before choosing them: make small copies in the
   scratchpad with `sips -Z 400 <file> --out <scratchpad>/…` and read them.
   Pick pages that look good small, and describe them accurately.
3. **Audience:** `ageRange.min >= 18` → adults who color; otherwise parents
   (plus teachers/homeschoolers if the listing says so). Write to that one
   audience only, as `brand/voice.md` says.
4. **Write the copy with the Instagram skills:**
   - reel → `ig-reel` for the hook and the beat script (see "Story reels"
     below): the problem first, as `brand/voice.md` "How I frame the book" says
   - carousel → `ig-carousel` for the cover and slide captions
   - every post → `ig-caption` for the caption and hashtags
   - every caption and on-image line → `ig-human` last
5. **Hard rules for all copy:**
   - Facts only from `product.json` (page counts, sizes, formats, ages). No
     invented numbers, reviews or claims.
   - Never mention PLR, MRR, KDP, Amazon, print-on-demand, reselling,
     "commercial use" or income — **even when the listing sells those rights**;
     no therapy, treatment, cure or guarantee claims; health and benefit wording
     only as `brand/voice.md` "How I frame the book" allows; no trademarked
     characters; "free" only if it is. `npm run validate` blocks these words
     (list in `src/schemas/content-rules.ts`).
   - Caption ends with "Link in bio"; at most **5 hashtags**; caption +
     hashtags ≤ 2,200 characters.
   - Vary hooks and headlines across the week; don't reuse last week's.
6. **Create the folder** `queue/<date>-<short-name>/` (e.g.
   `queue/2026-10-26-horror-reel/`) with:
   - `post.json`: `id` = folder name, `listingId`, `scheduledAt` from the plan,
     `approved: true` (unless the owner asked to hold it), `media` placeholder of
     the right type (the renderer overwrites it), `caption`, `hashtags`, and
     `altText` for single images.
   - `render.json`: one of the templates below; reels are always `story-reel`
     (`page-flip-reel` stays only for older posts). Copy the shape from
     `examples/queue/*/render.json`; limits are enforced by
     `src/render/spec.ts`:

     | Template | Key fields and limits |
     |---|---|
     | `spotlight` | `background` (pink/peach/butter/mint/sky/lavender), `eyebrow` ≤ 32, `headline` ≤ 60, `subline` ≤ 90, `mockup`, `badges` ≤ 3 × 28 |
     | `carousel` | 5–6 `slides`: `cover` (headline ≤ 60, image), `page` × 3–4 (caption ≤ 70, interior image), `cta` (headline ≤ 50, ≤ 3 points × 48) |
     | `story-reel` | `hook` (on-screen card: `text` ≤ 8 words), `backdrop` (an image of the book, shown blurred), optional `cover` (beat index), `music` (a file in `assets/audio/`) + optional `musicStart` (seconds to skip), 5–8 `beats`: `say` ≤ 90, `scene`, ≤ 2 `stickers`, ≤ 3 `emphasis` words |

### Story reels

A story reel is told in **beats**: one spoken line each, with its own scene and
stickers, word-synced captions and sound effects, over the book's own art
blurred. **40–56 words over 5–8 beats ≈ 18–24 seconds**, pauses included. The
sample is `examples/queue/2026-11-11-sample-dino-story/render.json`.

#### The first 3 seconds decide everything

On the 19 reels up to 24 Dec 2026, a median of **77% of views were gone within
3 seconds**, people watched 3.4 s on average, and nobody shared one. They
opened on a silent, text-free first frame, mostly uncolored art, then a line
about the book. So the opening gets more work than the rest of the reel together.

1. **`hook`** (required): the on-screen card, up from frame 1. `text` ≤ 8 words
   and 44 characters, `emphasis` ≤ 2 words. Two short sentences are drawn as two
   lines. It must make sense muted, without the book.
2. **First beat**: a `color` scene with `done` 0.3–0.4, so the first frame already
   has color and it's moving. `reveal` when the book has finished pages (some
   mystery books have `page-NN.png` + `page-NN-finished.png`). Word searches:
   `zoom` into the grid with a `circle` landing on a word.
3. **First line** (`say` ≤ 12 words): the same thought as the card, said the way a
   friend would.

**Write 5 hooks and keep one.** Each one joins two things: a problem only people
who color (or do puzzles) have, and the one thing *this* book does about it. Find
the book's side first, in its `sellingPoints`:

| What the book has | The problem it answers | Example card |
|---|---|---|
| Bold and easy, thick lines | Never finishing, tiny spaces | "Why you never finish a coloring page" |
| One color (monochrome) | Can't pick colors | "This coloring book only needs 1 marker" |
| Finished pages (mystery, by number) | Always coloring the same things | "Nobody knows what this page is yet" |
| Very detailed line art | Books that are done too fast | "Coloring pages too easy? Try this one." |
| Printable, print again | Afraid to ruin a page | "Ruin this coloring page. Print it again." |
| Large print puzzles | Squinting at small letters | "A word search you can actually read" |
| Kids' activities | "I'm bored" | "37 pages for the next 'I'm bored'" |

Then check the keeper:

| Check | Pass |
|---|---|
| **Coloring first** | Says coloring, page, book or puzzle (validate warns). Could a candle shop or a gym use it? Then it's too general |
| **Only this book** | It wouldn't fit another book in the shop |
| Problem or surprise | Names a problem or a claim you want explained, not a title or "Meet my…" |
| True | The book really does it, per `product.json` |
| Muted | The card alone makes sense |
| Open loop | It leaves a question the next line answers |

All six, or rewrite it. "You own 60 markers. You use 4." failed the first two: the
owner found it too general. Never the same hook shape twice in a week.

`ig-reel`'s `hookscore.py` only catches greetings and rambling: across our own 19
reels its score had no link to the real skip rate. The real grade is
`skip 3s` in `npm run insights`.

**Before writing, run `npm run insights`** (read-only). Do more of what has the
lowest `skip 3s` and longest `watched`, drop the shapes at the bottom, and tell
the owner what you changed because of it. With under about 10 reels in the new
style, call it a hint, not a finding.

#### Fields

- `say`: the line, spoken and shown as captions (the first beat shows the hook card
  instead). Write numbers as digits ("200 pages"): the voiceover spells them out.
  Split joined words the way a transcript writes them ("doom scrolling"). Short
  sentences, one idea each: `npm run voiceover` adds a real pause after every full
  stop, question mark and beat. One reel outside 145–162 words a minute? Record it
  again with `npm run voiceover -- --post <folder> --pace 0.85` (lower is slower). All
  of them? Change `samplePace` in `brand/voiceover.json` (0.9 now, picked by the owner; 0.65 was too slow) and have the owner listen; `speed`
  barely changes it.
- `emphasis`: up to 3 words of `say` drawn in yellow — the word that matters.
- Scenes (`scene.kind`):

  | Scene | Fields | Use it for |
  |---|---|---|
  | `color` | `image` (a line-art page), `palette` (1–6 hex colors), `done` (0–0.9 already colored), optional `from`/`to` as in `zoom` | the hook, "your turn", any page: it gets colored in shape by shape. Best on bold outlines; look at the result, fine detail can come out patchy. Monochrome books: a palette of 1 |
  | `reveal` | `from`, `to` | line art → the book's own finished page or colored mockup |
  | `zoom` | `image`, `from`/`to` = `[x, y, scale]` (x, y 0–1 on the image, scale 1–4) | "look at this" on a detail. Two beats zooming on the same image read as one shot (start the second at the first's `to`) |
  | `pages` | `images` (2–4) | "look inside", variety |
  | `cover` | `image` (a mockup) | the book itself, once |
  | `contrast` | `before`, `after` (≤ 40 each) | the problem → the easier way |
  | `cta` | `image`, `title` ≤ 50, `points` ≤ 2 × 28 | always the last beat |

- Stickers (≤ 2 per beat; add `"on": "<word of say>"` to land it as that
  word is spoken): `count` (`value`, `label`: "200 pages" — from `pageCount`),
  `chips` (≤ 3 × 22, from `sellingPoints`), `stamp` (≤ 28, slams down),
  `pill` (≤ 28, the payoff: "Found them all!"), `checks` (≤ 4 items that tick
  one by one), `circle` (`x`, `y`, `r` on a zoom scene's image).
- **The arc**: hook (the problem) → why it happens or what it feels like → the
  easier way (the book's pages, not its title) → your turn, one tiny action → what
  you get (`count`) → CTA. Name the book after the halfway mark.
- **CTA**: "It's in my bio." plus a question worth answering or a reason to send the
  reel to someone. Never reuse a line from a recent reel (validate warns).
- **Niche moves.** Invent within the book's niche every week:

  | Niche | Your turn | Payoff / stickers |
  |---|---|---|
  | Horror | "Pick your monster" | `stamp`: "Not for the faint-hearted" |
  | Florals, cozy, winter | "Pick 3 colors": `color` with exactly those 3 | the colored page |
  | Mystery, color by number | "Guess before it's done" | `reveal` to the finished page |
  | Word search, puzzles | `circle` on found words | `checks`, `pill`: "Found them all!" |
  | Kids' workbooks | `checks` ticking off the activities | `pill`: "Done before snack time" |

- **Reel captions are short**: the hook's thought in one line, one or two lines
  about the book, "Link in bio". Under 300 characters.
- **Trial reels**: `"trial": true` in `post.json` shows the reel to people who don't
  follow the account first; Instagram shares it with followers by itself if it does
  well. Not tested live yet: only use it once the owner says so.
- No `music` by default: the owner prefers the voice alone. Add it only when
  the owner asks, with a track from `assets/audio/` (never the `sfx/` folder).
- Pick `backdrop` for mood: a busy, colorful image of the book blurs into a
  rich backdrop; a mostly-white page gives grey.
- Facts on stickers and scenes follow the same rules as captions. A `color` scene
  shows what the viewer could do with a page; never say the book comes colored.

## 4. Render and check

1. For each reel, make the voice first. VoiceStudio must be running on this
   computer; if it isn't, ask the owner to start it:

   ```bash
   npm run voiceover -- --post <folder>
   ```

   It keeps the first take that says the script (it hears each one back) and
   writes `voiceover.wav` plus `voiceover.json` (beat lengths and the time of
   every caption word). Editing a `say` afterwards makes validate fail with
   "voiceover out of date": run it again. If it says a beat is too short,
   lengthen that line or merge it into the next. Claude can't hear audio: tell
   the owner to listen to every reel (voice, caption sync, sound-effect levels).

2. Render **only the new posts** — a plain `npm run render` would also
   re-render posts already merged:

   ```bash
   npm run render -- --post <folder> --post <folder> …
   ```

3. **Look at the output**: every carousel slide and single image
   (`sips -Z 700` copies), and for reels the cover plus one frame per second
   (`npx remotion ffmpeg -ss <s> -i media/reel.mp4 -frames:v 1 -s 270x480
   <scratchpad>/f_<s>.jpg`, tiled into a contact sheet with sharp). Check: the
   first frame alone would stop you (hook readable, color on the page), every
   beat shows what its line says, stickers don't cover the detail being talked
   about, captions readable, nothing cut off, the right pages. Fix
   `render.json`, re-run the voiceover if a `say` changed, and re-render until
   clean.

## 5. Validate and dry-run

```bash
npm run validate
npm run publish -- --now <one hour after the last post's scheduledAt>
```

Validation must end with `✓ valid`. Explain every warning in plain words
(rotation warnings are expected while the library has fewer than 3 books).
The dry run should list the week's posts in order.

## 6. Hand over

Give the owner:

- a table: day, time (ET and Morocco), format, book, headline/hook, first line
  of the caption, folder
- anything they should decide (warnings, held posts, weak images)
- the git commands, which the owner runs:

  ```bash
  git checkout -b posts/<monday-date>
  git add queue && git commit -m "posts: week of <monday-date>"
  git push -u origin posts/<monday-date>
  ```

- the reminder: **merging is the go-ahead**; to hold a post later, merge a
  change setting `"approved": false` before its time.

Then tick the README roadmap if this was the first real week.
