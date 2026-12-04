import {
  createHotspotTreemap,
  createLanguageBar,
  createRadarChart,
  createScoreGauge,
  simulateScore,
} from "./charts.js";
import { clearNode, el } from "./dom.js";
import { icon } from "./icons.js";

export function renderLaunchpad(container, uiInfo, actions) {
  clearNode(container);

  const tabs = [
    { id: "local", label: "Pasta do PC", ic: "folder" },
    { id: "github", label: "Link do GitHub", ic: "git" },
    { id: "demo", label: "Projeto Demo", ic: "play" },
    { id: "self", label: "Auto-Teste A+", ic: "shield" },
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

  const pathInput = el("input", {
    type: "text",
    className: "spotlight-input",
    value: uiInfo.currentInput,
    disabled: uiInfo.mode === "demo" || uiInfo.mode === "self",
    placeholder:
      uiInfo.mode === "github"
        ? "Cole aqui: https://github.com/usuario/repositorio"
        : "Escolha uma pasta ao lado ou digite o caminho...",
    spellcheck: "false",
    autocomplete: "off",
  });
  pathInput.addEventListener("input", () => actions.onSyncInput(pathInput.value));
  pathInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      actions.onTriggerScan();
    }
  });

  const offlineToggle = el(
    "label",
    { className: "spotlight-offline-pill", title: "Executa 100% sem internet ignorando consulta OSV.dev" },
    el("input", {
      type: "checkbox",
      checked: uiInfo.offline,
      onChange: (e) => actions.onToggleOffline(e.target.checked),
    }),
    "Offline"
  );

  const spotlightBar = el(
    "div",
    { className: "spotlight-command-bar" },
    el("div", { className: "spotlight-tabs" }, ...tabs),
    el(
      "div",
      { className: "spotlight-input-row" },
      uiInfo.mode === "local"
        ? el(
            "button",
            { type: "button", className: "btn btn-secondary spotlight-folder-btn", onClick: actions.onBrowseFolder },
            icon("folder", 15),
            "Escolher Pasta..."
          )
        : null,
      pathInput,
      offlineToggle,
      el(
        "button",
        { type: "button", className: "btn btn-primary spotlight-scan-btn", onClick: actions.onTriggerScan },
        icon("play", 13),
        "Analisar"
      )
    )
  );

  const recentChips = (uiInfo.history || []).slice(0, 2).map((h) =>
    el(
      "button",
      { type: "button", className: "quick-pill", onClick: () => actions.onLoadHistory(h.scanId) },
      `Recente: ${h.targetName} (${h.score} ${h.grade})`
    )
  );

  const quickRow = el(
    "div",
    { className: "spotlight-quick-row" },
    el("button", { type: "button", className: "quick-pill", onClick: actions.onRunDemo }, icon("play", 12), "Testar Demo Vulnerável"),
    el("button", { type: "button", className: "quick-pill ai-pill", onClick: actions.onPreviewAiPatch }, icon("spark", 12), "Ver Correção com IA na Prática"),
    el("button", { type: "button", className: "quick-pill ai-pill", onClick: actions.onOpenAi }, icon("spark", 12), "Configurar IA (Ollama / GPT)"),
    el("button", { type: "button", className: "quick-pill", onClick: actions.onStartTour }, "Tour Guiado (5 passos)"),
    ...recentChips
  );

  const ollamaDetected = Boolean(uiInfo.ollamaModels && uiInfo.ollamaModels.length > 0);
  const aiStatusLabel = uiInfo.aiConfig
    ? `IA conectada: ${uiInfo.aiConfig.provider.toUpperCase()}`
    : ollamaDetected
      ? `Ollama local ativo (${uiInfo.ollamaModels[0]})`
      : "100% Privado no seu PC · IA Ollama, ChatGPT & Gemini Integrada";

  const heroCenter = el(
    "section",
    { className: "spotlight-hero-center" },
    el("div", { className: "spotlight-pill-top" }, el("span", { className: "ai-status-dot" }), aiStatusLabel),
    el("h1", { className: "spotlight-headline" }, "O que vamos ", el("span", { className: "spotlight-headline-accent" }, "blindar hoje?")),
    el(
      "p",
      { className: "spotlight-sub" },
      "Escolha uma pasta do computador sem precisar digitar caminhos, cole um link do GitHub ou explore nosso projeto de demonstração em segundos."
    ),
    spotlightBar,
    quickRow
  );

  const bentoCards = el(
    "section",
    { className: "bento-home-grid" },
    el(
      "div",
      { className: "bento-card" },
      el(
        "div",
        {},
        el("span", { className: "badge-sev badge-ok" }, "CHECK-UP COMPLETO"),
        el("h3", {}, "Nota de 0 a 100 em Segundos"),
        el("p", {}, "Encontra brechas de invasão, senhas esquecidas nos arquivos e bibliotecas desatualizadas explicando tudo em português claro.")
      ),
      el("div", {}, el("button", { type: "button", className: "btn btn-secondary btn-sm", onClick: actions.onBrowseFolder }, icon("folder", 13), "Procurar Pasta no PC"))
    ),
    el(
      "div",
      { className: "bento-card bento-ai" },
      el(
        "div",
        {},
        el("span", { className: "badge-sev badge-low" }, "DIFERENCIAL COM IA"),
        el("h3", {}, "Co-Piloto de Correção Antes/Depois"),
        el("p", {}, "Gere o código corrigido lado a lado de graça com Ollama local, conecte sua chave ChatGPT / Gemini ou use o motor offline já incluso.")
      ),
      el(
        "div",
        { className: "ai-providers-row" },
        el("span", { className: `ai-provider-chip${ollamaDetected ? " detected" : ""}` }, "Ollama Local"),
        el("span", { className: "ai-provider-chip" }, "ChatGPT"),
        el("span", { className: "ai-provider-chip" }, "Gemini"),
        el("span", { className: "ai-provider-chip detected" }, "Offline")
      )
    ),
    el(
      "div",
      { className: "bento-card" },
      el(
        "div",
        {},
        el("span", { className: "badge-sev badge-info" }, "INTERATIVO"),
        el("h3", {}, "Simulador de Nota & Tour Guiado"),
        el("p", {}, "Marque falhas para descobrir na hora para quanto sua nota vai subir (de F até A+) e use o Dock flutuante para navegar sem esforço.")
      ),
      el("div", {}, el("button", { type: "button", className: "btn btn-secondary btn-sm", onClick: actions.onStartTour }, icon("play", 12), "Iniciar Tour de 5 Passos"))
    )
  );

  container.appendChild(el("div", { className: "spotlight-stage" }, heroCenter, bentoCards));
}

function buildAiHighlightCard(report, callbacks) {
  const featured = report.findings.find((f) => Boolean(f.suggestedPatch)) || report.findings[0];
  if (!featured) {
    return el(
      "div",
      { className: "panel-card ai-highlight-panel" },
      el("div", { className: "panel-title-row" }, el("h3", { className: "panel-title" }, "Co-Piloto de IA & Auto-Patch"), el("span", { className: "badge-sev badge-ok" }, "BLINDADO")),
      el("p", {}, "Nenhuma vulnerabilidade ou senha exposta foi encontrada neste projeto. Pontuação máxima 100/100 (A+) atingida!"),
      el("div", {}, el("button", { type: "button", className: "btn btn-secondary btn-sm", onClick: callbacks.onOpenAi }, "Configurar Motor de IA"))
    );
  }

  let delSample = "// Trecho vulnerável detectado";
  let addSample = "// Correção segura recomendada";
  if (featured.suggestedPatch) {
    const lines = featured.suggestedPatch.split(/\r?\n/);
    delSample = lines.find((l) => l.startsWith("-")) || delSample;
    addSample = lines.find((l) => l.startsWith("+")) || addSample;
  }

  return el(
    "div",
    { className: "panel-card ai-highlight-panel" },
    el(
      "div",
      { className: "panel-title-row" },
      el("h3", { className: "panel-title" }, `Destaque da IA · ${featured.ruleId} em ${featured.file}:${featured.line}`),
      el("span", { className: `badge-sev badge-${featured.severity}` }, featured.severity)
    ),
    el("div", { style: undefined }, el("strong", {}, featured.title)),
    el(
      "div",
      { className: "ai-mini-diff" },
      el("div", { className: "ai-mini-line ai-mini-del" }, delSample),
      el("div", { className: "ai-mini-line ai-mini-add" }, addSample)
    ),
    el(
      "div",
      { className: "toolbar-row" },
      el(
        "button",
        { type: "button", className: "btn btn-ai btn-sm", onClick: () => callbacks.onInspectFinding(featured.id) },
        icon("spark", 13),
        `Abrir & Corrigir com IA (${report.findings.length} falhas)`
      ),
      el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: callbacks.onOpenAi }, "Trocar Modelo IA")
    )
  );
}

export function renderOverviewDashboard(container, report, simulatedSet, callbacks) {
  clearNode(container);
  const s = report.summary;
  const projected = simulateScore(report.findings, simulatedSet);
  const delta = projected.overall - report.score.overall;

  const postureCard = el(
    "div",
    { className: "panel-card" },
    el("div", { className: "panel-title-row" }, el("h3", { className: "panel-title" }, "Nota Ao Vivo"), el("span", { className: "badge-sev badge-info" }, `${s.durationMs}ms`)),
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
          ? el("span", { className: "badge-sev badge-ok" }, `+${delta} pts na Simulação (Base: ${report.score.overall})`)
          : el("span", { className: "badge-sev badge-info" }, `Conceito Atual: ${report.score.grade}`)
      )
    ),
    el(
      "div",
      { className: "sev-kpi-grid" },
      ...[
        { key: "critical", label: "Crítico", cls: "text-critical", val: s.bySeverity.critical },
        { key: "high", label: "Alto", cls: "text-high", val: s.bySeverity.high },
        { key: "medium", label: "Médio", cls: "text-medium", val: s.bySeverity.medium },
        { key: "low", label: "Baixo", cls: "text-low", val: s.bySeverity.low },
      ].map((item) =>
        el(
          "button",
          { type: "button", className: "sev-kpi-btn", onClick: () => callbacks.onJumpSeverity(item.key) },
          el("span", { className: `sev-kpi-val ${item.cls}` }, String(item.val)),
          el("span", { className: "sev-kpi-lbl" }, item.label)
        )
      )
    )
  );

  const aiCard = buildAiHighlightCard(report, callbacks);

  const radarCard = el(
    "div",
    { className: "panel-card" },
    el(
      "div",
      { className: "panel-title-row" },
      el("h3", { className: "panel-title" }, "Radar de Segurança"),
      el("span", { className: "info-hint", title: "Pesos: SAST (38%), Segredos (30%), Arquitetura (18%) e Dependências (14%)" }, "?")
    ),
    createRadarChart(projected)
  );

  const simItems = report.findings.slice(0, 12).map((f) => {
    const checked = simulatedSet.has(f.id);
    return el(
      "label",
      { className: "sim-row" },
      el(
        "span",
        { className: "sim-row-left" },
        el("input", { type: "checkbox", checked, onChange: () => callbacks.onToggleSimulate(f.id) }),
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
        delta > 0 ? `Nova Nota: ${projected.overall}/100 (${projected.grade})` : "Veja quanto sua nota sobe"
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
      el("h3", { className: "panel-title" }, "Mapa de Calor dos Arquivos (Clique p/ abrir)"),
      el("span", { className: "code-pill" }, `${report.filesIndex.length} arquivos`)
    ),
    createHotspotTreemap(report.filesIndex, callbacks.onOpenFile),
    el("div", { style: undefined }, createLanguageBar(s.languages))
  );

  container.appendChild(
    el(
      "div",
      { className: "overview-grid" },
      el("div", { className: "overview-top" }, postureCard, aiCard, radarCard),
      el("div", { className: "overview-bottom" }, simulatorCard, treemapCard)
    )
  );
}
