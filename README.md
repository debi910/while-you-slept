# While You Slept

**A sneaking game where the monster is your own worry.**

It's 1 AM and something is on your mind. Type it. AI turns your worry into a small 3D room, and the worry in it chases you. Get past it and get to bed.

**Play: https://while-you-slept.vercel.app**

**Watch the demo (72 seconds): https://youtu.be/t_0FDsWxtZ8**

**Devpost entry: https://devpost.com/software/while-you-slept**

![The worry sits down to watch a show while you sneak to bed](docs/show.jpg)

Built for Larpathon, 22 December 2026. The brief was to turn a real problem from daily life into a playable game.

## The real problem

At 1 AM a worry feels huge, and you are alone with it. What I actually do is put on something engaging until my head lets go. So that is the main move in the game.

| What it feels like | In the game |
|---|---|
| The more you fight it, the bigger it gets | Running feeds the worry. It grows and speeds up |
| Stopping for a moment helps | Breathing calms you, and a calm worry stops moving |
| Putting a show on takes your mind off it | Reach the TV and the worry sits down to watch, with popcorn. The AI writes a silly show each time |
| The night runs out | Every step costs five minutes, and the alarm is at 7:00 |
| You think you are the only one awake | Leave your room in the neighbourhood, and see in the morning who else faced it |

| Your words become a room | Rooms other people face |
|---|---|
| ![](docs/room.jpg) | ![](docs/map.jpg) |

## How to play

Arrow keys or WASD to move, Space to breathe, R to restart, H for a hint, Esc to leave. On a phone, swipe to move and tap to breathe. Time only passes when you act.

- **Practice room and demo:** a coached room that teaches the game in 14 moves, or a demo that plays itself
- **Build it:** your own worry, built by AI
- **Tonight's five:** the same five rooms for everyone, new each day
- **The neighbourhood:** face the rooms other people left. If someone faces yours while you are here, you hear about it

## What the AI does, and what it does not

The AI reads your sentence and picks the theme, layout, traps, rule, creature and TV set from a [fixed menu](src/core/menu.ts). It writes the names, the worry's lines and the show itself. The game highlights the words it reacted to, and drops any quote you did not write.

The AI does not place anything. Ordinary code [arranges the room](src/core/generate.ts) and [searches for a way out](src/core/sim.ts) before you see it. If it finds none, it tries another arrangement, then removes a trap. Then a [simulated beginner](src/core/beginner.ts) plays several arrangements, so your first room is kind and later ones are harder.

1. `gemini-3.5-flash-lite` on Google AI Studio
2. `openai/gpt-oss-120b` on Groq, then `openai/gpt-oss-20b`
3. A built-in builder that matches keywords. It is not AI, and the game says so when it is used

## What is real and what is ours

- The numbers in the morning report are counted from recorded runs. If there are none, there is no report.
- The first 20 rooms on the map were written by us and are labelled that way.
- Your exact words are sent to the AI provider to build the room. They are not stored in our database or shown to other players. The AI is told to keep private details out of the names it invents, but it can make mistakes.
- Runs come from the player's browser, so a determined person could send false ones.
- Worries that mention self-harm or abuse open a helpline page instead of a game. The check is a word list plus the AI's own judgement, and can miss things.
- This is a game, not a treatment for insomnia or anxiety.

## Run it

```bash
npm install
npm run dev        # the game, with the built-in builder
npm test           # rules, builder and one room for each trap combination and layout
npm run test:rooms # five of each: 4,320 rooms
```

No keys are needed. To use live AI, deploy to Vercel and set `GROQ_API_KEY` or `GEMINI_API_KEY`. For the shared neighbourhood, run [supabase/schema.sql](supabase/schema.sql) in a Supabase project and set `SUPABASE_URL` and `SUPABASE_KEY` (the publishable key; the build refuses a secret one).

## Built with

TypeScript, Three.js, Vite, Vitest, Vercel Functions, Supabase, Groq, Google AI Studio. Fonts: Bagel Fat One and Figtree (OFL). All models are made of code and all sounds are synthesised. Code written with Claude Code during the event.

MIT licence.
