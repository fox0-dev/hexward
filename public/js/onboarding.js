import { clearNode, el } from "./dom.js";

const VIEW_GUIDES = {
  overview: {
    tag: "Dica Rápida",
    text: "Clique nos números de alertas para filtrar, marque caixas no Simulador de Nota para ver sua pontuação subir na hora ou clique em um bloco do Mapa de Calor.",
  },
  findings: {
    tag: "IA & Auto-Patch",
    text: "Clique em uma falha à esquerda para ver o código Antes e Depois. Use o botão roxo 'Corrigir com IA' para gerar correções via Ollama local, ChatGPT, Gemini ou offline.",
  },
  explorer: {
    tag: "Leitor de Código",
    text: "Clique em qualquer arquivo na árvore à esquerda. As linhas vermelhas mostram exatamente onde há risco — clique em 'Ver Patch' para corrigir.",
  },
  architecture: {
    tag: "Organização",
    text: "Mostra arquivos grandes demais (> 450 linhas), funções difíceis de manter e trechos de código copiados e colados entre arquivos.",
  },
  dependencies: {
    tag: "Bibliotecas",
    text: "Lista todos os pacotes instalados no projeto e avisa se algum possui brechas conhecidas na base mundial OSV.dev.",
  },
};

const GLOSSARY_ENTRIES = [
  {
    term: "Correção com IA (Ollama, OpenAI e Gemini)",
    badge: "IA Integrada",
    desc: "Você pode conectar grátis o Ollama rodando no seu próprio PC (sem enviar código para a nuvem), usar uma chave da OpenAI/Gemini ou usar os patches instantâneos offline já inclusos.",
  },
  {
    term: "SAST via Árvore Sintática (AST)",
    badge: "Segurança",
    desc: "O HexWard lê a estrutura real do código para achar brechas graves como SQL Injection (invasão de banco de dados), execução de comandos no servidor e XSS.",
  },
  {
    term: "Caça a Senhas por Entropia de Shannon",
    badge: "Segredos",
    desc: "Calcula matematicamente a aleatoriedade das palavras no código para encontrar senhas, chaves de API e tokens esquecidos dentro dos arquivos.",
  },
  {
    term: "Simulador de Nota ao Vivo (0 a 100)",
    badge: "Interativo",
    desc: "Na Visão Executiva, você pode marcar quais falhas pretende consertar e descobrir na hora para qual nota e conceito (de F até A+) seu projeto vai subir.",
  },
  {
    term: "Complexidade & Código Duplicado",
    badge: "Organização",
    desc: "Mede se alguma função tem desvios demais (difícil de dar manutenção) e encontra blocos de código repetidos em arquivos diferentes.",
  },
  {
    term: "Dependências OSV.dev & SARIF",
    badge: "Pacotes & GitHub",
    desc: "Verifica se bibliotecas de terceiros têm falhas públicas conhecidas e exporta no formato SARIF 2.1.0 aceito pela aba Security do GitHub.",
  },
];

const TOUR_STEPS = [
  {
    nav: "overview",
    title: "Visão Executiva e Simulador de Nota ao Vivo",
    body: "Veja a nota de 0 a 100 (conceito F até A+) e o Radar de segurança. Experimente marcar caixas no 'Simulador de Nota' abaixo para ver a pontuação subir na hora!",
  },
  {
    nav: "findings",
    title: "Correção Assistida por IA e Comparação Lado a Lado",
    body: "Aqui está cada problema explicado em português claro, com o código Antes e Depois lado a lado. Use o botão roxo 'Corrigir com IA' para usar Ollama local, ChatGPT ou Gemini.",
  },
  {
    nav: "explorer",
    title: "Explorador de Código Integrado",
    body: "Leia qualquer arquivo do projeto (local ou do GitHub) direto aqui, com destaque automático nas linhas onde foram encontrados problemas.",
  },
  {
    nav: "architecture",
    title: "Organização do Projeto e Código Repetido",
    body: "Descubra rapidamente quais arquivos estão inchados ou complexos demais e veja lado a lado trechos duplicados.",
  },
  {
    nav: "dependencies",
    title: "Bibliotecas Externas e Exportação para o GitHub",
    body: "Confira se algum pacote instalado tem falhas conhecidas e use os botões SARIF, Markdown ou JSON no topo direito para salvar seu relatório.",
  },
];

export function createContextGuideBar(viewId, hiddenGuides, callbacks) {
  if (hiddenGuides.has(viewId)) return null;
  const info = VIEW_GUIDES[viewId];
  if (!info) return null;

  return el(
    "div",
    { className: "context-guide-bar" },
    el(
      "div",
      { className: "context-guide-left" },
      el("span", { className: "context-guide-tag" }, info.tag),
      el("span", {}, info.text)
    ),
    el(
      "div",
      { className: "context-guide-actions" },
      el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: callbacks.onStartTour }, "Tour Guiado"),
      el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: callbacks.onOpenGlossary }, "Glossário"),
      el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: () => callbacks.onDismiss(viewId) }, "Ocultar")
    )
  );
}

export function populateGlossaryModal(listContainer) {
  clearNode(listContainer);
  for (const item of GLOSSARY_ENTRIES) {
    listContainer.appendChild(
      el(
        "div",
        { className: "glossary-item" },
        el("div", { className: "glossary-item-head" }, el("strong", {}, item.term), el("span", { className: "badge-sev badge-low" }, item.badge)),
        el("p", {}, item.desc)
      )
    );
  }
}

export function renderTourDock(dockEl, stepIndex, handlers) {
  clearNode(dockEl);
  if (stepIndex < 0 || stepIndex >= TOUR_STEPS.length) {
    dockEl.classList.add("hidden");
    return;
  }

  const step = TOUR_STEPS[stepIndex];
  dockEl.classList.remove("hidden");

  dockEl.appendChild(
    el(
      "div",
      { className: "tour-dock-top" },
      el("span", { className: "tour-step-pill" }, `TOUR GUIADO · PASSO ${stepIndex + 1} DE ${TOUR_STEPS.length}`),
      el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: handlers.onClose }, "Fechar Tour")
    )
  );
  dockEl.appendChild(el("h4", {}, step.title));
  dockEl.appendChild(el("p", {}, step.body));
  dockEl.appendChild(
    el(
      "div",
      { className: "tour-dock-nav" },
      el(
        "button",
        {
          type: "button",
          className: "btn btn-ghost btn-sm",
          disabled: stepIndex === 0,
          onClick: () => handlers.onStep(stepIndex - 1, TOUR_STEPS[stepIndex - 1].nav),
        },
        "Anterior"
      ),
      stepIndex < TOUR_STEPS.length - 1
        ? el(
            "button",
            {
              type: "button",
              className: "btn btn-primary btn-sm",
              onClick: () => handlers.onStep(stepIndex + 1, TOUR_STEPS[stepIndex + 1].nav),
            },
            "Próximo passo"
          )
        : el("button", { type: "button", className: "btn btn-primary btn-sm", onClick: handlers.onClose }, "Concluir")
    )
  );
}

export function getTourStepNav(stepIndex) {
  return TOUR_STEPS[stepIndex]?.nav || "overview";
}

export function startScanTelemetry(barEl) {
  if (!barEl) return () => {};
  const stages = [
    "1. Lendo estrutura do código",
    "2. Caçando senhas expostas",
    "3. Avaliando organização",
    "4. Checando bibliotecas",
    "5. Calculando nota final",
  ];
  let idx = 0;
  barEl.classList.remove("hidden");

  const paint = () => {
    clearNode(barEl);
    const row = el("div", { className: "telemetry-stages" });
    stages.forEach((label, i) => {
      const cls = i < idx ? "telemetry-step done" : i === idx ? "telemetry-step active" : "telemetry-step";
      row.appendChild(el("span", { className: cls }, i < idx ? `[OK] ${label}` : label));
    });
    barEl.appendChild(row);
    barEl.appendChild(el("span", { className: "text-low" }, "Analisando localmente..."));
  };

  paint();
  const timer = setInterval(() => {
    if (idx < stages.length - 1) {
      idx++;
      paint();
    }
  }, 160);

  return () => {
    clearInterval(timer);
    barEl.classList.add("hidden");
  };
}
