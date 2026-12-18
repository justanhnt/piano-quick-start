# Piano Quick Start

Learn a song on the piano one step at a time, right in your browser.

**▶ Try it online: https://justanhnt.github.io/piano-quick-start/**

Nothing to install. Open the link, pick a song, and play.

![Follow along mode: the sheet music, the note to play, both hands and the keyboard on one screen](docs/follow-along.jpg)

Everything you need is on one screen: the sheet music, the note to play now, which hand and finger, and the keyboard.

## How it works

1. **Pick a song** from the list.
2. **Choose a mode:**
   - **Follow along** – the song plays at a pace you set. The keys, hands and fingers light up in time, and you play with it. Nothing is marked, so it is a good way to get to know a song.
   - **Practise & listen** – the page listens to your piano and waits on each note until you play it right. Wrong notes are counted.
3. **Choose your hands:** both, left only, or right only.
4. **Play.** The screen always shows:
   - which key to press (lit on the keyboard),
   - which hand (blue = left, red = right),
   - which finger (1 = thumb … 5 = little finger),
   - where you are in the sheet music.

### Ways to play your notes

| Way | How |
| --- | --- |
| Real piano or keyboard | In **Practise & listen**, press **Listen to my piano** and allow the microphone. |
| MIDI keyboard | Press **Use MIDI keyboard** (Chrome or Edge). |
| No instrument | Tap or click the keys on the screen. |

### Tips

- Start in **Follow along** at a slow pace, then raise it.
- Use a quiet room for the microphone, and put the phone or laptop close to the piano.
- Single notes are recognised best. Chords and two hands together are harder for the microphone, so a wrong note there can sometimes be missed.

![Practise and listen mode: a wrong key is marked in dark red and the song waits for the right note](docs/practise-and-listen.jpg)

*Practise & listen: a wrong key is marked, and the song waits for the right one.*

## Songs

Beginner songs such as Twinkle Twinkle, Ode to Joy, Happy Birthday and Jingle Bells, plus Vietnamese songs: Kìa Con Bướm Vàng, Trống Cơm and Lý Cây Bông.

**Want to add a song?** See [CONTRIBUTING.md](CONTRIBUTING.md). You only need to write the notes as text; no programming.

## Run it on your own computer

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Then open http://localhost:3000.

Other commands:

| Command | What it does |
| --- | --- |
| `npm test` | Checks the code and every song file. |
| `npm run build` | Builds the website into the `out` folder. |

## How the site is published

The site is hosted on GitHub Pages. Every change merged into the `main` branch is tested, built and published automatically (see `.github/workflows/pages.yml`). There is no server: the songs are plain text files in [`data/songs`](data/songs).
