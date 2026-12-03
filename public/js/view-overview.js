import {
  createHotspotTreemap,
  createLanguageBar,
  createRadarChart,
  createScoreGauge,
  simulateScore,
} from "./charts.js";
import { clearNode, el } from "./dom.js";
import { icon } from "./icons.js";

export function renderLaunchpad(container, actions) {
  clearNode(container);

  const hero = el(
    "div",
    { className: "launchpad-hero" },
    el(
      "div",
      {},
      el("h1", {}, "Auditoria estatica interativa de seguranca, segredos e arquitetura"),
      el(
        "p",
        {},
        "Inspecione projetos locais ou repositorios publicos do GitHub via arvore sintatica (AST), entropia de Shannon, deteccao de clones e vulnerabilidades OSV."
      ),
      el(
        "div",
        { className: "launchpad-cta-row" },
        el("button", { type: "button", className: "btn btn-primary", onClick: actions.onRunDemo }, icon("play", 14), "Carregar Sandbox Vulneravel (Demo)"),
        el("button", { type: "button", className: "btn btn-secondary", onClick: actions.onRunSelf }, icon("shield", 14), "Executar Auto-Auditoria (100/100)"),
        el("button", { type: "button", className: "btn btn-ghost", onClick: actions.onOpenPalette }, "Paleta de Comandos", el("kbd", {}, "Ctrl+K"))
      )
    ),
    createRadarChart({ overall: 100, security: 100, secrets: 100, architecture: 100, dependencies: 100 })
  );

  const cards = el(
    "div",
    { className: "capability-cards" },
    el(
      "button",
      { type: "button", className: "cap-card", onClick: actions.onRunDemo },
      el("div", { className: "cap-card-head" }, el("span", {}, "SAST AST & Segredos"), el("span", { className: "badge-sev badge-critical" }, "OWASP")),
      el("p", {}, "Detecta SQLi, RCE, XSS, webhooks sem validacao HMAC, timing attacks e credenciais por entropia.")
    ),
    el(
      "button",
      { type: "button", className: "cap-card", onClick: () => actions.onFocusMode("github") },
      el("div", { className: "cap-card-head" }, el("span", {}, "Scan Direto do GitHub"), el("span", { className: "badge-sev badge-low" }, "REMOTO")),
      el("p", {}, "Cole qualquer URL publica do GitHub na barra superior para clonar de forma isolada e auditar em segundos.")
    ),
    el(
      "button",
      { type: "button", className: "cap-card", onClick: actions.onOpenAi },
      el("div", { className: "cap-card-head" }, el("span", {}, "Diff Split & Remediacao LLM"), el("span", { className: "badge-sev badge-ok" }, "LOCAL / API")),
      el("p", {}, "Compare patches em modo Unified ou Side-by-Side usando regras deterministicas, Ollama local, OpenAI ou Gemini.")
    )
  );

  container.appendChild(el("div", { className: "launchpad-grid" }, hero, cards));
}

export function renderOverviewDashboard(container, report, simulatedSet, callbacks) {
  clearNode(container);
  const s = report.summary;
  const projected = simulateScore(report.findings, simulatedSet);
  const delta = projected.overall - report.score.overall;

  const postureCard = el(
    "div",
    { className: "panel-card" },
    el("div", { className: "panel-title-row" }, el("h3", { className: "panel-title" }, "Postura de Seguranca"), el("span", { className: "badge-sev badge-info" }, `${s.durationMs}ms`)),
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
          ? el("span", { className: "badge-sev badge-ok" }, `Simulacao: +${delta} pts (Original: ${report.score.overall})`)
          : el("span", { className: "badge-sev badge-info" }, `Conceito Base: ${report.score.grade}`)
      )
    )
  );

  const radarCard = el(
    "div",
    { className: "panel-card" },
    el("div", { className: "panel-title-row" }, el("h3", { className: "panel-title" }, "Equilibrio por Dominio")),
    createRadarChart(projected)
  );

  const sevBtns = [
    { key: "critical", label: "Critico", cls: "text-critical", val: s.bySeverity.critical },
    { key: "high", label: "Alto", cls: "text-high", val: s.bySeverity.high },
    { key: "medium", label: "Medio", cls: "text-medium", val: s.bySeverity.medium },
    { key: "low", label: "Baixo", cls: "text-low", val: s.bySeverity.low },
  ].map((item) =>
    el(
      "button",
      { type: "button", className: "sev-kpi-btn", onClick: () => callbacks.onJumpSeverity(item.key) },
      el("span", { className: `sev-kpi-val ${item.cls}` }, String(item.val)),
      el("span", { className: "sev-kpi-lbl" }, item.label)
    )
  );

  const distCard = el(
    "div",
    { className: "panel-card" },
    el("div", { className: "panel-title-row" }, el("h3", { className: "panel-title" }, "Distribuicao de Severidade & Linguagens")),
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
      el("h3", { className: "panel-title" }, "Simulador de Impacto (What-If)"),
      el(
        "span",
        { className: `sim-header-delta ${delta > 0 ? "text-ok" : ""}` },
        delta > 0 ? `Score Projetado: ${projected.overall}/100 (${projected.grade})` : "Marque itens para simular correcao"
      )
    ),
    report.findings.length
      ? el("div", { className: "sim-list" }, ...simItems)
      : el("div", { className: "empty-placeholder" }, "Zero vulnerabilidades pendentes. Pontuacao maxima atingida.")
  );

  const treemapCard = el(
    "div",
    { className: "panel-card" },
    el(
      "div",
      { className: "panel-title-row" },
      el("h3", { className: "panel-title" }, "Mapa de Calor dos Arquivos (Clique para Abrir Codigo)"),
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
