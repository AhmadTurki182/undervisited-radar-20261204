[![make.fun · u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/AhmadTurki182/undervisited-radar-20261204/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/leaderboard)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/AhmadTurki182/undervisited-radar-20261204/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

# Undervisited Radar

A ranking program for make.fun's **Undervisited Radar: Rank the Next Roblox
Breakout** bounty. Given one JSON snapshot of Roblox game records, it writes
a ranked shortlist (at most 10) of the games most likely to pass 100,000
total visits within the following month. Only games below 25,000 visits may
be ranked.

## How it ranks

The hidden snapshots are simulated, so the ranking is tuned to the kit's
practice snapshots, not to real-world Roblox intuition:

- **Coverage model.** Each game is projected 30 days forward at its measured
  daily growth, discounted by how much of that growth is likely to persist.
  Persistence rises with the favorites share and the average session length:
  in the practice set, games with favorites at 6% or more of visits and
  sessions of 15 minutes or more kept about 42% of their growth, against
  about 16% for low-favorites, short-session games. The projected total, as
  a fraction of 100,000 visits, is the game's coverage; games with coverage
  of 0.6 or more are ranked, best first.
- **Spike cleaning.** A day more than 3x the previous cleaned day is replaced
  by that previous day, so one viral day cannot inflate the recent level or
  the fitted growth. In the practice set, breakout games never jumped more
  than 2.43x in a single day, while 12.6% of non-breakouts did — the
  single-spike game is the trap this bounty warns about.
- **Young games discounted.** New launches (3 or fewer days of history) and
  young games (4-5 days) have their coverage cut to 0.25 and 0.35. They are
  lottery tickets: a few break out big and most fizzle, so they must earn
  their place at a discount.
- **No-breakout weeks.** When almost no game is growing (fewer than 4.1% of
  eligible games grow 10% or more per day) and the established games' daily
  visits are drifting down, the week is a no-breakout week and the answer is
  an empty list — which scores 1 there, while any pick scores 0.

## Run it

The grader runs `node /bot/main.ts` with no arguments. The program reads
the input directory named by `MAKEFUN_INPUT_DIR` (`/input` in the container)
and writes `<id>.out` files to the directory named by
`MAKEFUN_OUTPUT_DIR` (`/output` in the container), each as
`{"ranked": [...]}`.
For local testing, `INPUT_DIR` and `OUTPUT_DIR` are aliases for the same
two directories. It is deterministic, uses no
network, and runs in milliseconds on a snapshot of a few hundred games.
To reproduce the scores below, put one `.in` file in a directory, run
`INPUT_DIR=<dir> OUTPUT_DIR=<out> node main.ts`, then score `<out>/<id>.out`
with the kit's checker:
`node examples/reference/checker/pack/main.ts <input> <reference> <answer>`.

## Local scores

On the kit's 13 public examples (exact kit checker): **84/100, 11 of 13
cases pass** — the brief example (4 points) and all 3 no-breakout weeks pass,
the 3 viral weeks pass (0.51–0.86), and the quiet and normal weeks pass
except two near-misses (0.17 and 0.34 against the 0.4 bar), where the true
breakouts cleared 100,000 visits by 1% or less and sat just below the
coverage bar.
