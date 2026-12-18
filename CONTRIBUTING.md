# Contributing

Thank you for helping! The most useful thing you can add is a **song**.

## Add a song

Songs are written in [ABC notation](https://abcnotation.com/learn), a way to write music as plain text. Each song is one file in the [`data/songs`](data/songs) folder.

### The easy way (no tools needed)

1. Open **[Add a song](https://justanhnt.github.io/piano-quick-start/songs/new/)** on the site.
2. Write or paste the song. The preview shows the sheet music as you type, and tells you if something is wrong.
3. Press **Open a pull request on GitHub**. GitHub opens with the file already filled in.
4. Press **Propose changes**, then **Create pull request**.

That's it. The song is checked automatically, and it appears on the site once the pull request is merged.

### By hand

Add a file named like `my-song.abc` (lower-case letters, numbers and dashes) to `data/songs`, then open a pull request.

### What a song file looks like

```abc
X:1
T:My Song
% level: Beginner
C:Composer
M:4/4
L:1/4
Q:1/4=90
%%score {RH | LH}
V:RH clef=treble
V:LH clef=bass
K:C
[V:RH] !1!C D E F | G2 G2 |]
[V:LH] !5!C,4 | !1!G,2 !5!C,2 |]
```

| Line | Meaning |
| --- | --- |
| `X:1` | Always the first line. |
| `T:` | Title. |
| `% level:` | Optional. Shown as a tag: First steps, Beginner, Improver, Intermediate. |
| `C:` | Composer, or "Traditional". |
| `M:` | Time signature, such as `4/4` or `3/4`. |
| `L:` | The length of one plain note. `1/4` is a quarter note. |
| `Q:` | Tempo. `1/4=90` means 90 quarter notes a minute. |
| `V:RH`, `V:LH` | One line for each hand. With only one, everything is the right hand. |
| `K:` | Key. **Required**, and it must be the last line before the notes. |

### Writing the notes

| You write | You get |
| --- | --- |
| `C D E F G A B` | Middle C and the notes above it. |
| `c d e` | One octave higher. |
| `C, D, E,` | One octave lower (used for the left hand). |
| `C2` / `C4` | Twice / four times as long. |
| `C/` | Half as long. |
| `C>D` | Long–short (dotted rhythm). |
| `^F` / `_B` | F sharp / B flat. |
| `z` | A rest. `z2` is a longer rest. |
| `[CEG]` | Notes played together (a chord). |
| `\|` | A bar line. End the song with `\|]`. |
| `[V:RH]` / `[V:LH]` | Start of a line for the right / left hand. |

### Fingers

Put `!1!` to `!5!` before a note: 1 is the thumb, 5 is the little finger.

You do not need to mark every note. Mark the **first note** and every place where the **hand moves**; the notes in between are worked out automatically. The Add a song page tells you how many notes still have no finger.

### Rules for songs

- **Only songs that are free to share.** Traditional songs and old songs whose copyright has ended are fine. Songs by living or recent composers are not, unless you have permission. Please say where the song comes from in the pull request.
- **Write repeats out in full.** Repeat signs are not followed.
- **Check it by ear.** Play the song in Follow along mode and make sure it sounds right.
- Keep it playable for beginners: clear fingering, and not too fast.

## Change the code

```
npm install
npm run dev      # the site, at http://localhost:3000
npm test         # must pass before a pull request
```

Where things are:

| Folder | What is in it |
| --- | --- |
| `data/songs` | The songs. |
| `app`, `components` | The pages and the practice screen. |
| `lib/abc` | Reads ABC notation and splits a song into steps. |
| `lib/audio` | Microphone listening and note recognition. |
| `lib/practice` | The rules of practice mode. |
| `tests` | Tests, including a check of every song file. |

Open a pull request with a short description of what you changed and why.
