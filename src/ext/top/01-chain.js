// Цепочка перехватчиков: новый файл может дополнить уже зарегистрированный EXT.overrides[name],
// не трогая старый файл. Файл с chain должен грузиться после файла, где перехватчик объявлен впервые.
EXT.chainOverride = (name, wrap) => {
  const prev = EXT.overrides[name];
  Object.defineProperty(EXT.overrides, name, {
    value: (orig) => wrap(prev ? prev(orig) : orig),
    enumerable: true,
    configurable: true,
    writable: true,
  });
};
