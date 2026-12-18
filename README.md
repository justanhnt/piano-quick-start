# Piano Quick Start

Learn a song on the piano one step at a time, in the browser.

- **Follow along** – the song runs at a pace you choose (with a count-in and metronome); keys, hands and fingers light up in time.
- **Practise & listen** – the page hears your piano through the microphone (or a MIDI keyboard) and waits on each step until the right notes are played. Wrong notes are counted.

The site is static and is published with GitHub Pages. Songs are ABC files in [`data/songs`](data/songs).

## Add a song

1. Open **Add a song** on the site, write or paste the tune, and check the preview.
2. Press **Open a pull request on GitHub**. GitHub opens with `data/songs/<name>.abc` filled in.
3. The pull request check reads the tune. When the request is merged, the site rebuilds and the song appears.

You can also add the file by hand. What a song file needs:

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

- File name: lower-case letters, digits and dashes, ending in `.abc`.
- One voice per hand (`V:RH`, `V:LH`). With a single voice everything is the right hand.
- Fingers: `!1!`…`!5!` before a note (1 = thumb). Mark the first note and each place the hand moves; the notes in between are filled in.
- `% level: …` is optional and shows as a tag in the song list.
- Repeats are read straight through, so write repeated sections out.

## Run it locally

```
npm install
npm run dev      # http://localhost:3000
npm test         # parser, pitch detection and every song in data/songs
npm run build    # static site in ./out
```

## Publish

1. Push the project to GitHub on the `main` branch.
2. In the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Every push to `main` runs `.github/workflows/pages.yml`, which tests, builds and deploys the site.
