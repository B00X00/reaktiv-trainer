// UI-помощники для игр и новых экранов. React в бандле — переменная j; обёртки ленивые (j появляется позже).
EXT.ui = {
  h: (...a) => j.createElement(...a),
  useState: (...a) => j.useState(...a),
  useEffect: (...a) => j.useEffect(...a),
  useLayoutEffect: (...a) => j.useLayoutEffect(...a),
  useRef: (...a) => j.useRef(...a),
  useMemo: (...a) => j.useMemo(...a),
  useCallback: (...a) => j.useCallback(...a),
  get Fragment() {
    return j.Fragment;
  },
  // готовые компоненты приложения (функции-объявления, доступны сразу)
  Terminal: Zp, // <Terminal init={() => t} onRun={(t, line) => …} height="min(56dvh,480px)" /> — настоящий терминал курса
  TermView: ro, // <TermView lines={[{t, c, x}]} title="…" /> — статичный «снимок» терминала
  Inline: bs, // <Inline s="текст с `командами`" /> — текст с кликабельными командами
  // утилиты
  clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  rand: (n) => Math.floor(Math.random() * n),
  pick: (arr) => arr[Math.floor(Math.random() * arr.length)],
  shuffle: (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const k = Math.floor(Math.random() * (i + 1));
      [a[i], a[k]] = [a[k], a[i]];
    }
    return a;
  },
};
