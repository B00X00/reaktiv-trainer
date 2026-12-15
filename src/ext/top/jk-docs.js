EXT.docTitles.jk = "По резюме: Jenkins";
EXT.docs.push({
  c: "java",
  m: "jk",
  s: "запускает jenkins-cli.jar: сборки, лог и проверку Jenkinsfile из консоли",
  syn: "java -jar jenkins-cli.jar [-s URL] команда [аргументы]",
  fl: [
    ["build задание -s -v", "запустить сборку, дождаться конца (-s) и показать лог (-v)"],
    ["console задание", "лог последней сборки"],
    ["declarative-linter", "проверить синтаксис Jenkinsfile, файл подают на вход через |"],
    ["list-jobs", "список заданий"],
    ["-s URL", "адрес сервера Jenkins (на web01 уже задан в JENKINS_URL)"],
  ],
  ex: ["java -jar jenkins-cli.jar who-am-i", "java -jar jenkins-cli.jar list-jobs"],
  look: "who-am-i показывает, под кем ты вошёл по токену; list-jobs — задания на сервере. Сборку смотри по строке Finished в конце лога.",
});
