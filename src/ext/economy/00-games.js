// Подмена списка мини-игр: вместо старых викторин — новые игры из EXT.games. Прогресс старых игр переносится по порядку.
{
  if (EXT.games.length) {
    const OLD = vs.map((g) => g.id); // старые id: k8s, chmod, logs, typing, pipes
    const list = EXT.games.slice().sort((a, b) => a.price - b.price);
    vs.length = 0;
    vs.push(...list);
    for (const k of Object.keys(Jl)) delete Jl[k];
    for (const g of list) Jl[g.id] = g;

    const origKf = kf;
    kf = function (t) {
      const e = origKf(t);
      const ids = new Set(vs.map((g) => g.id));
      const owned = [];
      for (const id of e.owned || []) {
        const i = OLD.indexOf(id);
        const nid = i >= 0 && vs[i] ? vs[i].id : id;
        if (ids.has(nid) && !owned.includes(nid)) owned.push(nid);
      }
      const keep = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => ids.has(k)));
      return { ...e, owned, best: keep(e.best), plays: keep(e.plays) };
    };
    if (EXT.dev && typeof location !== "undefined" && /[?&]dev=all/.test(location.search)) {
      const prev = kf;
      kf = (t) => {
        const e = prev(t);
        return { ...e, owned: vs.map((g) => g.id), coins: Math.max(e.coins || 0, 9999) };
      };
    }
  }
}
