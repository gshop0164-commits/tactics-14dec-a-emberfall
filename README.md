# Emberfall Tactics

[![competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/gshop0164-commits/tactics-14dec-a-emberfall/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/gshop0164-commits/tactics-14dec-a-emberfall/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A turn-based grid skirmish: five heroes — knight, archer, mage, cleric and rogue —
against a seven-strong warband across a river, ruined walls, pine forest and hills.

- **2 action points** per hero: move, attack, signature ability, or wait.
- **Abilities:** Shieldwall (armour + taunt), Aimed Shot, Fireball (3×3 blast),
  Mend (heal), Shadowstep (teleport + bonus damage).
- **Terrain matters:** forest gives cover, hills give high ground, walls block
  arrows, the river splits the field.
- Defenders **counterattack**, the rogue **flanks** for bonus damage, and the
  warband AI hunts your weakest hero while its shaman heals.
- Turn-order strip, battle log, hit-chance previews, particles, damage numbers,
  procedural sound. Mouse + keyboard (Tab / A / Space / R / H).

## Play

```sh
node serve.ts        # http://localhost:8080
```

Or open `game/index.html` in a browser — plain static files, no build, no network.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. Original code, art and names.
