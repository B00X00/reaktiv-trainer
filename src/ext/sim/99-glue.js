// Регистрация расширений симулятора: команды, переопределения, проверки.
{
  for (const [name, fn] of Object.entries(EXT.cmds)) {
    if (tn[name]) throw new Error("команда " + name + " уже есть в симуляторе — расширяй её через EXT.overrides");
    tn[name] = fn;
    if (!ao.includes(name)) ao.push(name);
  }
  for (const [name, wrap] of Object.entries(EXT.overrides)) {
    if (!tn[name]) throw new Error("override: нет команды " + name);
    tn[name] = wrap(tn[name]);
  }
  Object.assign(z, EXT.checks);
}
