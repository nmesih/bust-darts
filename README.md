# Bust

A fast, phone-first dart scorer for team games like 301 and 501. No install, no account, no server: one HTML page that also works offline once opened.

<p align="center"><img src="icon-512.png" width="120" alt="Bust icon"></p>

## Rules it follows

- Pick a starting score (201, 301, 501, 701 or any custom number) and set up 2 to 4 teams.
- Teams take turns; inside a team, players rotate (A1, B1, A2, B2, ...).
- Each turn a player throws 3 darts and you enter the **turn total**.
- **Exact zero wins.** If a turn goes past the remaining score, it's a **bust**: the whole turn is void and play passes to the next team.

## Features

- Big remaining scores per team, whose turn it is, and live preview ("will bust" / "finishes!") while typing
- Each player's contribution, average, best turn and busts
- Undo (even after the game ends), rematch, remembered team and player names
- Game survives page reloads; screen stays awake during play where supported
- Installable to the home screen and works offline

## Use it on your phone

Open the GitHub Pages link of this repo, then:

- **iPhone (Safari):** Share → *Add to Home Screen*
- **Android (Chrome):** menu → *Add to Home screen* / *Install app*

One phone keeps the score; data is stored only in that phone's browser.

## Run locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.
