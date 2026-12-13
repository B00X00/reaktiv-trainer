// Карточки учебника: bash и sh — одна мини-оболочка тренажёра.
EXT.docTitles.sh = "Bash-скрипты";

EXT.docs.push({
  c: "bash",
  m: "sh",
  s: "читает файл и выполняет его мини-оболочкой тренажёра",
  syn: "bash файл.sh",
  fl: [
    ["-c", "не принимается: команды клади в файл, а не в строку -c"],
    ["-x", "пошаговый след строк не печатается"],
  ],
  ex: ["echo 'echo portal-up' > /home/sasha/doc-bash.sh", "bash /home/sasha/doc-bash.sh"],
  look: "Вторая команда печатает portal-up: bash прочитал файл и выполнил echo. Shebang для этого запуска не обязателен.",
});

EXT.docs.push({
  c: "sh",
  m: "sh",
  s: "в тренажёре то же, что bash: мини-оболочка, не dash",
  syn: "sh файл.sh",
  fl: [
    ["-c", "не принимается: команды клади в файл, а не в строку -c"],
    ["-x", "пошаговый след строк не печатается"],
  ],
  ex: ["echo 'echo portal-up' > /home/sasha/doc-sh.sh", "sh /home/sasha/doc-sh.sh"],
  look: "sh печатает portal-up тем же интерпретатором, что и bash. На живой Ubuntu sh часто указывает на dash, здесь так не сделано.",
});
