EXT.docTitles.osh = "По резюме: OpenShift";
EXT.docs.push({
  c: "oc",
  m: "osh",
  s: "консольный клиент OpenShift: проекты, приложения, поды, маршруты",
  syn: "oc КОМАНДА [аргументы]",
  fl: [
    ["whoami", "под кем ты вошёл"],
    ["projects / project ИМЯ / new-project ИМЯ", "список, переключение, создание проекта"],
    ["new-app --name=N --image=ОБРАЗ", "развернуть приложение: Deployment и Service"],
    ["get pods|svc|route|deployment", "посмотреть объекты проекта"],
    ["logs deployment/ИМЯ", "лог приложения"],
    ["set image deployment/ИМЯ контейнер=ОБРАЗ", "сменить образ"],
    ["expose service/ИМЯ [--hostname=H]", "открыть сервис наружу через Route"],
  ],
  ex: ["oc whoami"],
  look: "oc понимает почти все команды kubectl и добавляет свои: project, new-app, expose.",
});
