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

export function renderLaunchpad(container, actions) {
  clearNode(container);

  const hero = el(
    "div",
    { className: "launchpad-hero" },
    el(
      "div",
      {},
      el("div", { className: "toolbar-row" }, createBrandWordmark(28), el("span", { className: "badge-sev badge-low" }, "100% LOCAL · ZERO SUBDEPENDENCIAS")),
      el("h1", {}, "Plataforma interativa de auditoria AppSec, caca a segredos e arquitetura"),
      el(
        "p",
        {},
        "Analise repositorios locais ou do GitHub em milissegundos usando arvore sintatica (AST), entropia matematica de Shannon, complexidade ciclomatica e base OSV.dev — com simulador de nota e patches lado a lado."
      ),
      el(
        "div",
        { className: "launchpad-cta-row" },
        el("button", { type: "button", className: "btn btn-primary", onClick: actions.onStartTour }, icon("play", 14), "Iniciar Demonstracao Guiada (5 passos)"),
        el("button", { type: "button", className: "btn btn-secondary", onClick: actions.onRunDemo }, icon("shield", 14), "Abrir Sandbox Vulneravel"),
        el("button", { type: "button", className: "btn btn-secondary", onClick: actions.onRunSelf }, "Auto-Auditoria (100/100 A+)"),
        el("button", { type: "button", className: "btn btn-ghost", onClick: actions.onOpenGlossary }, "Glossario AppSec")
      )
    ),
    createRadarChart({ overall: 100, security: 100, secrets: 100, architecture: 100, dependencies: 100 })
  );

  const quickSteps = el(
    "div",
    { className: "quickstart-strip" },
    el(
      "div",
      { className: "step-guide-card" },
      el("span", { className: "step-num-badge" }, "PASSO 01 · ENTRADA SIMPLES"),
      el("h3", {}, "Escolha um projeto ou rode o Sandbox"),
      el("p", {}, "Use a barra superior para apontar uma pasta local, colar o link de qualquer repositorio publico do GitHub ou testar imediatamente com o laboratorio vulneravel integrado.")
    ),
    el(
      "div",
      { className: "step-guide-card" },
      el("span", { className: "step-num-badge" }, "PASSO 02 · DIAGNOSTICO VISUAL"),
      el("h3", {}, "Entenda o risco e simule correcoes"),
      el("p", {}, "Navegue pelo Radar de 5 eixos, clique no Mapa de Calor para abrir os arquivos criticos e marque itens no Simulador What-If para ver sua nota subir na hora.")
    ),
    el(
      "div",
      { className: "step-guide-card" },
      el("span", { className: "step-num-badge" }, "PASSO 03 · REMEDIACAO & CI/CD"),
      el("h3", {}, "Compare patches e exporte SARIF"),
      el("p", {}, "Visualize correcoes em modo Split Diff (offline deterministico ou via Ollama/OpenAI/Gemini) e exporte relatorios SARIF 2.1.0 para o GitHub Code Scanning.")
    )
  );

  const cards = el(
    "div",
    { className: "capability-cards" },
    el(
      "button",
      { type: "button", className: "cap-card", onClick: actions.onRunDemo },
      el("div", { className: "cap-card-head" }, el("span", {}, "SAST via AST & Entropia"), el("span", { className: "badge-sev badge-critical" }, "OWASP + CWE")),
      el("p", {}, "Detecta SQL Injection, Command Injection, XSS, timing attacks e chaves expostas por calculo de bits de entropia.")
    ),
    el(
      "button",
      { type: "button", className: "cap-card", onClick: () => actions.onFocusMode("github") },
      el("div", { className: "cap-card-head" }, el("span", {}, "Auditoria Direta do GitHub"), el("span", { className: "badge-sev badge-low" }, "CLONE ISOLADO")),
      el("p", {}, "Clique aqui, cole a URL de um repositorio publico e inspecione toda a arvore de codigo sem sujar seu diretorio de trabalho.")
    ),
    el(
      "button",
      { type: "button", className: "cap-card", onClick: actions.onOpenAi },
      el("div", { className: "cap-card-head" }, el("span", {}, "Patches Offline ou via LLM"), el("span", { className: "badge-sev badge-ok" }, "OLLAMA / API")),
      el("p", {}, "Funciona 100% sem chave de API com patches de referencia instantaneos, ou conecta ao seu Ollama local, OpenAI ou Gemini.")
    )
  );

  container.appendChild(el("div", { className: "launchpad-grid" }, hero, quickSteps, cards));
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
      el("h3", { className: "panel-title" }, "Postura de Seguranca"),
      el("span", { className: "badge-sev badge-info", title: "Tempo total de inspecao estatica" }, `${s.durationMs}ms`)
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
          ? el("span", { className: "badge-sev badge-ok" }, `Simulacao: +${delta} pts (Base: ${report.score.overall})`)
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
      el("h3", { className: "panel-title" }, "Equilibrio por Dominio"),
      el("span", { className: "info-hint", title: "Media ponderada: SAST (38%), Segredos (30%), Arquitetura (18%) e Dependencias (14%)" }, "?")
    ),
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
      {
        type: "button",
        className: "sev-kpi-btn",
        title: `Filtrar apontamentos de severidade ${item.label}`,
        onClick: () => callbacks.onJumpSeverity(item.key),
      },
      el("span", { className: `sev-kpi-val ${item.cls}` }, String(item.val)),
      el("span", { className: "sev-kpi-lbl" }, item.label)
    )
  );

  const distCard = el(
    "div",
    { className: "panel-card" },
    el("div", { className: "panel-title-row" }, el("h3", { className: "panel-title" }, "Severidades (Clique p/ Filtrar) & Linguagens")),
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
        delta > 0 ? `Nota Projetada: ${projected.overall}/100 (${projected.grade})` : "Marque itens para simular a correcao"
      )
    ),
    report.findings.length
      ? el("div", { className: "sim-list" }, ...simItems)
      : el("div", { className: "empty-placeholder" }, "Zero vulnerabilidades pendentes. Pontuacao maxima 100/100 (A+) atingida.")
  );

  const treemapCard = el(
    "div",
    { className: "panel-card" },
    el(
      "div",
      { className: "panel-title-row" },
      el("h3", { className: "panel-title" }, "Mapa de Calor (Clique no Bloco para Ler o Codigo)"),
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
