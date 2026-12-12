# best-maze-game-20261212-1200

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/wildzanboboboi-max/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/wildzanboboboi-max/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Deep.** A complete original maze game: five procedurally generated depths (15×15 up to 31×31, seeded, with loops knocked through the walls) explored by lantern light. The light reveals the corridors around you, and every cell you have ever seen is inked onto the parchment map in the corner — the map fills as you go, marking you, the glowing EXIT portal, the brass key and the barred door once you have seen them. From Depth II on, the barred door blocks the solution path and its key lies off in the dark, forcing a real detour. Every run is timed and every step counted: HUD shows time (including hint penalties), steps, map percentage, key state and hints left; each depth ends with a star rating and the fifth ends with a full run summary. Hints trace the true BFS path to the key or exit for a few seconds at +10 seconds each, three per depth. Original names, art and synthesised sounds; canvas 2D, keyboard + mouse, no network, no libraries.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Hand in / verify the dossier locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Controls: WASD / arrow keys move · click a revealed corridor to walk there · H hint (+10s) · R restart depth · M mute · Enter start / continue. Deterministic screenshot scenes from `?shot=play|key|deep|end&seed=7` (see `shots.json`): each scene walks the real solution path, counting real steps and inking the real map, so the frames are genuine game states.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
