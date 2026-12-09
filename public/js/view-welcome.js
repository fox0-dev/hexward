import { clearNode, copyToClipboard, el, showToast } from "./dom.js";
import { THEMES_CATALOG } from "./folder-modal.js";
import { icon } from "./icons.js";

export function renderWelcomePresentation(container, uiInfo, actions) {
  clearNode(container);
  const isSimple = uiInfo.langMode === "simple";
  let showGithubRow = uiInfo.mode === "github";

  const ollamaOk = Boolean(uiInfo.ollamaModels && uiInfo.ollamaModels.length > 0);
  const hasCfg = Boolean(uiInfo.aiConfig);
  const dotCls = hasCfg ? "ai-status-dot" : "ai-status-dot unconfigured";
  const whisperLabel = hasCfg
    ? `Local 127.0.0.1 · IA ${uiInfo.aiConfig.provider.toUpperCase()} configurada`
    : ollamaOk
      ? `Local 127.0.0.1 · IA ainda não ativada (Ollama disponível)`
      : "Local 127.0.0.1 · IA não adicionada (modo estático offline)";

  const head = el(
    "header",
    { className: "welcome-quiet-head" },
    el("div", { className: "welcome-whisper-pill" }, el("span", { className: dotCls }), whisperLabel),
    el(
      "h1",
      { className: "welcome-clean-title" },
      isSimple
        ? "Revisão inteligente de segurança e estrutura do seu código."
        : "Auditoria estática AST Taint, superfície e auto-cura local."
    ),
    el(
      "p",
      { className: "welcome-clean-sub" },
      isSimple
        ? "Selecione um projeto abaixo para inspecionar riscos, comparar correções e atualizar em tempo real."
        : "Análise inter-variáveis, validação sintática TypeScript com Rollback e exportação SARIF / CycloneDX 1.5."
    )
  );

  const modeRow = el(
    "div",
    { className: "welcome-mode-row" },
    el(
      "div",
      { className: "welcome-mode-meta" },
      el("span", { className: "welcome-mode-title" }, "Modo de leitura"),
      el(
        "span",
        { className: "welcome-mode-hint" },
        isSimple ? "Português direto, sem siglas técnicas." : "Exibe trilha AST Taint, CWE, rotas e SBOM."
      )
    ),
    el(
      "div",
      { className: "lang-segmented" },
      el(
        "button",
        {
          type: "button",
          className: `lang-seg-btn${isSimple ? " active" : ""}`,
          onClick: () => actions.onSetLangMode("simple"),
        },
        "Simples"
      ),
      el(
        "button",
        {
          type: "button",
          className: `lang-seg-btn${!isSimple ? " active" : ""}`,
          onClick: () => actions.onSetLangMode("engineer"),
        },
        "Engenheiro"
      )
    )
  );

  const actionSlot = el("div", {});

  function paintActions() {
    clearNode(actionSlot);

    if (showGithubRow) {
      const ghInput = el("input", {
        type: "text",
        className: "welcome-gh-input",
        value: uiInfo.currentInput.startsWith("https://") ? uiInfo.currentInput : "",
        placeholder: "https://github.com/usuario/repositorio",
        autocomplete: "off",
      });
      ghInput.addEventListener("input", () => actions.onSyncInput(ghInput.value));
      ghInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          actions.onRunGithub(ghInput.value);
        }
      });

      actionSlot.appendChild(
        el(
          "div",
          { className: "welcome-gh-row" },
          ghInput,
          el(
            "button",
            { type: "button", className: "btn btn-primary", onClick: () => actions.onRunGithub(ghInput.value) },
            "Analisar"
          ),
          el(
            "button",
            {
              type: "button",
              className: "btn btn-ghost",
              onClick: () => {
                showGithubRow = false;
                paintActions();
              },
            },
            "Voltar"
          )
        )
      );
      return;
    }

    actionSlot.appendChild(
      el(
        "div",
        { className: "welcome-actions-row" },
        el(
          "button",
          { type: "button", className: "btn btn-primary welcome-primary-pill", onClick: actions.onBrowseFolder },
          icon("folder", 15),
          "Selecionar Pasta"
        ),
        el(
          "button",
          { type: "button", className: "btn btn-secondary welcome-sec-pill", onClick: actions.onRunDemo },
          icon("play", 12),
          "Projeto Demo"
        ),
        el(
          "button",
          {
            type: "button",
            className: "btn btn-secondary welcome-sec-pill",
            onClick: () => {
              showGithubRow = true;
              paintActions();
            },
          },
          icon("git", 14),
          "GitHub"
        ),
        el(
          "button",
          { type: "button", className: "btn btn-ghost welcome-sec-pill", onClick: actions.onRunSelf },
          icon("shield", 14),
          "Auto-Teste"
        )
      )
    );
  }
  paintActions();

  const studioCard = el("section", { className: "welcome-studio-card" }, modeRow, actionSlot);

  const footerItems = [
    el(
      "button",
      { type: "button", className: "quiet-link-pill", onClick: actions.onOpenAi },
      icon("spark", 12),
      "Motor IA (Ollama · GPT · Gemini)"
    ),
    el(
      "button",
      {
        type: "button",
        className: "quiet-link-pill",
        onClick: async () => {
          await copyToClipboard("npx hexward mcp");
          showToast("Comando 'npx hexward mcp' copiado!");
        },
      },
      icon("cpu", 12),
      "MCP Server"
    ),
    ...(uiInfo.history || []).slice(0, 2).map((h) =>
      el(
        "button",
        { type: "button", className: "quiet-link-pill", onClick: () => actions.onLoadHistory(h.scanId) },
        `${h.targetName} (${h.score} ${h.grade})`
      )
    ),
  ];

  const themeQuickPills = el(
    "div",
    { className: "welcome-quiet-footer" },
    ...THEMES_CATALOG.map((t) =>
      el(
        "button",
        {
          type: "button",
          className: `quiet-link-pill${uiInfo.theme === t.id ? " active" : ""}`,
          onClick: () => actions.onSelectTheme(t.id),
          title: `${t.name} — ${t.sub}`,
        },
        el("span", { className: `theme-dot-mini theme-orb t-${t.id}` }),
        t.short
      )
    )
  );

  const footer = el("footer", { className: "welcome-quiet-footer" }, ...footerItems);

  container.appendChild(el("div", { className: "welcome-minimal-wrap" }, head, studioCard, themeQuickPills, footer));
}
