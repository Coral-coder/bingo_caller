# Bingo Caller

A 75-ball bingo caller screen that runs in the browser and is published with GitHub Pages. It is laid out to fit one iPad screen in landscape with no scrolling, and it works offline once it has loaded.

## What it does

- Full B-I-N-G-O board of 1 to 75. Called numbers light up and the newest one glows in its letter's color.
- Current call shown as a big ball, with the previous calls (3 to 8) as smaller balls and a full history (in call order or by letter).
- Spoken calls in the device's voice, with a choice of voice, speed, pitch, volume, call style and an optional chime.
- Auto-call timer (2 to 60 seconds) with an on-screen countdown, plus Start/Pause, Next number, Undo and Reset board.
- 15 built-in patterns (any line, hard way, two lines, four corners, postage stamp, X, plus, T, L, H, U, diamond, picture frame, small frame, blackout) and your own saved patterns. The card on the left animates every way a pattern can be made.
- Optional skip of numbers in columns the pattern never uses.
- Check a card: type a player's numbers and it shows which are called and whether the card is a bingo for the current pattern.
- Tap the board to call a number by hand (for a real ball machine) or to take one back.
- Seven color themes, custom name on screen, brightness of uncalled numbers, and more. Settings and the game in progress are saved on the device, so a refresh doesn't lose the game.
- Keeps the screen awake while calling (where the browser allows it).

## Random draws

Numbers come from the browser's cryptographic random generator (`crypto.getRandomValues`). Each draw uses rejection sampling, so every remaining ball has exactly the same chance with no modulo bias, and it picks from only the balls still in play. `Math.random` is never used.

## Using it on an iPad

Open the Pages link in Safari, tap Share, then Add to Home Screen. Opened from the Home Screen it runs full screen. Tap Start once so Safari allows the voice.

## Keyboard shortcuts

Space start or pause, N / Enter / → next number, U undo, R reset, P patterns, H history, C check a card, M voice on or off, F full screen, S settings.

## Deploying

`.github/workflows/pages.yml` publishes the site to GitHub Pages on every push to `main`.
