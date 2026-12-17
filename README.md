# The Long Walk — Beyond Scripted NPCs (WOX-HACK-26 · PS 9.11)

Pixel stick-figure RPG-platformer where every NPC (and your pet fox-spirit Pixel) is an AI *mind*:
persona + grounded lore + memory + trust + allowed actions. Plan & reasoning: [`docs/PLAN.md`](docs/PLAN.md).

## Run
```bash
npm install
cp .env.example .env      # put your OpenRouter key in OPENROUTER_API_KEY (free models are auto-discovered)
npm run dev               # http://localhost:8080  (use Chrome or Edge)
```
No key / no internet? The game still works: NPCs fall back to the offline brain automatically.

## Controls
| | Keyboard / mouse | Controller |
|---|---|---|
| Move | A D / arrows | Left stick / D-pad |
| Jump (hold = higher) | Space W | A |
| Attack | J X / left click | X / RT |
| Talk | E (near NPC; anywhere = Pixel) | Y |
| Command Pixel | Q / right click | LB RB |
| Pause / Mind Inspector | Esc / F2 | Start / Back |
In dialogue: pick a suggested question, type, or speak (🎤). Controller: D-pad + A, X = speak, B = leave.

## Where the story devs edit
- `src/content/npcs.json` — NPC cards (persona, lore facts, topics, allowed actions, voice).
- `src/content/world.ts` — zones, platforms, enemies, NPC positions, checkpoints.

## AI architecture
`src/game/ai/mind.ts` builds each turn: persona + retrieved lore (only facts the NPC may state) + memory + trust + game state →
`vite/openrouter.mjs` (server-side key, free-model failover across different providers) → JSON validation → action allow-list →
memory/trust update. Any failure falls through to the offline brain. Press **F2** to see lore retrieved, memory, raw model output, provider and latency.
