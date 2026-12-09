import { clearNode, copyToClipboard, el, showToast } from "./dom.js";
import { icon } from "./icons.js";

const PILLARS = [
  {
    titleSimple: "1. Monitora enquanto você salva",
    titleEng: "1. Sentinela SSE + AST Taint",
    descSimple:
      "Salvou qualquer arquivo no seu editor (Ctrl+S), o HexWard revisa tudo sozinho em milissegundos sem você precisar recarregar a tela.",
    descEng:
      "fs.watch + Server-Sent Events (<25ms) combinado ao rastreador inter-variáveis AST Taint (Source -> Hop -> Sink) com reconhecimento de sanitizadores.",
    tagSimple: "Automático em Tempo Real",
    tagEng: "Zero Falsos Positivos",
  },
  {
    titleSimple: "2. Cortina Visual + Cura com IA",
    titleEng: "2. Split-Lens + Validador Compilador TS",
    descSimple:
      "Arraste a cortina para comparar o código antigo e o novo, aplique a correção da IA em 1 clique e desfaça (Rollback) quando quiser.",
    descEng:
      "Valida o patch gerado via ts.transpileModule na memória antes de tocar no disco, gravando snapshot atômico no Rollback Journal.",
    tagSimple: "Com Botão Desfazer",
    tagEng: "0 Erros Sintáticos",
  },
  {
    titleSimple: "3. Máquina do Tempo & Proteção",
    titleEng: "3. Git Scrubber + CycloneDX & MCP",
    descSimple:
      "Arraste a linha do tempo para descobrir quando um erro surgiu, gere um certificado em HTML e proteja seu Git em 1 clique.",
    descEng:
      "Linha do tempo de commits, Raio de Explosão (Blast Radius), SBOM CycloneDX 1.5, Pre-Commit Guard e Servidor MCP stdio integrado.",
    tagSimple: "Laudo Pronto em 1 Clique",
    tagEng: "npx hexward mcp",
  },
];

export function renderWelcomePresentation(container, uiInfo, actions) {
  clearNode(container);
  const isSimple = uiInfo.langMode === "simple";
  let activePillar = uiInfo.introPillar || 0;
  let showGithubRow = uiInfo.mode === "github";

  const ollamaOk = Boolean(uiInfo.ollamaModels && uiInfo.ollamaModels.length > 0);
  const aiBanner = uiInfo.aiConfig
    ? `Motor IA conectado: ${uiInfo.aiConfig.provider.toUpperCase()}`
    : ollamaOk
      ? `Ollama Local detectado (${uiInfo.ollamaModels[0]}) · Pronto para Auto-Cura`
      : isSimple
        ? "100% Privado no seu computador · Suporte a Ollama, ChatGPT, Groq e Gemini"
        : "Loopback 127.0.0.1 · 1 Dependência (typescript) · AST Taint + Servidor MCP";

  const hero = el(
    "header",
    { className: "welcome-hero" },
    el("div", { className: "welcome-kicker" }, el("span", { className: "ai-status-dot" }), aiBanner),
    el(
      "h1",
      { className: "welcome-title" },
      isSimple
        ? "Encontre falhas, entenda sem complicação e "
        : "Rastreamento AST Taint, Sentinela ao vivo e ",
      el(
        "span",
        { className: "spotlight-headline-accent" },
        isSimple ? "corrija com IA em 1 clique" : "Auto-Cura validada no compilador"
      )
    ),
    el(
      "p",
      { className: "welcome-sub" },
      isSimple
        ? "Antes de iniciar, escolha abaixo como prefere ler os diagnósticos. Você pode alternar entre os dois modos a qualquer momento no topo da tela."
        : "Selecione o nível de profundidade da interface e inicie a varredura local, via repositório GitHub ou pelo laboratório interativo v2.0."
    )
  );

  const personaSection = el(
    "section",
    {},
    el("div", { className: "welcome-step-label" }, "Passo 1 · Como você prefere visualizar as explicações?"),
    el(
      "div",
      { className: "persona-grid" },
      el(
        "button",
        {
          type: "button",
          className: `persona-card${isSimple ? " selected" : ""}`,
          onClick: () => actions.onSetLangMode("simple"),
        },
        el(
          "div",
          { className: "persona-card-head" },
          el("span", { className: "persona-card-title" }, "Linguagem Simples (Fácil)"),
          el("span", { className: `badge-sev ${isSimple ? "badge-ok" : "badge-info"}` }, isSimple ? "ATIVO" : "ESCOLHER")
        ),
        el(
          "p",
          {},
          "Traduz todos os alertas para português direto, sem siglas técnicas assustadoras. Mostra exatamente o risco real e o botão de consertar."
        )
      ),
      el(
        "button",
        {
          type: "button",
          className: `persona-card${!isSimple ? " selected" : ""}`,
          onClick: () => actions.onSetLangMode("engineer"),
        },
        el(
          "div",
          { className: "persona-card-head" },
          el("span", { className: "persona-card-title" }, "Modo Engenheiro (Completo)"),
          el("span", { className: `badge-sev ${!isSimple ? "badge-ok" : "badge-info"}` }, !isSimple ? "ATIVO" : "ESCOLHER")
        ),
        el(
          "p",
          {},
          "Exibe trilha completa AST Taint (Source -> Hop -> Sink), códigos CWE/OWASP, Raio de Explosão de rotas, SBOM CycloneDX 1.5 e MCP."
        )
      )
    )
  );

  const detailSlot = el("div", { className: "pillar-detail-bar" });
  const tabsSlot = el("div", { className: "pillar-tabs-grid" });

  function paintPillarShowcase() {
    clearNode(tabsSlot);
    clearNode(detailSlot);
    PILLARS.forEach((p, idx) => {
      const btn = el(
        "button",
        {
          type: "button",
          className: `pillar-tab-btn${activePillar === idx ? " active" : ""}`,
          onClick: () => {
            activePillar = idx;
            actions.onRememberPillar(idx);
            paintPillarShowcase();
          },
        },
        isSimple ? p.titleSimple : p.titleEng
      );
      btn.addEventListener("mouseenter", () => {
        if (activePillar !== idx) {
          activePillar = idx;
          actions.onRememberPillar(idx);
          paintPillarShowcase();
        }
      });
      tabsSlot.appendChild(btn);
    });

    const cur = PILLARS[activePillar];
    detailSlot.appendChild(el("span", {}, isSimple ? cur.descSimple : cur.descEng));
    detailSlot.appendChild(el("span", { className: "code-pill" }, isSimple ? cur.tagSimple : cur.tagEng));
  }
  paintPillarShowcase();

  const showcaseSection = el(
    "section",
    {},
    el("div", { className: "welcome-step-label" }, "Passo 2 · O que você vai encontrar no Painel 4-em-1"),
    el("div", { className: "pillar-showcase" }, tabsSlot, detailSlot)
  );

  const launchBox = el("div", { className: "welcome-launch-box" });

  function paintLaunchControls() {
    clearNode(launchBox);
    if (showGithubRow) {
      const ghInput = el("input", {
        type: "text",
        className: "spotlight-input",
        value: uiInfo.currentInput.startsWith("https://") ? uiInfo.currentInput : "",
        placeholder: "Cole a URL pública: https://github.com/usuario/repositorio",
        autocomplete: "off",
      });
      ghInput.addEventListener("input", () => actions.onSyncInput(ghInput.value));
      ghInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          actions.onRunGithub(ghInput.value);
        }
      });

      launchBox.appendChild(
        el(
          "div",
          { className: "spotlight-input-row" },
          ghInput,
          el(
            "button",
            { type: "button", className: "btn btn-primary spotlight-scan-btn", onClick: () => actions.onRunGithub(ghInput.value) },
            icon("play", 13),
            "Iniciar Análise GitHub"
          ),
          el(
            "button",
            {
              type: "button",
              className: "btn btn-ghost",
              onClick: () => {
                showGithubRow = false;
                paintLaunchControls();
              },
            },
            "Voltar"
          )
        )
      );
      return;
    }

    launchBox.appendChild(
      el(
        "div",
        { className: "welcome-launch-grid" },
        el(
          "button",
          { type: "button", className: "btn btn-primary launch-cta-btn", onClick: actions.onBrowseFolder },
          icon("folder", 16),
          isSimple ? "Escolher Pasta no PC..." : "Abrir Diretório Local..."
        ),
        el(
          "button",
          { type: "button", className: "launch-demo-btn", onClick: actions.onRunDemo },
          icon("play", 13),
          isSimple ? "Testar Demo Ao Vivo ->" : "Laboratório Demo v2.0 ->"
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn btn-secondary launch-cta-btn",
            onClick: () => {
              showGithubRow = true;
              paintLaunchControls();
            },
          },
          icon("git", 15),
          "Link GitHub"
        ),
        el(
          "button",
          { type: "button", className: "btn btn-secondary launch-cta-btn", onClick: actions.onRunSelf },
          icon("shield", 15),
          "Auto-Teste A+"
        )
      )
    );

    const footerPills = [
      el(
        "button",
        { type: "button", className: "quick-pill ai-pill", onClick: actions.onOpenAi },
        icon("spark", 12),
        isSimple ? "Configurar / Testar IA (Ollama, GPT, Gemini)" : "Central LLM & Ping Ao Vivo"
      ),
      el(
        "button",
        {
          type: "button",
          className: "quick-pill",
          onClick: async () => {
            await copyToClipboard("npx hexward mcp");
            showToast("Comando 'npx hexward mcp' copiado para usar no Cursor / VS Code / Claude!");
          },
        },
        icon("cpu", 12),
        "Servidor MCP: npx hexward mcp"
      ),
      ...(uiInfo.history || []).slice(0, 2).map((h) =>
        el(
          "button",
          { type: "button", className: "quick-pill", onClick: () => actions.onLoadHistory(h.scanId) },
          `Recente: ${h.targetName} (${h.score} ${h.grade})`
        )
      ),
    ];

    launchBox.appendChild(el("div", { className: "spotlight-quick-row" }, ...footerPills));
  }
  paintLaunchControls();

  const launchSection = el(
    "section",
    {},
    el("div", { className: "welcome-step-label" }, "Passo 3 · Escolha por onde começar agora"),
    launchBox
  );

  container.appendChild(el("div", { className: "welcome-shell" }, hero, personaSection, showcaseSection, launchSection));
}
