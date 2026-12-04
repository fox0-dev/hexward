import { clearNode, el } from "./dom.js";

const VIEW_GUIDES = {
  overview: {
    tag: "Como ler este painel",
    text: "Clique nos contadores de severidade para filtrar vulnerabilidades, marque itens no Simulador What-If para recalcular a nota na hora ou clique no Mapa de Calor para abrir o codigo.",
  },
  findings: {
    tag: "Inspetor & Patches",
    text: "Selecione um achado a esquerda para ver a linha exata, a classificacao CWE/OWASP e comparar o codigo vulneravel com a correcao lado a lado (offline ou via IA).",
  },
  explorer: {
    tag: "Arvore de Codigo",
    text: "Navegue pelos arquivos auditados. Linhas destacadas possuem apontamentos ativos — clique no marcador da linha para abrir o diagnostico completo.",
  },
  architecture: {
    tag: "Qualidade Estrutural",
    text: "Avalia funcoes com alta Complexidade Ciclomatica (muitos desvios if/loop), modulos monoliticos acima de 450 linhas e blocos duplicados entre arquivos.",
  },
  dependencies: {
    tag: "Supply-Chain & CVEs",
    text: "Lista pacotes de package.json e requirements.txt, destaca versoes soltas (* / latest), scripts postinstall suspeitos e falhas publicadas no OSV.dev.",
  },
};

const GLOSSARY_ENTRIES = [
  {
    term: "SAST via AST (Arvore Sintatica Abstrata)",
    badge: "Seguranca",
    desc: "Em vez de depender apenas de expressoes regulares frageis, o Hexward converte JavaScript/TypeScript em nos sintaticos reais para identificar SQL Injection, Command Injection, eval(), XSS e comparacoes inseguras de tokens.",
  },
  {
    term: "Entropia de Shannon (Caca a Segredos)",
    badge: "H >= 3.75",
    desc: "Mede o grau de aleatoriedade matematica (em bits por caractere) de strings atribuidas a variaveis de senha, chave ou token, capturando credenciais reais mesmo quando nao seguem prefixos conhecidos.",
  },
  {
    term: "Simulador de Impacto (What-If)",
    badge: "Interativo",
    desc: "Permite marcar apontamentos na Visao Executiva ou alterar o status de triagem para 'Mitigado' e descobrir instantaneamente para qual nota e conceito (F ate A+) o projeto subira.",
  },
  {
    term: "Complexidade Ciclomatica & Clones",
    badge: "Arquitetura",
    desc: "Conta quantos caminhos independentes existem dentro de cada funcao (limite saudavel <= 20) e localiza trechos identicos copiados entre arquivos via janela deslizante de hashes.",
  },
  {
    term: "Auditoria OSV.dev & Supply-Chain",
    badge: "Pacotes",
    desc: "Consulta em lote a base aberta OSV.dev para apontar CVEs conhecidas nas versoes instaladas e inspeciona scripts automaticos preinstall/postinstall que executam comandos de rede.",
  },
  {
    term: "Exportacao SARIF 2.1.0",
    badge: "CI / GitHub",
    desc: "Padrao oficial aceito pela aba Security (Code Scanning) do GitHub e IDEs modernas para exibir alertas diretamente nas linhas dos Pull Requests.",
  },
];

const TOUR_STEPS = [
  {
    nav: "overview",
    title: "Visao Executiva, Radar e Simulador What-If",
    body: "Aqui voce enxerga a nota geral (0 a 100, conceito F ate A+) e o equilibrio nos 5 eixos. Experimente marcar caixas no 'Simulador de Impacto' abaixo para ver a nota subir ao vivo.",
  },
  {
    nav: "findings",
    title: "Inspetor de Vulnerabilidades com Diff Lado a Lado",
    body: "Cada falha exibe explicacao direta, referencia CWE/OWASP, trecho exato do codigo e proposta de correcao em modo Lado a Lado ou Unified (offline imediato ou via Ollama/OpenAI/Gemini).",
  },
  {
    nav: "explorer",
    title: "Explorador de Codigo-Fonte Integrado",
    body: "Inspecione qualquer arquivo do projeto local ou clonado do GitHub sem sair do navegador, com marcadores diretos nas linhas onde os riscos foram detectados.",
  },
  {
    nav: "architecture",
    title: "Saude Arquitetural e Detector de Codigo Duplicado",
    body: "Alem de seguranca, o Hexward mede a complexidade ciclomatica de cada funcao, aponta arquivos monoliticos e mostra lado a lado blocos de codigo repetidos.",
  },
  {
    nav: "dependencies",
    title: "Inventario de Dependencias, OSV.dev e Exportacao SARIF",
    body: "Confira todos os pacotes auditados e use os botoes SARIF, Markdown ou JSON no topo direito para integrar com pipelines CI/CD e GitHub Code Scanning.",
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
      el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: callbacks.onOpenGlossary }, "Glossario"),
      el(
        "button",
        {
          type: "button",
          className: "btn btn-ghost btn-sm",
          title: "Ocultar dica desta aba",
          onClick: () => callbacks.onDismiss(viewId),
        },
        "Entendi"
      )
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
        el(
          "div",
          { className: "glossary-item-head" },
          el("strong", {}, item.term),
          el("span", { className: "badge-sev badge-low" }, item.badge)
        ),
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
      el("span", { className: "tour-step-pill" }, `TOUR INTERATIVO · PASSO ${stepIndex + 1} DE ${TOUR_STEPS.length}`),
      el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: handlers.onClose }, "Encerrar")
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
            "Proximo espaco"
          )
        : el(
            "button",
            { type: "button", className: "btn btn-primary btn-sm", onClick: handlers.onClose },
            "Concluir Tour"
          )
    )
  );
}

export function getTourStepNav(stepIndex) {
  return TOUR_STEPS[stepIndex]?.nav || "overview";
}

export function startScanTelemetry(barEl) {
  if (!barEl) return () => {};
  const stages = [
    "1. Arvore AST & Poliglota",
    "2. Entropia de Shannon",
    "3. Complexidade & Clones",
    "4. Supply-Chain OSV.dev",
    "5. Calculo de Score",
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
    barEl.appendChild(el("span", { className: "text-low" }, "Inspecionando em memoria..."));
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
