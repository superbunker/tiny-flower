# tiny flower

Slow, endless music made only of sine waves, after the album *tiny flower*. Each note is a few sines about a cent
apart, so it shimmers by beating against itself. Each note also has its own loop of slow swells. The loops are all
different lengths and change a little as they go round, so the combination keeps changing.

## Use it

Open **<https://superbunker.github.io/tiny-flower/>**, or download this folder and double-click **`index.html`**, which
needs no install or internet connection. The page remembers its settings in that browser.

- **Play** streams an endless piece. Changes glide in within a few seconds, except the seed, which starts a new piece.
- **Render** makes a WAV of a fixed length (up to 20 minutes, faded out). It is the start of the same piece Play gives
  with those settings. The settings are stored in the file; to read them: `tail -c 600 file.wav | strings`

From the terminal: `node bin/render.mjs --seed 7 --seconds 300 --character wide --key D --tuning 1 --out renders/`

## Controls

| | |
|---|---|
| **seed** | everything follows from it: the same seed and settings give the same piece |
| **character** | *wide*: slow open chords. *low*: deeper and sparser. *dark*: a restless cluster over very low notes. *series*: whole-number harmonics pulsing together, with a small high tune. *wander* moves between them every 5 to 10 minutes at the starting pace, sometimes two at once |
| **key** | the root: *wilted F#*, the album's own (93.73 Hz, about 23 cents sharp), or any key at concert pitch (A = 440). The notes lean major |
| **pace** | how fast everything changes: swells, loops, the *series* pulse and the time between characters. It starts at 50%. Pitch and shimmer stay as they are |
| **tuning** | *wilted* is equal temperament, as on the album; *pure* tunes each note to a whole-number ratio of the root (5/4, 4/3, 3/2, 5/3, 7/4 ...). The harmonics in *series* are whole-number ratios at either end |
| **shimmer** | how far apart each note's sines are, in cents. The album is about 1.1; 0 is still |
| **density** | how many of the swells sound |
| **depth** | towards high notes or low ones |
| **width** | how wide the stereo image is |
| **small speakers** | adds higher tones that hint at the lowest notes |

## Files

```
index.html        the app (the engine is inlined into it)
engine.js         the sound engine: runs in a worker, in Node, or on a page
bin/render.mjs    command-line WAV renderer
test/test.mjs     checks repeatability, tuning, keys, clicks, an hour of wandering, and speed
tools/inline.mjs  after editing engine.js, run: node tools/inline.mjs   (copies it into index.html)
```
