import {
  createHotspotTreemap,
  createLanguageBar,
  createRadarChart,
  createScoreGauge,
  simulateScore,
} from "./charts.js";
import { clearNode, el } from "./dom.js";
import { icon } from "./icons.js";
import { createBrandWordmark } from "./wordmark.js";

export function renderLaunchpad(container, uiInfo, actions) {
  clearNode(container);

  const pathInput = el("input", {
    type: "text",
    className: "hero-path-input",
    value: uiInfo.currentInput,
    disabled: uiInfo.mode === "demo" || uiInfo.mode === "self",
    placeholder: uiInfo.mode === "github" ? "Cole aqui: https://github.com/usuario/projeto" : "Escolha uma pasta ou digite o caminho...",
  });
  pathInput.addEventListener("input", () => actions.onSyncInput(pathInput.value));
  pathInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      actions.onTriggerScan();
    }
  });

  const tabs = [
    { id: "local", label: "Pasta do PC", ic: "folder" },
    { id: "github", label: "Link do GitHub", ic: "git" },
    { id: "demo", label: "Projeto Demo (Teste Rápido)", ic: "play" },
    { id: "self", label: "Próprio HexWard (100/100)", ic: "shield" },
  ].map((t) =>
    el(
      "button",
      {
        type: "button",
        className: `source-tab-btn${uiInfo.mode === t.id ? " active" : ""}`,
        onClick: () => actions.onSelectMode(t.id),
      },
      icon(t.ic, 14),
      t.label
    )
  );

  const launcherBox = el(
    "div",
    { className: "hero-launcher-box" },
    el("div", { className: "hero-source-tabs" }, ...tabs),
    el(
      "div",
      { className: "hero-input-row" },
      pathInput,
      uiInfo.mode === "local"
        ? el(
            "button",
            { type: "button", className: "btn btn-secondary", onClick: actions.onBrowseFolder },
            icon("folder", 14),
            "Escolher Pasta..."
          )
        : null,
      el(
        "button",
        { type: "button", className: "btn btn-primary btn-hero-scan", onClick: actions.onTriggerScan },
        icon("play", 13),
        "Analisar Agora"
      )
    )
  );

  const ollamaDetected = Boolean(uiInfo.ollamaModels && uiInfo.ollamaModels.length > 0);
  const activeAiText = uiInfo.aiConfig
    ? `IA conectada: ${uiInfo.aiConfig.provider.toUpperCase()}`
    : ollamaDetected
      ? `Ollama detectado (${uiInfo.ollamaModels[0]})`
      : "Pronto para Ollama, OpenAI ou Gemini";

  const aiSpotlight = el(
    "div",
    { className: "ai-spotlight-card" },
    el(
      "div",
      { className: "ai-spotlight-head" },
      el(
        "span",
        { className: "ai-badge-glow" },
        el("span", { className: "ai-status-dot" }),
        icon("spark", 13),
        "IA & AUTO-PATCH"
      ),
      el("span", { className: "mono text-low" }, activeAiText)
    ),
    el("h3", {}, "Gere o código corrigido Lado a Lado em 1 clique"),
    el(
      "p",
      {},
      "Encontrou uma brecha? O HexWard reescreve o trecho vulnerável mostrando o Antes e Depois. Funciona de graça com IA local (Ollama), com sua chave ChatGPT / Gemini ou via motor offline instantâneo."
    ),
    el(
      "div",
      { className: "ai-providers-row" },
      el("span", { className: `ai-provider-chip${ollamaDetected ? " detected" : ""}` }, ollamaDetected ? "Ollama Local (Ativo)" : "Ollama Local"),
      el("span", { className: "ai-provider-chip" }, "OpenAI / ChatGPT"),
      el("span", { className: "ai-provider-chip" }, "Google Gemini"),
      el("span", { className: "ai-provider-chip detected" }, "Patch Offline Incluso")
    ),
    el(
      "div",
      { className: "launchpad-cta-row" },
      el("button", { type: "button", className: "btn btn-ai btn-sm", onClick: actions.onOpenAi }, icon("spark", 13), "Configurar IA"),
      el("button", { type: "button", className: "btn btn-secondary btn-sm", onClick: actions.onPreviewAiPatch }, "Ver Correção na Prática")
    )
  );

  const hero = el(
    "div",
    { className: "launchpad-hero" },
    el(
      "div",
      {},
      el(
        "div",
        { className: "hero-kicker" },
        createBrandWordmark(26),
        el("span", { className: "badge-sev badge-ok" }, "100% PRIVADO NO SEU PC"),
        el("span", { className: "badge-sev badge-low" }, "NOTA DE 0 A 100")
      ),
      el("h1", {}, "Check-up completo de segurança, senhas esquecidas e qualidade de código"),
      el("p", {}, "Escolha uma pasta do seu computador, cole um repositório do GitHub ou teste com o projeto de demonstração abaixo:"),
      launcherBox,
      el(
        "div",
        { className: "launchpad-cta-row" },
        el("button", { type: "button", className: "btn btn-secondary btn-sm", onClick: actions.onStartTour }, icon("play", 12), "Fazer Tour Guiado (5 passos)"),
        el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: actions.onOpenGlossary }, "O que cada métrica significa?")
      )
    ),
    aiSpotlight
  );

  const quickSteps = el(
    "div",
    { className: "quickstart-strip" },
    el(
      "div",
      { className: "step-guide-card" },
      el(
        "div",
        {},
        el("span", { className: "step-num-badge" }, "1 · PRIMEIRA VEZ AQUI?"),
        el("h3", {}, "Teste com o Projeto Vulnerável"),
        el("p", {}, "Não tem um projeto aberto agora? Carregue nosso laboratório com 13 falhas reais para explorar o painel na hora.")
      ),
      el("div", {}, el("button", { type: "button", className: "btn btn-primary btn-sm", onClick: actions.onRunDemo }, "Carregar Projeto Demo"))
    ),
    el(
      "div",
      { className: "step-guide-card ai-card-highlight" },
      el(
        "div",
        {},
        el("span", { className: "step-num-badge" }, "2 · DIFERENCIAL COM IA"),
        el("h3", {}, "Simulador de Nota + Patch Antes/Depois"),
        el("p", {}, "Marque falhas para simular para quanto sua nota vai subir e use IA (Ollama, GPT ou Gemini) para gerar o código corrigido.")
      ),
      el("div", {}, el("button", { type: "button", className: "btn btn-ai btn-sm", onClick: actions.onPreviewAiPatch }, icon("spark", 12), "Testar Patch Antes/Depois"))
    ),
    el(
      "div",
      { className: "step-guide-card" },
      el(
        "div",
        {},
        el("span", { className: "step-num-badge" }, "3 · SEM DIGITAR CAMINHOS"),
        el("h3", {}, "Navegador de Pastas Inteligente"),
        el("p", {}, "Abra suas pastas de Downloads ou Documentos visualmente — o HexWard destaca sozinho onde estão seus projetos.")
      ),
      el("div", {}, el("button", { type: "button", className: "btn btn-secondary btn-sm", onClick: actions.onBrowseFolder }, icon("folder", 12), "Procurar Pasta no PC"))
    )
  );

  container.appendChild(el("div", { className: "launchpad-grid" }, hero, quickSteps));
}

export function renderOverviewDashboard(container, report, simulatedSet, callbacks) {
  clearNode(container);
  const s = report.summary;
  const projected = simulateScore(report.findings, simulatedSet);
  const delta = projected.overall - report.score.overall;

  const postureCard = el(
    "div",
    { className: "panel-card" },
    el(
      "div",
      { className: "panel-title-row" },
      el("h3", { className: "panel-title" }, "Nota Geral do Projeto"),
      el("span", { className: "badge-sev badge-info", title: "Tempo total da análise" }, `${s.durationMs}ms`)
    ),
    el(
      "div",
      { className: "posture-flex" },
      createScoreGauge(projected.overall, projected.grade),
      el(
        "div",
        { className: "posture-details" },
        el("h2", {}, report.targetName),
        el("div", { className: "posture-sub" }, `${s.totalFiles} arquivos · ${s.totalLines} linhas`),
        delta > 0
          ? el("span", { className: "badge-sev badge-ok" }, `Simulação: +${delta} pts (Original: ${report.score.overall})`)
          : el("span", { className: "badge-sev badge-info" }, `Conceito Atual: ${report.score.grade}`)
      )
    )
  );

  const radarCard = el(
    "div",
    { className: "panel-card" },
    el(
      "div",
      { className: "panel-title-row" },
      el("h3", { className: "panel-title" }, "Equilíbrio de Segurança"),
      el("span", { className: "info-hint", title: "Pesos: SAST (38%), Segredos (30%), Arquitetura (18%) e Dependências (14%)" }, "?")
    ),
    createRadarChart(projected)
  );

  const sevBtns = [
    { key: "critical", label: "Crítico", cls: "text-critical", val: s.bySeverity.critical },
    { key: "high", label: "Alto", cls: "text-high", val: s.bySeverity.high },
    { key: "medium", label: "Médio", cls: "text-medium", val: s.bySeverity.medium },
    { key: "low", label: "Baixo", cls: "text-low", val: s.bySeverity.low },
  ].map((item) =>
    el(
      "button",
      {
        type: "button",
        className: "sev-kpi-btn",
        title: `Clique para ver os alertas de nível ${item.label}`,
        onClick: () => callbacks.onJumpSeverity(item.key),
      },
      el("span", { className: `sev-kpi-val ${item.cls}` }, String(item.val)),
      el("span", { className: "sev-kpi-lbl" }, item.label)
    )
  );

  const distCard = el(
    "div",
    { className: "panel-card" },
    el("div", { className: "panel-title-row" }, el("h3", { className: "panel-title" }, "Alertas Encontrados (Clique p/ Filtrar)")),
    el("div", { className: "sev-kpi-grid" }, ...sevBtns),
    createLanguageBar(s.languages)
  );

  const simItems = report.findings.slice(0, 12).map((f) => {
    const checked = simulatedSet.has(f.id);
    const checkbox = el("input", {
      type: "checkbox",
      checked,
      onChange: () => callbacks.onToggleSimulate(f.id),
    });
    return el(
      "label",
      { className: "sim-row" },
      el(
        "span",
        { className: "sim-row-left" },
        checkbox,
        el("span", { className: `badge-sev badge-${f.severity}` }, f.severity),
        el("span", { className: "sim-row-title" }, `${f.ruleId} · ${f.title}`)
      ),
      el("span", { className: "mono" }, `${f.file}:${f.line}`)
    );
  });

  const simulatorCard = el(
    "div",
    { className: "panel-card" },
    el(
      "div",
      { className: "panel-title-row" },
      el("h3", { className: "panel-title" }, "Simulador de Nota (Marque para testar)"),
      el(
        "span",
        { className: `sim-header-delta ${delta > 0 ? "text-ok" : ""}` },
        delta > 0 ? `Nova Nota: ${projected.overall}/100 (${projected.grade})` : "Veja quanto sua nota sobe ao corrigir"
      )
    ),
    report.findings.length
      ? el("div", { className: "sim-list" }, ...simItems)
      : el("div", { className: "empty-placeholder" }, "Zero vulnerabilidades pendentes. Nota máxima 100/100 (A+) atingida!")
  );

  const treemapCard = el(
    "div",
    { className: "panel-card" },
    el(
      "div",
      { className: "panel-title-row" },
      el("h3", { className: "panel-title" }, "Mapa de Calor dos Arquivos (Clique para abrir)"),
      el("span", { className: "code-pill" }, `${report.filesIndex.length} arquivos`)
    ),
    createHotspotTreemap(report.filesIndex, callbacks.onOpenFile)
  );

  container.appendChild(
    el(
      "div",
      { className: "overview-grid" },
      el("div", { className: "overview-top" }, postureCard, radarCard, distCard),
      el("div", { className: "overview-bottom" }, simulatorCard, treemapCard)
    )
  );
}
