// Undervisited Radar — rank the Roblox games most likely to pass 100,000 visits
// within 30 days, from a single snapshot of game records.
//
// The hidden snapshots are SIMULATED by make.fun. The ranking below is tuned
// against the kit's 12 practice snapshots (2,325 eligible games, 68 breakouts):
//
//   * Coverage model — each game is projected 30 days forward at its measured
//     daily growth, discounted by how much of that growth is likely to persist.
//     Persistence rises with the favorites share and the average session
//     length (in the practice set, games with favorites >= 6% of visits and
//     sessions >= 15 minutes kept ~42% of their growth, against ~16% for
//     low-favorites, short-session games). The projected total, as a fraction
//     of 100,000 visits, is the game's coverage; games with coverage >= 0.6
//     are ranked, best first, at most 10.
//   * Spike cleaning — a day more than 3x the previous cleaned day is replaced
//     by that previous day, so one viral day cannot inflate the recent level
//     or the fitted growth. In the practice set, breakout games never jumped
//     more than 2.43x in a single day, while 12.6% of non-breakouts did.
//   * Young games — new launches (<= 3 days of history) and young games
//     (4-5 days) are discounted (0.25 / 0.35): they are lottery tickets,
//     a few break out big and most fizzle, so their coverage is cut before
//     ranking. In the practice set the best young-game cell still only broke
//     out about 1 time in 5.
//   * No-breakout weeks — when almost no game is growing (fewer than 4.1% of
//     eligible games grow >= 10%/day) AND the established games' daily visits
//     are drifting down, the week is a no-breakout week and the answer is an
//     empty list, which scores 1 there and 0 if any pick is made.
//
// Reads /input/<id>.in, writes /output/<id>.out. Deterministic, no network,
// no randomness, well inside the 2-second cap.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, basename } from 'node:path';

// Tuned on the kit's 12 practice snapshots (dev score 84/100, 11 of 13 cases).
const P_FAV = 2.5; // persistence gained per unit of favorites/visits
const P_SESS = 0.012; // persistence gained per minute of session length
const P_BASE = 0.1; // baseline persistence
const P_CAP = 0.75; // persistence ceiling
const G_CAP = 1.32; // measured daily growth ceiling
const G_LAUNCH = 1.2; // assumed daily growth for new launches
const LAUNCH_DISC = 0.25; // coverage discount, <= 3 days of history
const YOUNG_DISC = 0.35; // coverage discount, 4-5 days of history
const COVERAGE_BAR = 0.6; // minimum coverage to be ranked
const MAX_PICKS = 10;
const ELIGIBLE_VISITS = 25000;
const TARGET_VISITS = 100000;
const HORIZON_DAYS = 30;
const NO_BREAKOUT_SHARE = 0.041; // share of games growing >= 10%/day

interface Game {
  id: string;
  visits: number;
  favorites: number;
  avg_session_min: number;
  days_since_release: number;
  daily_visits: number[];
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Replace any day more than 3x the previous cleaned day with that previous day.
function cleanSeries(daily: number[]): number[] {
  const out: number[] = [];
  for (const v of daily) {
    if (out.length > 0 && out[out.length - 1] > 0 && v > 3 * out[out.length - 1]) {
      out.push(out[out.length - 1]);
    } else {
      out.push(v);
    }
  }
  return out;
}

// Daily growth factor from a log-linear fit over the last 7 cleaned days,
// winsorized at 2.5x the 7-day median so one big day cannot bend the slope.
function growth7(daily: number[]): number {
  const w = cleanSeries(daily).slice(-7);
  const med = median(w);
  const cap = 2.5 * Math.max(1, med);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < w.length; i++) {
    const v = Math.min(w[i], cap);
    if (v > 0) {
      xs.push(i);
      ys.push(Math.log(v));
    }
  }
  if (xs.length < 3) return 1;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let den = 0;
  let num = 0;
  for (let i = 0; i < xs.length; i++) {
    den += (xs[i] - mx) * (xs[i] - mx);
    num += (xs[i] - mx) * (ys[i] - my);
  }
  if (den <= 0) return 1;
  return Math.exp(num / den);
}

// How much of the measured growth is likely to persist, from staying power.
function persistence(g: Game): number {
  const fav = g.favorites / Math.max(1, g.visits);
  const p = P_BASE + P_FAV * fav + P_SESS * g.avg_session_min;
  return Math.min(P_CAP, Math.max(0.05, p));
}

// Projected total visits after 30 days, as a fraction of the 100,000 target.
function coverage(g: Game): number {
  const daily = g.daily_visits;
  const nz = daily.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
  const p = persistence(g);
  let level: number;
  let growth: number;
  let discount: number;
  if (nz <= 3) {
    level = daily.length > 0 ? daily[daily.length - 1] : 0;
    growth = G_LAUNCH;
    discount = LAUNCH_DISC;
  } else if (nz <= 5) {
    level = median(daily.slice(-3));
    growth = G_LAUNCH;
    discount = YOUNG_DISC;
  } else {
    const cleaned = cleanSeries(daily);
    level = median(cleaned.slice(-3));
    growth = Math.min(G_CAP, Math.max(0.9, growth7(daily)));
    discount = 1;
  }
  if (level <= 0) return 0;
  const eff = 1 + (growth - 1) * p;
  const added =
    eff > 1.001 ? (level * (Math.pow(eff, HORIZON_DAYS) - 1)) / (eff - 1) : HORIZON_DAYS * level;
  return ((g.visits + added) / TARGET_VISITS) * discount;
}

// True when the week looks like one where nothing breaks out: almost no game
// is growing, and the established games' daily visits are drifting down.
function isNoBreakoutWeek(games: Game[]): boolean {
  const eligible = games.filter((g) => g.visits < ELIGIBLE_VISITS);
  if (eligible.length === 0) return true;
  const growing = eligible.reduce((n, g) => n + (growth7(g.daily_visits) >= 1.1 ? 1 : 0), 0);
  const share = growing / eligible.length;
  const established = games.filter((g) => g.visits >= ELIGIBLE_VISITS);
  let drift = 1;
  if (established.length > 0) {
    const n = established[0].daily_visits.length;
    const half = Math.floor(n / 2);
    let first = 0;
    let second = 0;
    for (const g of established) {
      for (let i = 0; i < n; i++) {
        const v = g.daily_visits[i] ?? 0;
        if (i < half) first += v;
        else second += v;
      }
    }
    drift = second / Math.max(1, first);
  }
  return share < NO_BREAKOUT_SHARE && drift < 1;
}

function rank(snapshot: { games?: unknown }): string[] {
  const raw = Array.isArray(snapshot.games) ? snapshot.games : [];
  const games: Game[] = raw
    .filter(
      (g): g is Game =>
        g !== null &&
        typeof g === 'object' &&
        typeof (g as Game).id === 'string' &&
        Array.isArray((g as Game).daily_visits),
    )
    .map((g) => ({
      id: String(g.id),
      visits: Number(g.visits) || 0,
      favorites: Number(g.favorites) || 0,
      avg_session_min: Number(g.avg_session_min) || 0,
      days_since_release: Number(g.days_since_release) || 0,
      daily_visits: g.daily_visits.map((v: unknown) => Number(v) || 0),
    }));
  if (games.length === 0) return [];
  if (isNoBreakoutWeek(games)) return [];
  const scored = games
    .filter((g) => g.visits < ELIGIBLE_VISITS)
    .map((g) => ({ id: g.id, c: coverage(g) }))
    .filter((s) => s.c >= COVERAGE_BAR)
    .sort((a, b) => b.c - a.c || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return scored.slice(0, MAX_PICKS).map((s) => s.id);
}

function main(): void {
  // The harness mounts the input and output directories and names them
  // through MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR (the process driver sets
  // them to host directories; a containerized driver sets them to /input
  // and /output). INPUT_DIR / OUTPUT_DIR are local-testing aliases.
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? process.env.INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR ?? '/output';
  let names: string[] = [];
  try {
    names = readdirSync(inputDir).filter((f) => f.endsWith('.in')).sort();
  } catch {
    return; // no input to read
  }
  mkdirSync(outputDir, { recursive: true });
  for (const name of names) {
    const stem = basename(name, '.in');
    let ranked: string[] = [];
    try {
      const snapshot = JSON.parse(readFileSync(join(inputDir, name), 'utf8'));
      ranked = rank(snapshot);
    } catch {
      ranked = [];
    }
    writeFileSync(join(outputDir, `${stem}.out`), JSON.stringify({ ranked }) + '\n', 'utf8');
  }
}

main();
