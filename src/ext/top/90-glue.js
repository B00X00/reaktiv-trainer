// Подмена базовых функций симулятора: дополнительное состояние и запасной разбор неизвестных команд.
{
  const origLc = lc;
  lc = function () {
    const t = origLc();
    for (const f of EXT.stateInit) f(t);
    return t;
  };

  const origH1 = h1;
  h1 = function (t, e, n) {
    if (EXT.fallbacks.length) {
      const m = /^\s*(\S+)/.exec(e);
      if (m && m[1] !== "sudo" && !tn[m[1]]) {
        const tok = Mk(e);
        for (const fb of EXT.fallbacks) {
          const r = fb(t, tok[0], tok.slice(1), n || {});
          if (r) {
            t.ran.push(tok.join(" "));
            return r;
          }
        }
      }
    }
    return origH1(t, e, n);
  };
}
