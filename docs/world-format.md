# The world format

Immersion keeps no database. A world is a folder of ordinary markdown files, and the app reads everything it shows from those files. This document describes every file and header field the app reads, so a world can be written by hand, by a script, or in another editor, and still appear in Immersion exactly as intended.

The examples use Harrowgate, the small demo world that the browser build opens. Its people and places are invented for testing.

## Contents

1. [The library](#1-the-library)
2. [A world](#2-a-world)
3. [Wiki entries](#3-wiki-entries)
4. [Stories: the desk, the drawer, and the shelf](#4-stories-the-desk-the-drawer-and-the-shelf)
5. [Beats and threads](#5-beats-and-threads)
6. [Boards](#6-boards)
7. [Story structures](#7-story-structures)
8. [Formatting](#8-formatting)
9. [Files the app keeps for itself](#9-files-the-app-keeps-for-itself)
10. [Editing a world while the app is open](#10-editing-a-world-while-the-app-is-open)
11. [RPG and CRPG: engines and elements](#11-rpg-and-crpg-engines-and-elements)
12. [RPG campaigns and sessions](#12-rpg-campaigns-and-sessions)

## 1. The library

A library is one folder that holds a writer's worlds. Immersion asks for its location the first time it runs, and the Worlds page lists every world it finds there. The app looks for worlds up to six folders deep, so a world can sit inside a project folder. It skips hidden folders, any folder inside a world, and folders named `node_modules`, `target`, `dist`, `build`, `archive`, `old`, or `export`, so a world kept under one of those names never shows.

The library's root can hold `immersion.md`, which belongs to the app. That file stores the writer's author profiles, the vault's key settings, the words the writer has added to the spelling dictionary, and per-writer choices such as layout and which modules the header shows. The header's modules are listed under `modules:` by their ids: `world`, `boards`, `story`, `character`, `play`, `rpg`, `rpg-campaign`, and `crpg`. The older ids `game` and `table` still read as `rpg` and `rpg-campaign`. When the library is a Git repository, `immersion.md` syncs along with the worlds, so those choices follow the writer to other computers.

## 2. A world

A world is any folder that contains a `world.md`. Its YAML header names the world and the folders the app reads:

```yaml
---
name: Harrowgate
tagline: A harbor town
wiki: wiki
stories: stories
---
```

- `name:` is the world's name, and `tagline:` is the line shown under it.
- `icons:` gives a wiki category its icon. It maps a folder's path under the wiki to an icon's name in the Game-icons set, such as `people: cowled` or `people/major: crown`. A folder with no icon of its own takes the icon of the folder above it. The word `none` leaves a category with no icon. The app writes this map when an icon is chosen from a category's menu.
- `id:` is the world's own id: a short random string the app writes once and never changes. It names the same world whatever its folder is called and wherever it sits on each computer. A new world is given one when it is made, and an older world is given one the first time a story is saved in its vault. The vault seals each story to this id, so deleting or changing the line would stop that world's stories opening. The app puts a deleted id back from the stories themselves, and a changed one has to be changed back by hand.
- `wiki:` is the folder that holds the wiki. It defaults to `wiki`.
- `stories:` is the folder that holds the writing. It defaults to `stories`.
- `theme:` holds the world's colors and fonts, which the app writes from Settings, under Theme.
- `profile:` names the author profile that new manuscripts in this world use.
- `series_threads:` and `series_structures:` belong to series boards, which section 6 describes.
- `pictures:` sets how every entry shows its picture, and `room_frame:` frames the world's own picture in the Radiance layout. Section 3 describes both.
- `spelling: british` spells the world in British English. Without it the world is spelled in American English.
- `spelling_also: spanish` accepts Spanish words as well spelled too, for a world written in both languages.
- `archived: true` moves the world below the others on the Worlds page, under an Archived heading. Nothing else about the world changes.
- `journal:` and `daily:` mark the writer's journal world, which the app creates and manages.
- `only:` keeps a world to one module: `world`, `boards`, `story`, `rpg`, `rpg-campaign`, or `crpg`. The older values `game` and `table` still read as `rpg` and `rpg-campaign`. The world sits on the Worlds page's lower shelf, headed Game and journal, and opens straight into that module with no opening page. The journal is kept to Story without saying so.
- **A base RPG or a base CRPG on its own.** An engine's folder, the one that holds `engine.md`, can carry a `world.md` with `only: rpg` or `only: crpg`. The folder is then on the Worlds page as a base RPG or a base CRPG and opens with that module alone, on the base's own book, with no world built on it. The app writes this `world.md` the first time a base is opened from the Worlds page. Worlds built on the engine still name it with `engine:` or `crpg_engine:` as before.
- `engine:` names the base RPG this world's RPG is built on, as the engine folder's path from the top of the library. `rpg:` names the folder that holds the world's own RPG elements, and defaults to `rpg`. A `game:` line from before December 13, 2026 is still read when there is no `rpg:` line.
- `crpg_engine:` names the base CRPG this world's CRPG is built on, in the same form as `engine:`. `crpg:` names the folder that holds the world's own CRPG elements, and defaults to `crpg`. Section 11 describes all four lines.

**Older worlds.** The RPG module was called Game and the RPG campaign module was called Table until December 13, 2026, and a world's folders followed the old names. When a world is opened, the app brings its files up to the new names. It moves `game/` to `rpg/` and `table/` to `rpg-campaign/`, renames the RPG folder's `game.md` to `choices.md`, rewrites `only: game` as `only: rpg` and `only: table` as `only: rpg-campaign`, and turns a `game:` line into an `rpg:` line naming the same folder. A step whose new name is already taken is skipped, so nothing already there is replaced. A world that holds both `game/` and `rpg/` gains `rpg: game` in its `world.md` and keeps reading the old folder until the writer sorts the two out. A world that holds both `table/` and `rpg-campaign/` has each campaign in `table/` moved across, except one whose name `rpg-campaign/` already holds.

A picture named `world.jpg`, `world.png`, or `world.webp` beside `world.md` is the world's cover. The app shows the cover on the Worlds page and on the world's loading screen, and can blur it behind the world as a glass backdrop.

## 3. Wiki entries

Each wiki entry is one markdown file in the wiki folder. The top-level folder an entry sits in is its category, such as `people/`, `places/`, `factions/`, or `history/`. Deeper folders are allowed, and an entry inside them keeps its top-level category. A file directly in the wiki folder is Unfiled.

The app leaves some files out of the wiki. It hides folders named `archive`, files named `README.md`, files ending in `.outline.md`, `.notes.md`, or `.summary.md`, and hidden files and folders such as `.git`.

### Names and links

An entry's name comes from a `name:` header field if there is one, then from the first `# ` heading, then from the file name. A lowercase slug with hyphens makes a good file name, such as `wren-okafor.md`.

Other names for the same entry go in the header as a list:

```markdown
---
aliases: [Rook]
---

# Tomas Reyes

A smuggler who works the Salt Market and keeps a ledger of every favor owed to him.
```

An older form is also read: a bold line under the title, such as `**Aliases:** Rook, the Ledger-keeper`.

`summary:` in an entry's header is a one-line summary written for the entry, such as `summary: Harbor pilot, and the only one the Chandler still extends credit to.` The app shows it on the entry's hover card and wherever else it shows a summary. An entry without one is summarized by its first paragraph, and its hover card shows that paragraph's first sentence.

An entry wears its category's icon. `icon:` in an entry's header, such as `icon: pirate-captain`, gives that one entry an icon of its own, by its name in the Game-icons set.

Names link on their own. Wherever an entry's name or one of its aliases appears in any text in the world, the app links it, so `[[wiki links]]` are unnecessary. Capitals decide how strict the match is. A name or alias with a capital letter in it links only when written with those same capitals, so the nickname `Rook` does not link the word "rook". An alias written all in lowercase, such as `the basin`, links however it is capitalized. A name also links in its plural, so `Storm Lamp` links "Storm Lamps". A name that already ends in s is left as it is. A name must stand as a whole word, a possessive such as "Wren's" still links, and where two names overlap the longer one wins. A name inside a heading, a line that opens with `#`, is never linked, because a heading names a part of the page. The first paragraph of prose is the entry's summary, which the app shows on hover and on the World home page, so an entry reads best when it opens with a sentence that says what the thing is.

### Narrator-only text

Immersion shows the wiki in two views. Narrator view shows everything, and Protagonist view hides the narrator's secrets so the wiki can be shown to players. A `> [!narrator]` callout marks text that only Narrator view shows:

```markdown
> [!narrator]
> Tomas is quietly informing for the harbor watch.
```

### Rumors

A `> [!rumor]` callout marks text that is suspected and not known. Both views show it. A rumor that has been settled says so on its first line, as `confirmed` or `false`:

```markdown
> [!rumor]
> A dock boy saw Wren leave the market with a book under her coat.

> [!rumor] false
> The ledger was thrown in the harbor.
```

Text with no callout is known to everyone. A game master who wants to keep a rumor's truth writes a `> [!narrator]` callout after it. Rumors work the same way in a session's log or plan, and a campaign's Rumors page lists every rumor in its sessions and in the wiki (see section 12).

### Pictures, framing, and banners

A picture with the same file stem as an entry is that entry's picture. For example, `wren-okafor.jpg` beside `wren-okafor.md` belongs to Wren. JPEG, PNG, and WebP are read.

The app never crops a picture file. Instead, it frames the picture, and the entry's header records the framing:

```yaml
portrait_frame: 50 30 1.4
banner_frame: 50 40 1
```

Each frame holds three numbers. The first two are the point of the picture that stays in view, measured across and down from 0 to 100. The third is the zoom, from 1 to 4. A missing frame is centered at a zoom of 1.

An entry in People shows its picture as a portrait beside its name. An entry in any other category shows its picture as a banner across the top of the entry, with the name over the banner's lower edge. A `picture: banner` or `picture: portrait` field overrides the category's default. Faces on the World home page always use the portrait framing.

A world can set how all its pictures show at once, with `pictures: behind`, `pictures: banner`, or `pictures: portrait` in its `world.md`. An entry's own `picture:` still wins over the world's choice, and with neither the category decides. The app sets the world's choice in Settings, under Look, where it can also take every entry's own choice away so that all of them follow the world.

A world is spelled in American English unless its `world.md` says `spelling: british`. With `spelling_also: spanish` a word is well spelled if either English or Mexican Spanish has it. The app writes that line from a right click on a misspelled word. The words a writer adds to their own dictionary are kept in the library's `immersion.md`, as `dictionary:`, a list of words in lowercase, and apply in every world.

In the Radiance layout one picture stands down the right edge of the window. For the world's own picture, `room_frame: 60 50 1.2` in `world.md` frames it there: the point kept in view across and down, from 0 to 100, and the zoom, from 1 to 4. A missing `room_frame` is centered at zoom 1. The app writes it from Settings, under Look. A page's own picture is framed in the room by that entry's `behind_frame:`.

A third value, `picture: behind`, lays the picture behind the page. The page is then set like a card: the entry's name runs up its left edge with its category above it, its first sentence is set at the top right, and the picture stands as a tall strip down the page's left side, behind the name, fading toward the text. `behind_frame:` frames the picture for that shape, in the same form as the other two frames. All three are chosen in the app where the picture is framed.

On a card, one word of the entry's name stands large on the spine. `spine:` names that word, such as `spine: Okafor`, or several words, such as `spine: Salt Market`, and the app writes it when the writer clicks a word on the spine. Without it the app chooses a nickname in quotes, and otherwise the first word that is not a title or a joining word. A `spine:` word that the name no longer holds is ignored.

### Dates and eras

An entry with a `when:` field appears on the world's timeline. The app shows the date exactly as written and uses it only to sort, so a date reads best when it is written the way a writer would say it. These forms are understood:

- a year: `2057`, `44 BCE`, `AD 33`
- a day: `14 October 1066`, `Aug 8 2020`, `2020-08-08`, or `8/8/2020`, which reads month first
- a season: `spring 2052`
- a decade: `1920s`
- a century: `5th century BCE`
- an approximate date: `c. 1200 BCE`
- a span: `1985 to 2000` or `1985-2000`

An entry whose date is a span longer than a year becomes an era when its header also says `era: true`. The timeline draws an era as a band beside every event inside its span. When one era ends in the year the next begins, events in that shared year belong to the later era.

```markdown
---
when: 1840 to 1871
era: true
---

# The Long Tide
```

## 4. Stories: the desk, the drawer, and the shelf

The stories folder holds the writing, sorted into three places by how active it is:

- The **desk** is the stories folder itself. It holds work in progress.
- The **drawer** is `ideas/`. It holds pieces that might be worked on later.
- The **shelf** is `finished/`. It holds finished or published work.

Moving a piece between places means moving its file or folder between those three folders. The app leaves `export/`, `archive/`, and `old/` out, along with files ending in `.outline.md`, `.notes.md`, or `.summary.md`.

Every piece of writing is one of two kinds. A **note** is a single markdown file with a `# Title`, such as a story seed or working notes. A note has no chapters and no board of its own, and it can belong to a series. A **manuscript** is a folder that holds a `book.md` and its chapters. Anything with chapters is a manuscript, even a short story with only one chapter.

The app's sidebar lists each place in three groups: series with what is in them, then manuscripts in no series, then notes in no series.

A piece can change what it belongs to without its text changing. A chapter moved out of its manuscript becomes a note in the same place, named for its title without a number. A note or a chapter moved into a manuscript becomes its last chapter, before an epilogue, in the folder that holds its last chapter. The chapters left behind are renumbered. A manuscript whose last chapter moves out keeps its folder and its `book.md`.

### A manuscript folder

```
the-tide-letter/
  book.md              the title page
  01-the-narrows.md    chapters, numbered in reading order
  02-salt-market.md
  part-two/            a part is a folder of numbered chapters
    03-the-ledger.md
  front/               pages before the story, such as a dedication
    01-dedication.md
  back/                pages after it, such as acknowledgements
    01-acknowledgements.md
```

- **Chapters** are numbered files named `NN-slug.md`, with two digits, in reading order. Each starts with `# Chapter title`. A prologue and an epilogue are ordinary chapters numbered first and last. Inserting a chapter means renumbering the files after it, so the numbers stay in order with no gaps or repeats.
- **Scenes** are `## ` headings inside a chapter.
- **Front and back pages** go in `front/` and `back/`, numbered the same way. They never count toward the story's words.

A new chapter made in the app without a title of its own is named with the book's part word and its number, such as `# Chapter 5` or `# Part 3`.

### The title page

`book.md` is the title page. It holds header fields and the title heading, and the app draws the page from those fields, so the series line and the copyright line are never typed into the body. The manuscript's title is the `# Title` heading. A `title:` in the header is read only when the file has no such heading.

```markdown
---
subtitle: A Harrowgate Story
series: The Harrowgate Letters
number: 1
series_word: Story
part_word: Chapter
author: Wren Okafor
copyright: Wren Okafor
year: 2026
threads:
  - Main plot
  - Wren's debt
---

# The Tide Letter
```

- `subtitle:` is the line under the title.
- `series:` and `number:` place the book in a series. A book that stands alone leaves both out.
- `series_word:` is what one book of the series is called, such as Story, Book, Novel, or Episode. It defaults to Story. Every book in a series shares one word.
- `part_word:` is what the book's chapters are called, such as Chapter, Part, or Episode. It defaults to Chapter.
- `profile:` links the book to an author profile stored in the library's `immersion.md`. A book with a profile takes its author and copyright from the profile. A book without one can carry `author:` and `copyright:` directly.
- `year:` is the copyright year.
- `threads:` lists the book's threads, which section 5 describes. The field appears only when the book has more than its main thread.
- `structure:` names the board's story structure, which section 7 describes.

## 5. Beats and threads

A chapter's plan lives inside the chapter, as a folded callout directly under its title heading. Immersion calls that callout the chapter's beat. A book can follow several threads at once, such as a subplot or one character's arc, and each thread has its own labelled beat:

```markdown
# The Salt Market

> [!outline]-
> Wren picks up a letter addressed to someone who drowned last winter.

> [!outline]- Wren's debt
> Rook calls in the favor she owes him.

The market opened at dusk, as it always did, under lanterns that smelled of fish oil.
```

- An unlabelled `> [!outline]-` belongs to the main thread.
- A label names one of the threads in the book's `threads:` list. The first name in that list is the main thread's name, and the others follow in board order. A label missing from the list still gets a column, placed after the listed ones.
- A beat can run several paragraphs, as long as every line of the callout starts with `>`, including the blank lines between paragraphs.
- The writing view folds beats into a single quiet line above the prose, so a beat can be as blunt as a note to self.

## 6. Boards

Immersion draws three kinds of board, and none of them has a file of its own. Each board is a grid drawn from the files described above, with one card per row in order and one column per thread. As a result, changing a board from outside the app means changing those files.

### The timeline

The timeline is every wiki entry with a `when:` field, in time order, with eras drawn as bands. An entry joins the timeline when it gains a `when:` field and leaves when the field is removed.

### A manuscript's board

A manuscript's board has one card per chapter, in chapter-number order. A card shows the chapter's title, its main beat, its beat on each thread, and its word count. The columns come from the book's `threads:` list. Adding a card means adding a chapter file, and moving a card means renumbering the chapter files.

### A series board

A series board has one card per book in the series. It is the place to plan a series before its books are written.

- **A book joins a series** through `series:` and `number:` in its `book.md`. The series name is matched without regard to capitals, but every book reads best with the same spelling. The board orders books by `number:`, so every book needs its own number. When one leaves, the app moves the numbers after it up by one.
- **A note joins a series the same way**, through `series:`, `number:`, and `series_word:` in a header of its own. The note's file then stands in for a `book.md` on the board: its beats sit under its title, and its `series_stages:` is in its header. A series can hold manuscripts and notes together, in one order, so a run of short stories can be nothing but notes. A note has no `part_word:`. When a note in a series is made into a manuscript, its series fields and its beats go to the new `book.md`.
- **A series has no file of its own.** It exists because its books and notes name it. Renaming a series means changing `series:` in every one of its books, along with the series' keys in `world.md`.
- **A book's card** is its `book.md`. The card's title is the book's `# Title`, and the card's beats are `> [!outline]-` callouts directly under that heading.
- **The series' threads** live in `world.md` under `series_threads:`, keyed by the series name. A series with only its main thread needs no entry.
- **A book not yet written** still needs a file, because a card is a `book.md` or a note. A folder in the drawer with a `book.md` and no chapters is enough, and it can gain chapters later without moving.

```yaml
series_threads:
  The Harrowgate Letters:
    - Main plot
    - Wren's debt
```

A book's own `threads:` list belongs to that book's board, and a series' threads belong to the series board. The two lists are separate even when they share names.

## 7. Story structures

A manuscript's board and a series board can each carry a story structure. A board with a structure shows its cards in one band per part of the structure, in story order. A board without one shows its cards in a single run. The structures, and the ids of their parts, are these:

- `kishotenketsu`: `ki`, `sho`, `ten`, `ketsu`
- `story-circle`: `you`, `need`, `go`, `search`, `find`, `take`, `return`, `change`
- `four-acts`: `act-1`, `act-2`, `act-3`, `act-4`

A manuscript names its structure with `structure:` in its `book.md`. A series names its structure in `world.md` under `series_structures:`, keyed by the series name, in the same form as `series_threads:`.

Each card records its own part. A chapter records its part in a header at the top of the chapter file, keyed by structure:

```markdown
---
stages:
  kishotenketsu: ten
---

# The Ledger
```

The writing view never shows a file's header, whatever keys it holds. A chapter's header can therefore carry other notes beside `stages:`, such as a point of view, and they stay out of the prose.

A book records its part on its series board as `series_stages:` in its `book.md`, in the same form. That field stays separate from the structure of the book's own chapters. A card with no part in the board's current structure sits in an Unassigned band after the last part. A card can record parts in several structures at once, so switching a board between structures loses nothing.

Reading order follows the board. Because bands run in story order, every chapter in one part comes before every chapter in the next part, and unassigned chapters come last. Chapter numbers, or a series' `number:` fields, follow the same order.

## 8. Formatting

The writing view uses ordinary markdown for formatting, and the app writes these marks itself when the writer uses its shortcuts:

- Bold is `**text**`, written with Ctrl or Cmd B.
- Italic is `*text*`, written with Ctrl or Cmd I.
- Underline is `<u>text</u>`, written with Ctrl or Cmd U. Markdown has no underline of its own, and other markdown editors read the same tags.

Paragraphs are separated by one blank line, which the editor writes when the writer presses Enter.

## 9. Files the app keeps for itself

Some files belong to the app, and editing them by hand risks damaging what they hold:

- **`.vault/`** inside a world holds encrypted stories. Each file is encrypted with AES-256-GCM under a key derived from the writer's passphrase with Argon2id, and each file has a random name, so the folder reveals only how many stories it holds. Any edit to these files makes them unreadable. Each story is sealed to its own file name and to its world's `id:`, so a file that is renamed, copied over another story's file, or moved into another world's vault refuses to open.
- **`immersion.md`** at the library root holds author profiles, the vault's key settings, the writer's own spelling dictionary, and the writer's layout choices. Its `vault:` field must never be changed by hand. The app refuses key settings outside a safe range (`memory` from 19456 to 1048576, `passes` from 1 to 10, `lanes` from 1 to 4) and keeps the vault locked until the line is put right.
- **`draws.md`** inside a campaign's folder records the cards drawn from each deck, and the app rewrites it with every draw (see section 12).
- **`archive/`** folders are deliberately left out of the app.

## 10. Editing a world while the app is open

Immersion watches the world's folder while it runs. A file changed in another program appears in an open window within about a second, so the app can stay open while another tool edits the world.

When the library is a Git repository, the app also commits and syncs each open world. It commits everything in the world's folder, together with `immersion.md`, then pulls and pushes. It does so every five minutes, three minutes after typing stops, whenever the app comes back to the front, and when the world closes. Its commits are named `Immersion: <world name>`.

That sync has one consequence for any other tool writing into an open world. A file that is only half written can be committed by the app and reach other computers. A tool should therefore write each file whole in one step, pull before it starts, and commit promptly when it finishes.

## 11. RPG and CRPG: engines and elements

The RPG module holds a tabletop RPG's rules as separate elements, one markdown file each. An element is one aspect, such as a piece of gear or a need, or one rule, such as a keyword. The CRPG module holds a computer RPG's design in the same files and the same book, and the last part of this section, "The CRPG", describes what differs. Both modules are off until the writer turns them on in Settings.

A game is built on an engine. The engine holds the core elements, which appear in every game built on it. Each world's game adds elements of its own, and can set aside or reskin core elements from its own side, so the engine stays the same for every game. A world can carry an RPG and a CRPG at once, each on its own engine.

### The engine folder

An engine is a folder anywhere in the library that holds an `engine.md`. It is not a world, and it appears on the Worlds page only as a base RPG or a base CRPG, through the `world.md` that section 2 describes:

```
games/example-engine/
  engine.md                 the engine's name
  book.md                   the base game's book: its title page and divisions
  labels.md                 what the game's labels mean, if it changes the built-in meanings
  kinds/
    gear.md                 the shape of a kind: its fields and their order
    need.md
  elements/
    gear/
      rope.md               one element
      lantern.md
    need/
      rest.md
    division/
      the-protagonist.md    a division of the book, with its front page
    chapter/
      taking-risks.md       a rule section
    module/
      when-to-roll.md       a rule
      when-to-roll.png      the rule's header picture
```

A world points at its engine with `engine: games/example-engine` in its `world.md`. The app writes that line when a world's RPG is built from the RPG module's page, and then lays out the world's first book over the engine's: a division of the world's own for each of the engine's, with the same name, front page, and chapters, each chapter written as `engine:chapter/<id>`, and chapters of the world's own for the front and back matter that list the engine's pages. Nothing in the engine folder is changed. While the world is open, the app reads and writes the engine folder beside it, and Git sync carries the engine's changes in the same commit as the world's.

### A world's RPG folder

A world keeps its own RPG in its RPG folder, `rpg/` unless `world.md` names another with `rpg:`:

```
harrowgate/
  world.md
  rpg/
    choices.md              the world's choices about core elements
    book.md                 the world's book: its title page and divisions
    kinds/                  kinds the world brings, if any
    elements/
      gear/
        salt-knife.md
        storm-lamp.md
      vendor/
        the-chandler.md
      add-on/
        when-to-roll.md     what the world adds after a core rule
    expansions/
      fogbound/             an expansion, with elements of its own
```

A world can bring kinds of its own, such as a magic system, in its `kinds/` folder. A world never redefines a kind its engine already has.

A world's CRPG folder holds the same files, as "The CRPG" below describes. Where the rest of this section speaks of a world's game folder, it means either one.

### Kinds

Each kind's shape file lists the fields every element of that kind carries, and the order its parts print in:

```markdown
---
name: Gear
fields:
  - { key: availability, label: Availability, type: line }
  - { key: protagonist, label: Protagonist, type: list }
  - { key: narrator, label: Narrator, type: list }
  - { key: burned, label: Burned, type: text }
layout: [ availability, flavor, protagonist, narrator, burned ]
---

What a protagonist carries.
```

A field's type decides how the app edits it. A `line` field is one line, a `text` field is a paragraph, and a `list` field holds one item a line, such as what an aspect gives the player. The `layout` places the element's flavor, its body text, among its fields. The body of the shape file says what the kind is.

A kind with a long list can sort it into families. Two lines in the kind's file do it:

```markdown
families: [ tool, weapon, armor ]
family_lead: frame
```

`families` names the tags that are families, in the order they are listed. In the RPG sidebar the kind's list then opens to one folder for each family, and an element sits in the first family whose tag it carries. Elements with none of the tags are listed under Other. `family_lead` is optional: an element with that tag comes first in its family. No list of a family's members is kept anywhere, so tagging an element is all it takes to place it.

A family can gather several tags under one name, and a kind can sort each family once more into the families inside it:

```markdown
families: [ { name: "Light and Line", tags: [ lamp, rope ] }, weapon ]
subfamilies: gear/craft
```

Either line can be a list, as above, or one `kind/tag`, which reads the families off the game: one family for each element of that kind that carries that tag, named for the element. `subfamilies: gear/craft` makes a family of every gear element tagged `craft`, and an element joins it by carrying that element's name as a tag, in lowercase. The element a family is named for comes first in it. A family's own lead stays above the families inside it.

### Elements

An element's structured fields live in its header, and its flavor text is its body:

```markdown
---
name: Salt Knife
kind: gear
tags: [ harbor, gear, weapon ]
vendor: the-chandler
availability: "2"
protagonist:
  - "**Weapon** *(clears no trouble)*."
burned: Rusted to the handle.
---

A dock knife with a cork grip, so it floats.
```

- **The header is the card and the body is the page**, for a kind that lists `flavor` among its fields, as an aspect's kind does. The header then holds what is printed on the aspect's card, its `flavor` line included. The body is the aspect's page in the book: ordinary markdown that says at length what the card says in brief, with an example under a heading such as `## Example`. Such a kind's `layout` names the body `body`, and its `body:` line says what the form calls it, such as `Page`. A kind that does not list `flavor` as a field keeps the older shape, where the body is the flavor and the layout names it `flavor`. A section, a chapter, and a division are of that older shape: their body is their text.
- `name` and `kind` name the element and its kind. The file's name, without `.md`, is its id, and the id follows the name, as "File names follow names" below describes.
- `was` lists the earlier ids of an engine's element whose file the app has renamed. The app writes it, and a world opened later reads it to find its references to the old ids.
- `summary` is one line saying what the element is, shown on its hover card. An element without one shows its `reminder`, when its kind has that field, as a keyword does, and otherwise the first sentence of its body or of its first `protagonist` line. A `full_rule` field is shown on the card as where the full rule is written.
- An aspect's card is drawn from its header and never from its body. An aspect is an element whose kind lists `flavor` among its fields. The lit face reads `prerequisite`, `flavor`, `protagonist`, and `narrator`. The darkened face reads `darkened_flavor`, `darkened_protagonist`, `darkened_narrator`, and `recovery`. `protagonist` holds what the aspect gives the player, and `narrator` holds what the narrator brings against the protagonist. Each half prints under its own heading, and an empty half prints nothing. Any other field is left off the card. The tags show on both faces without the kind's own tag, and a tag that is the name of an element labelled `keyword`, in any case, leads to that keyword. The card's size and type size are fixed by the app, so nothing in the files sets them.
- **Aspects from before the halves.** An aspect once had `rules`, `consequences`, `darkened_rules`, and `darkened_consequences` in place of the two halves. The app still reads all four. A kind that lists them works as it always did, and their lines print on the card without a heading, above any halves. When a kind lists `protagonist` or `narrator` and one of its aspects still has lines under an old name, the aspect's form and the kind's sheet show a box for those lines, and the box goes once it is empty. The app never moves a line from an old field to a half by itself, because the old fields do not say which half a line belongs to.
- `tags` says where the element belongs and what it is. A `core` tag marks an engine's element. The tags `aspect` and `keyword` decide how the element's name links, as described under "How a game's names link".
- `vendor` names the id of the vendor element that sells it, in the same world.
- Every other key is one of the kind's fields.

### File names follow names

An element's file is named for the element. Its id is the slug of its name: the name in lowercase, with accents and apostrophes dropped and every other run of characters that is not a letter or a digit turned into one hyphen, so an element named The Writer's Lamp is the file `the-writers-lamp.md`. When another element of the same kind already has that id, the new id gains a number, such as `lantern-2`.

Renaming an element in the app moves its file to the new id once typing stops. The picture beside the file moves with it. A world's own file for a core part, its twin, keeps the core part's id, so it moves with the core part and never follows a name of its own. An add-on is named for the part it extends, as "The book" describes, so it also moves with that part. In the same step the app rewrites every reference to the element in the engine, the world, and the world's expansions: a chapter's `items`, a division's `sections`, a book's `divisions`, `chapters`, `front_matter`, and `back_matter`, an add-on's `extends`, a reskin's `reskins`, and `set_aside` in the world's `choices.md`.

Files named before this rule can differ from what they hold. The app leaves them as they are until the element is renamed, or until the writer uses Tidy file names at the foot of the sidebar, which lists every such file in the book on screen with the name it would take and renames them together, each one by the steps above.

Other worlds built on the same engine are closed when one of its elements is renamed, so their references cannot be rewritten at that moment. The engine's element therefore keeps its earlier ids in `was:`:

```markdown
---
name: Reading the Dice
kind: module
tags: [ core, module ]
was: [ reading-dice ]
---
```

When a world built on the engine is opened, the app finds every reference the world makes to an id in a `was:` list and rewrites it to the element's id now. The world's twins of the renamed element and its add-ons for it move to the new id in the same step.

A file renamed outside the app takes none of its references with it, because every reference names an element by its id. Renaming a file by hand therefore means changing every `kind/id` that names it in the same edit, in each of the lists above.

### How a game's names link

One set of rules covers the three kinds of name a game's text can link, and each kind takes the rule that fits what it is.

- **A wiki name** is a proper noun. It links where it is written with its capitals. An alias written all in lowercase links in any case.
- **An aspect** is the name of an ability, which is a proper noun too. It links where it is written with its capitals, so an aspect named Tell does not link "tells you who". A one-word aspect that opens a sentence stays plain, unless it is written in bold or italics there.
- **A mechanic** is a concept. It links however it is written, so "burned" in a section links the keyword Burned.

Which of the three an element is comes from its labels, described under "Labels" below. An element is a mechanic when it carries the label `keyword`, either in its `tags:` or as its kind. An element that also carries the label `aspect` is an aspect. An element with neither label links as an aspect does. A name links once in a paragraph, where it is first said. Every name also links in its plural, and a name written as a plural links in its singular: Storm Lamp links "Storm Lamps", and Property links "properties". The names of divisions, chapters, and sections never link.

In game text a word that is both a game term and a wiki name links to the game term, so "Arts" in a section is the keyword and not the plural of a person called Art. Which names link depends on where the text is. The wiki, the stories, and the boards link wiki names alone. A world's game text links all three. The base engine's text links the engine's own aspects and mechanics.

### A world's book follows the base game's

A world's book is the base game's book with the world's own parts laid over it. The base game's divisions, chapters, and front and back matter stand in the base game's order under the base game's names. A division or a chapter added to the base game shows in every world built on it, and one removed from the base game leaves every world.

A part of the base game and a file of the world's with the same id are one part. `elements/division/the-protagonist.md` in the world's game folder is the world's side of the base game's `division/the-protagonist`: it holds the chapters the world adds to that division, and its body is the world's own front page for it, shown when it has one. The world's file never renames the division.

The world's own parts keep the number they hold in the world's list. A world's division file lists the whole division as the world saw it, the base game's chapters and its own:

```yaml
sections:
  - engine:chapter/taking-risks
  - engine:chapter/gear
  - chapter/the-tides
  - engine:chapter/growing
```

The app reads only the world's own entries from that list, and each one's place in it. `chapter/the-tides` is third, so it stands third in the division whatever the base game does around it. The `engine:` entries are kept so the numbers stay true, and the app writes the list afresh whenever a chapter is added or moved in the world's book. The same holds for the divisions in a world's `book.md`, for its `front_matter` and `back_matter`, and for the sections in a front or back matter chapter the world shares with the base game.

A world cannot leave out a part of the base game. A division with no chapters is shown with none.

### Labels

A label is a lowercase word on an element. An element's labels are its kind and everything in its `tags:`, read as one set, so the kind `gear` and the tag `gear` are the same label. Most labels are plain tags that only the writer reads. A few mean something to the app.

With no other instruction, the app knows six labels. `keyword` links in any case. `aspect` links with its capitals. `division`, `chapter`, `module`, and `add-on` never link.

A `labels.md` file changes or adds to those meanings. The engine can have one beside `engine.md`, and a world's game folder can have one beside its `book.md`. The world's file is read after the engine's, so it adds labels and can change what an engine label means in that world. The file's header maps each label to its meaning, and its body is the writer's own notes:

```markdown
---
condition:
  links: any case
  plural: Conditions
gear:
  is: aspect
---

What this game's labels mean, in the writer's words.
```

- `links` says how an element's name links: `any case`, `capitals`, or `never`.
- `is` names other labels that every element with this label also has, so `is: aspect` on `gear` makes every piece of gear an aspect.
- `plural` is the heading a list of these elements goes under.
- `icon` is the icon elements with this label wear, by its name in the Game-icons set, or `none` for no icon. The app writes it when an icon is chosen on a kind's page.

When an element's labels disagree about linking, the strictest wins: `never` over `capitals`, and `capitals` over `any case`. An element with no label that says how it links is treated as a name and links with its capitals. A game with no labels file works as the six built-in meanings say. An entry the app cannot read is left out, and the RPG sidebar names the entry and the reason.

### The book

A game's rulebook is a book of divisions, chapters, and sections. The app's words are division, chapter, and section. The files keep their older names: a chapter is an element of kind `chapter`, and a section is an element of kind `module`. Until November 29, 2026 the app called a chapter a section and a section a rule. The book has a title page and is split into divisions, such as The Protagonist and The Narrator, and each division has a front page of its own. A division holds chapters, and each chapter holds its sections in order. A section is where the text lives: it prints under its own heading, and any subheadings inside its text are written as `###`.

The engine can have a `book.md`, which is the base game's book, and a world's game folder can have one, which is that world's book. In a world, the RPG sidebar shows the world's book, and the base game's book opens from a link at the foot of the tree. `book.md` is the book's title page, and its header names the book and lists its divisions in order:

```markdown
---
name: Harrowgate
divisions:
  - division/the-protagonist
  - division/the-harbor
  - division/the-aspects
---
```

The app draws the title page from header fields, in the same names a manuscript's `book.md` uses, so the byline and the copyright line are never typed into the page:

```yaml
subtitle: A game of salt, debt, and fog
profile: wren-okafor
year: 2026
```

- `subtitle:` is the line under the title.
- `profile:` links the book to an author profile in the library's `immersion.md`, by its id. While it is set, the profile's author and copyright holder are the book's.
- `author:` and `copyright:` hold the names written out by hand, for a book with no profile.
- `year:` is the copyright year.

A world's title page also names the engine the game is built on, taken from the world's `engine:`.

A book prints its title page, then its front matter, then its divisions. An introduction is therefore a page of the front matter, usually its last. Text in the body of `book.md` is left from before the title page, when the body was the book's front page and printed ahead of the front matter. The app still shows that text on the title page and offers to move it into the front matter as a page named Introduction.

A book can also list front matter and back matter, each a list of chapters that sit before and after the divisions, such as the license, the copyright page, and the safety page:

```yaml
front_matter: [ chapter/front-matter ]
back_matter: [ chapter/back-matter ]
```

A chapter that stands at the top of the book, after the notices and before the first division, is listed with the front matter too, such as an introduction. Its header says `links: yes`, which means it is written like any other chapter and links names, where the notices of the front matter and the back matter link nothing. The app adds such a chapter from the + beside the book's name in the tree.

Each book lists its own, so a world's front matter is a chapter of the world's own. It can still print the engine's pages, each with what the world adds after it, and a page that belongs to one book alone sits only in that book's front matter.

A reference names an element by `engine:` or `world:`, then its kind and id, such as `engine:chapter/taking-risks`. A reference without `engine:` or `world:` points into the folder of the file that names it, so a world's `book.md` names the world's own divisions.

A division is an element of kind `division`. Its body is its front page, and its `sections` list its chapters in order. A division with a `catalog` lists elements instead, so the book's aspects print as lists. The `catalog` names labels. A kind is a label, so `gear` lists every piece of gear. A tag is a label too, so `tool` lists every element tagged `tool`, whatever its kind, and an element can appear in more than one list. A list by a tag shows its elements and adds none, because a new element needs a kind:

```markdown
---
name: The Protagonist
kind: division
tags: [ harbor, division ]
sections:
  - engine:chapter/taking-risks
  - chapter/the-tides
---

Who you play on the docks.
```

```markdown
---
name: The Aspects
kind: division
tags: [ harbor, division ]
catalog: [ need, gear, vendor ]
---
```

A chapter is an element of kind `chapter`. Its body is the chapter's introduction, and its `items` list its sections in order. A line written as `heading:` and its text is a divider between groups of sections:

```markdown
---
name: Taking Risks
kind: chapter
tags: [ core, chapter ]
items:
  - module/when-to-roll
  - module/reading-the-dice
---

When a protagonist tries something uncertain, the dice decide.
```

A section is an element of kind `module`, and its body is its text. An engine's section is a core section, which every game built on the engine prints. A world never changes a core section's text. It adds its examples and clarifications after a core section, with an element of kind `add-on` in `elements/add-on/`, whose `extends` names the section it belongs to. What the world adds prints after the core text, and the app shows it under the words "In" and the world's name:

```markdown
---
name: When to Roll
kind: add-on
tags: [ add-on ]
extends: module/when-to-roll
---

*Wren wants to cross the pier in the fog. The narrator calls for a roll, because the guard is listening.*
```

Every section has one owner: the engine, or a world that has taken the section over. A world owns a core section when its add-on for the section carries `owns: yes`:

```markdown
---
name: Reading a Protagonist
kind: add-on
tags: [ add-on ]
extends: module/reading-a-protagonist
owns: yes
---

Wren Okafor, read top to bottom.
```

For a section the world owns, the world's text is the section in that world. It prints in place of the engine's text, not after it, and a change to the engine's text does not reach it. The engine keeps the section's name and its place in the book, and the engine's own book always prints the engine's text. The app sets the line when the writer hands a section to the world from the owner pill beside the section's name, and it starts the world's text as a copy of the engine's, followed by what the world had already added after the section. Archiving the add-on returns the section to the engine. An add-on without the line adds to the engine's section, as described above. The earlier `each_world:` line on an engine's section is no longer read.

A world can give a core section or a core chapter its own title. The title is the `name` of the world's add-on for that part, whenever it differs from the engine's name. A core chapter's add-on is the file `elements/add-on/chapter-<id>.md` and extends `chapter/<id>`:

```markdown
---
name: Welcome to Harrowgate
kind: add-on
tags: [ add-on ]
extends: chapter/welcome
---
```

The world's book shows the world's title in its tree, on the chapter's page, and over the section. The engine's files and the engine's own book keep the engine's name. The app writes the title when a core section or chapter is renamed in a world's book. An add-on with the same name as the engine's part gives no title.

The app creates the add-on the first time the writer types under a core section's "In" and the world's name. An add-on with no text is read as none. Only a section takes an add-on. A chapter's introduction and a division's front page are the engine's text alone, and an add-on that names one of them is not read. A section of the world's own has no add-on, because all of its text is already the world's. A world's own section goes only into the world's own chapters, and a world's own chapter only into the world's divisions, so the engine's book never names something one world alone has.

Any page of the book can carry a header picture: the title page, a division, a chapter, or a section. The picture is a JPEG, PNG, or WebP file beside the element's file with the same name, such as `elements/module/when-to-roll.png`, or `book.png` beside `book.md`. The page's header remembers how the picture is framed in `banner_frame:`, as a wiki entry does. In a world's book, a core section can carry the world's own picture beside its add-on, which shows instead of the core picture.

A kind's shape file can name its body with `body:`, such as `body: Text` for sections or `body: Front page` for divisions. The form shows that name above the body instead of Flavor.

### Expansions

A world's game can have expansions, each a folder of its own in the game folder's `expansions/`. An expansion adds to its world and never changes it, so any mix of expansions makes a sound game: a table that owns two of a world's expansions has those two folders and plays with them, and a table without the rest never has their files. The app shows every expansion whose folder is present.

```
harrowgate/rpg/expansions/
  fogbound/
    expansion.md            the expansion's name, and what it is about as its body (required)
    elements/
      gear/
        dark-lantern.md
```

An expansion's elements have the expansion's folder name as their origin, so a reference to one is written `fogbound:gear/dark-lantern`, and two expansions can each have an element with the same id. An expansion's gear, vendors, and other aspects appear in the world book's catalog lists, marked with the expansion's name. The engine's base game never shows them.

An expansion adds elements of its own and never adds to a section of another book, so it has no add-ons. An `add-on` file found in an expansion's folder is not read.

An element of the world's own can move into one of its expansions, or back, with Belongs to in its form. The app moves the file and its picture. The folder names `engine`, `world`, and `heading` cannot name an expansion.

### Archived elements

Archiving an element in the app moves its file from `elements/<kind>/` to `archive/elements/<kind>/` in the same game folder, with its picture, and removes it from every list that named it: a chapter's `items`, a division's `sections`, and a book's `front_matter`, `back_matter`, `divisions`, and `chapters`. The archived file's header gains `archived_from`, a list of where it stood, each with the element or book it was listed `in`, the `list` it was in, and the reference that came after it as `before`. The app does not read the `archive` folder. Moving a file back and adding its reference to a list restores it.

### Setting aside and reskinning

The app reads both from a world's files. Since November 2026 it no longer offers either on an aspect's page, so a world sets an element aside or reskins it by editing these files. An element already set aside can still be brought back from its page.

A world records its choices about core elements on its own side. Its `choices.md` lists the core elements it sets aside, each written as kind and id:

```yaml
---
set_aside:
  - need/rest
---
```

A reskin is a world's element that names a core element in `reskins:`. It carries only a new name and new flavor. Its mechanics are read from the core element, so a change to the core element reaches every reskin of it, and the core element itself leaves that world's game:

```markdown
---
name: Storm Lamp
kind: gear
tags: [ harbor, gear, tool ]
reskins: gear/lantern
---

A brass lamp that stays lit in the narrows' wind.
```

### The CRPG

The CRPG module reads a computer RPG's design from the same files as the RPG module. Everything earlier in this section holds for a CRPG: its engine folder, its kinds and elements, its book, owners and add-ons, archiving, and file names. What differs is what the parts of the book stand for, how a division is shown, where the files live, and the appendices.

A CRPG's book is written as layers, each built on the ones below it:

- A **layer** is a division, an element of kind `division`. The book's `divisions:` lists the layers in order.
- A **chapter** in a layer is one of its sub-layers or topics, an element of kind `chapter` listed in the layer's `sections:`.
- A **section** is one sub-topic, an element of kind `module` listed in the chapter's `items:`.

A layer's page lists its chapters and then shows every chapter in it as one continuous page, each with its introduction and its sections written in place in book order. A whole layer therefore reads as one document. A division with a `catalog:` lists elements, as in an RPG's book, and is not shown that way.

A world's CRPG lives in its CRPG folder, `crpg/` unless `world.md` names another with `crpg:`. The folder holds the same files as an RPG folder: `choices.md`, `book.md`, `kinds/`, and `elements/`. The CRPG is built on a base CRPG, which `world.md` names with `crpg_engine:` as a path from the top of the library. A base CRPG is an engine folder like any other, with `engine.md`, `book.md`, `kinds/`, and `elements/`, and a `world.md` that says `only: crpg`, which puts it on the Worlds page in the Game and journal shelf:

```
games/example-crpg/
  world.md                  only: crpg
  engine.md                 the base CRPG's name, and the base RPG it plays by
  book.md                   the base CRPG's book: its title page, layers, and appendices
  kinds/
  elements/
    division/
      the-engine.md         a layer
    chapter/
      rendering.md          a topic in a layer
    module/
      lighting.md           a sub-topic
```

A world with no CRPG has a Build button on the CRPG module's page for each base CRPG on the Worlds page and each base CRPG that another world names. Building writes `crpg_engine:` into the world's `world.md` and lays the world's book out over the base's, as "The engine folder" describes for an RPG.

### Appendices

A CRPG plays by an RPG, and its book can show divisions of that RPG as appendices. A CRPG's `book.md` lists them by the RPG's division ids:

```yaml
appendices: [ division/the-protagonist, division/the-aspects ]
```

The appendices show after the layers in the sidebar, under the heading Appendices. They are read-only, because the RPG is the one place where their text is written, and each one has an Open in RPG button that opens the division in the RPG. Which RPG they come from depends on the CRPG:

- **A world's CRPG** takes them from the world's own RPG, the one its `engine:` and `rpg:` lines name. The world's RPG book is read when the world has one, and the base RPG's book otherwise.
- **A base CRPG** takes them from the base RPG that its `engine.md` names with `rpg:`, as a path from the top of the library:

```markdown
---
name: Example CRPG
rpg: games/example-engine
---
```

A world's CRPG uses the `appendices:` in its own `book.md`, and the base CRPG's list when its own book lists none. A division the RPG does not have shows as an empty appendix that says so. The app does not rewrite an `appendices:` list when a division of the RPG is renamed, because the list belongs to another game. A renamed division keeps its old id in `was:`, and the appendix finds it by that id, so the list keeps working until someone writes the new id into it.

## 12. RPG campaigns and sessions

A world's `rpg-campaign` folder holds its campaigns. A campaign is a folder with a `campaign.md` card. Inside it, each adventure is a folder with an `adventure.md` card, and each session is one or two files in its adventure's folder.

```
harrowgate/
  rpg-campaign/
    the-fog-season/
      campaign.md
      the-missing-ledger/
        adventure.md
        session-1.log.md
        session-1.plan.md
        session-2.log.md
        session-2.plan.md
```

Folders named `archive`, `rules`, `handouts`, and `decks` inside a campaign are not adventures, and `rpg-campaign/decks` is not a campaign.

Archiving something in the app moves it into an `archive` folder beside it: a campaign into `rpg-campaign/archive`, an adventure into its campaign's `archive`, a session's files into its adventure's `archive`, and a rulebook or a handout into an `archive` inside `rules` or `handouts`. The app leaves every `archive` folder out, and moving a thing back out restores it.

### The campaign card

```yaml
---
name: The Fog Season
role: gm
game: own
system: Lantern and Ledger
links:
  - name: Our characters
    url: https://example.com/characters
---
```

| Field | Meaning |
| --- | --- |
| `name` | The campaign's name. Without it, the folder's name is used. |
| `role` | `gm` when the writer runs the campaign, or `player` when the writer plays in it. `player` is the default. |
| `game` | `own` for the world's own game, or `other` for any other game. `other` is the default. |
| `system` | The other game's name. |
| `links` | Pages the table shares, each with a `name` and a `url`. |

### The adventure card

```yaml
---
name: The Missing Ledger
order: 1
---
```

Adventures show in the order of `order`, and then by folder name.

### A session

A session is two files that share a name. `<name>.log.md` is what happened. `<name>.plan.md` is what the game master prepared, and a player's session has no plan. A plan shows only in Narrator view, and only in a campaign whose `role` is `gm`.

The log's header holds the session's facts:

```markdown
---
name: The Ledger Goes Missing
played: 2026-11-05
when: The first night of fog
table: [ Sam, Dana, Rob ]
---

Tomas Reyes met us at the Salt Market and was already shouting.

> [!rumor]
> A dock boy swears he saw Wren leave the market with a book under her coat.
```

| Field | Meaning |
| --- | --- |
| `name` | The session's name, written in both files. Without it, the file's name is used. |
| `played` | The real day the session was played, as `YYYY-MM-DD`. Sessions show in this order, and then by file name. |
| `when` | The date in the game, in any words. |
| `table` | Who was at the table. |

A session that has a plan and no log yet keeps these facts in the plan's header. The text of a log or a plan is ordinary markdown: names link as they do in a wiki entry, and rumors and narrator-only text are written as in section 3.

### Rulebooks

A PDF file in a campaign's `rules` folder is one of its rulebooks, such as `rpg-campaign/the-fog-season/rules/core-rules.pdf`. The book's name is its file name without `.pdf`, with underscores read as spaces, and renaming a book in the app renames the file. The page a book was left on is remembered by each computer and is not written to the world.

### Handouts

A PDF or a picture in a campaign's `handouts` folder is a handout: something the game master gives the table, such as a map or a letter. Pictures can be PNG, JPEG, WebP, or GIF files. A handout's name is its file name without the ending, with underscores read as spaces, and renaming a handout in the app renames the file.

A markdown file in the same folder is a handout made of words, such as `handouts/a-letter-from-the-earl.md`. Its header holds its `name`, and its body is ordinary markdown, where names link and narrator-only text and rumors are written as in section 3. Renaming a text handout in the app changes the `name` and leaves the file where it is.

### Decks

A poker deck with its jokers and the tarot come with the app. Any other deck is a markdown file in `rpg-campaign/decks`, with one card on each line:

```markdown
---
name: Fate Deck
reversals: false
---

Red Joker
Black Joker
1 of Rams
2 of Rams
```

| Field | Meaning |
| --- | --- |
| `name` | The deck's name. Without it, the file's name is used. |
| `reversals` | `true` when a card can come out upside down, as tarot cards do. |

A line may begin with a list mark, and a line that begins with `#` is skipped. A card listed twice is in the deck twice. A file named `poker.md` or `tarot.md` takes the place of the deck that comes with the app.

A campaign remembers what it has drawn in `draws.md` in its own folder, which the app writes. Its header lists the cards drawn from each deck, oldest first, and a card that came out upside down ends with ` (reversed)`. Shuffling a deck back removes its list.

```yaml
---
drawn:
  poker:
    - King of Clubs
  tarot:
    - Four of Wands (reversed)
---
```

