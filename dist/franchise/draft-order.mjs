// The NFL draft order, shared by the draft (personnel.mjs) and pick valuation (market.mjs).
// NFL order: non-playoff clubs by record, then playoff clubs by the round they went out in;
// the champion picks last and the runner-up 31st. Ties: worse record, then point differential.
// (Sorting every club by record alone let a 13–4 champion pick ahead of 11–6 wild cards.)
export function draftOrder(s) {
  const exit = new Map(),
    rounds = s.phase === "offseason" ? s.playoffs?.rounds || [] : [];
  rounds.forEach((games, r) => {
    for (const g of games) {
      if (!g.score) continue;
      const won = g.score[0] > g.score[1];
      exit.set(won ? g.b : g.a, r + 1);
      if (games.length === 1 && r === rounds.length - 1) exit.set(won ? g.a : g.b, r + 2);
    }
  });
  return Array.from({ length: 32 }, (_, i) => i).sort(
    (a, b) =>
      (exit.get(a) || 0) - (exit.get(b) || 0) ||
      s.teams[a].w - s.teams[b].w ||
      s.teams[a].pf - s.teams[a].pa - (s.teams[b].pf - s.teams[b].pa) ||
      a - b,
  );
}
