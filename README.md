# Million Dollar Idle

A static, screen-by-screen idle game for mobile browsers. The goal: earn **$1,000,000**.

## How to play
- Each tab at the bottom is a business: **Lemonade Stand → Food Truck → Diner → Tech Startup**.
- Tap the big button to earn by hand. Buy levels to earn automatically every second.
- Every business doubles its income at levels 25, 50, 100 and 200, and has its own upgrades.
- **HQ** holds company-wide upgrades (tap power, global income, better offline earnings) and your stats.
- Close the game and come back: your businesses keep earning while you're away (50% for up to 2h, better with the Accountant).
- A gold dot on a tab means something there is affordable.

## Run it
No build step. Open `index.html` in a browser, or serve the folder and open it on your phone:

```sh
python3 -m http.server 8000
```

On a phone, "Add to Home Screen" runs it full-screen. Progress is saved in `localStorage`.

## Files
- `economy.js` – all game data (businesses, costs, upgrades) and rules. No DOM, so it also runs in Node.
- `game.js` – screens, game loop, saving, offline earnings.
- `style.css`, `index.html`, `manifest.json` – layout and mobile setup.
- `tools/sim.js` – balance check. Simulates a player buying the best-value thing each second:
  `node tools/sim.js 3` (3 taps/sec) or `node tools/sim.js 0` (fully idle).
  Current tuning: about 14 min for an optimal player, about 37 min fully idle.

## Tuning
Edit the numbers in `economy.js` (`BUSINESSES`, `MILESTONES`, `HQ_UPGRADES`), then rerun `tools/sim.js`.
