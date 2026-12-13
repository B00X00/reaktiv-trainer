// Курс: вставка новых модулей, инцидентов, сценариев сложного режима и правок существующих уроков.
{
  // 1. новые инциденты
  for (const inc of EXT.incidents) {
    if (co[inc.id]) throw new Error("инцидент уже есть: " + inc.id);
    hS.push(inc);
    co[inc.id] = inc;
  }
  // 2. сценарии сложного режима
  for (const s of EXT.scenarios) Ge.push(s);

  // 3. правки существующего содержимого (до вставки модулей, чтобы id уроков находились)
  const lessonById = (id) => {
    for (const m of za) for (const l of m.ls || []) if (l.id === id) return l;
    for (const e of EXT.modules) for (const l of e.mod.ls || []) if (l.id === id) return l;
    throw new Error("нет урока " + id);
  };
  EXT.api.lesson = lessonById;
  EXT.api.setStep = (lessonId, idx, step) => {
    const l = lessonById(lessonId);
    if (!l.steps[idx]) throw new Error("нет шага " + lessonId + "[" + idx + "]");
    l.steps[idx] = step;
  };
  EXT.api.patchStep = (lessonId, idx, patch) => {
    const l = lessonById(lessonId);
    if (!l.steps[idx]) throw new Error("нет шага " + lessonId + "[" + idx + "]");
    Object.assign(l.steps[idx], patch);
  };
  // вставить шаги перед шагом с номером at (at = steps.length или -1 — в конец; по умолчанию — перед последним)
  EXT.api.addSteps = (lessonId, steps, at) => {
    const l = lessonById(lessonId);
    const pos = at === undefined ? Math.max(0, l.steps.length - 1) : at < 0 ? l.steps.length : at;
    l.steps.splice(pos, 0, ...steps);
  };
  for (const p of EXT.patches) p();

  // 4. модули курса
  // Вставка с учётом зависимостей: модуль можно привязать к другому новому модулю (after: "lx5"), порядок файлов не важен.
  let pending = EXT.modules.slice();
  const ids = new Set();
  for (const { mod } of pending) {
    if (ids.has(mod.id) || za.some((m) => m.id === mod.id)) throw new Error("модуль уже есть: " + mod.id);
    ids.add(mod.id);
  }
  while (pending.length) {
    const rest = [];
    for (const e of pending) {
      const i = e.after === "start" ? -1 : za.findIndex((m) => m.id === e.after);
      if (e.after !== "start" && i < 0) rest.push(e);
      else {
        // после уже вставленных «соседей» с тем же after, чтобы сохранить порядок регистрации
        let pos = i + 1;
        while (pos < za.length && za[pos].__after === e.after) pos++;
        e.mod.__after = e.after;
        za.splice(pos, 0, e.mod);
      }
    }
    if (rest.length === pending.length) {
      // Модуль-опора ещё не подключён (его как раз пишут). Ставим такие блоки перед экзаменом,
      // чтобы тренажёр открывался. Когда опора появится, порядок соберётся сам.
      const examAt = za.findIndex((m) => m.exam);
      let pos = examAt < 0 ? za.length : examAt;
      for (const e of rest) {
        e.mod.__after = e.after;
        za.splice(pos, 0, e.mod);
        pos++;
      }
      pending = [];
    } else pending = rest;
  }
  for (const m of za) delete m.__after;
}
