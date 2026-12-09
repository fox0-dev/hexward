import { createRadarChart, simulateScore } from "./charts.js";
import { createExpandedPeekCard } from "./curtain-lens.js";
import { clearNode, copyToClipboard, el, showToast } from "./dom.js";
import { icon } from "./icons.js";

function estimatePointGain(severity) {
  if (severity === "critical") return 18;
  if (severity === "high") return 11;
  if (severity === "medium") return 5;
  return 2;
}

function buildMacroChronosStrip(report, state, callbacks) {
  const isSimple = state.langMode === "simple";
  const liveSimulated = simulateScore(report.findings, state.simulatedFixed);
  const timeline = report.timeline && report.timeline.length >= 2
    ? report.timeline
    : [{ shortHash: "HEAD", subject: "Estado Atual", simpleLabel: "Agora (Ao Vivo)", score: liveSimulated }];

  const liveIdx = Math.max(0, timeline.length - 2);
  let selectedIdx = typeof state.scrubberIdx === "number" && state.scrubberIdx < timeline.length
    ? state.scrubberIdx
    : liveIdx;

  const scoreNumEl = el("div", { className: "macro-score-big" });
  const scoreSubEl = el("div", { className: "text-muted" });
  const timeTitleEl = el("span", { className: "mono" });
  const radarSlot = el("div", {});

  function getEffectivePoint(idx) {
    const pt = timeline[idx] || timeline[liveIdx];
    if (idx === liveIdx && state.simulatedFixed.size > 0) {
      return { ...pt, score: liveSimulated };
    }
    return pt;
  }

  function syncScrubberVisuals(idx) {
    const pt = getEffectivePoint(idx);
    scoreNumEl.textContent = `${pt.score.overall}`;
    scoreNumEl.className = `macro-score-big ${pt.score.overall >= 90 ? "text-ok" : pt.score.overall >= 70 ? "text-low" : "text-high"}`;
    scoreSubEl.textContent = isSimple
      ? `Saúde Geral [${pt.score.grade}] · ${report.findings.length} ponto(s) revisados`
      : `Score [${pt.score.grade}] · SAST ${pt.score.security} · Keys ${pt.score.secrets} · Arq ${pt.score.architecture}`;
    timeTitleEl.textContent = isSimple ? pt.simpleLabel : pt.subject;
    clearNode(radarSlot);
    radarSlot.appendChild(createRadarChart(pt.score));
  }

  const slider = el("input", {
    type: "range",
    className: "scrubber-range",
    min: "0",
    max: String(timeline.length - 1),
    step: "1",
    value: String(selectedIdx),
    "aria-label": "Linha do tempo de commits e simulação de cura",
  });
  slider.addEventListener("input", () => {
    selectedIdx = Number(slider.value);
    callbacks.onScrubTime(selectedIdx);
    syncScrubberVisuals(selectedIdx);
  });

  syncScrubberVisuals(selectedIdx);

  const sessionGain =
    typeof state.initialSessionScore === "number" && report.score.overall > state.initialSessionScore
      ? el(
          "div",
          { className: "session-evo-badge" },
          `Sessão: subiu de ${state.initialSessionScore} para ${report.score.overall}/100`
        )
      : null;

  const rollbackBtn =
    (report.rollbackCount || 0) > 0
      ? el(
          "button",
          {
            type: "button",
            className: "btn btn-secondary btn-sm",
            onClick: callbacks.onRollbackPatch,
          },
          isSimple ? `Desfazer Última Cura (${report.rollbackCount})` : `Rollback Snapshot (${report.rollbackCount})`
        )
      : null;

  return el(
    "section",
    { className: "macro-chronos-strip" },
    el(
      "div",
      {},
      scoreNumEl,
      scoreSubEl,
      sessionGain,
      rollbackBtn ? el("div", { className: "toolbar-row" }, rollbackBtn) : null
    ),
    el(
      "div",
      {},
      el(
        "div",
        { className: "tag-row" },
        el(
          "strong",
          {},
          isSimple ? "Máquina do Tempo (Arraste para comparar):" : "Git Security Time-Scrubber (60fps):"
        ),
        timeTitleEl
      ),
      slider,
      el(
        "div",
        { className: "tag-row text-muted" },
        el("span", {}, isSimple ? "Histórico" : "Commits Anteriores"),
        el("span", {}, isSimple ? "Agora" : "HEAD Ao Vivo"),
        el("span", { className: "text-ok" }, isSimple ? "100% Curado c/ IA" : "Projeção Pós-Patch")
      )
    ),
    radarSlot
  );
}

function buildGuardiansBar(report, state, callbacks) {
  const isSimple = state.langMode === "simple";
  const isLocal = !/^https?:\/\//i.test(report.targetPath);
  const routesCount = report.surface?.endpoints?.length || 0;
  const cyclesCount = report.surface?.cycles?.length || 0;

  return el(
    "section",
    { className: "guard-pills-bar" },
    el(
      "div",
      { className: "toolbar-row" },
      el(
        "button",
        { type: "button", className: "chip-btn active", onClick: () => callbacks.onNavigate("overview") },
        isSimple ? `Fila 4-em-1 (${report.findings.length})` : `Triage & Taint (${report.findings.length})`
      ),
      el(
        "button",
        { type: "button", className: "chip-btn", onClick: () => callbacks.onNavigate("architecture") },
        isSimple
          ? `Páginas/Rotas (${routesCount}) & Estrutura`
          : `Superfície API (${routesCount}) & Ciclos (${cyclesCount})`
      ),
      el(
        "button",
        { type: "button", className: "chip-btn", onClick: () => callbacks.onNavigate("dependencies") },
        isSimple ? `Bibliotecas (${report.packages.length})` : `Pacotes OSV (${report.packages.length})`
      ),
      el(
        "button",
        { type: "button", className: "chip-btn", onClick: () => callbacks.onNavigate("explorer") },
        isSimple ? "Ver Arquivos" : "Explorador de Código"
      )
    ),
    el(
      "div",
      { className: "toolbar-row" },
      el(
        "button",
        { type: "button", className: "chip-btn", onClick: () => callbacks.onExport("html") },
        icon("download", 12),
        isSimple ? "Certificado HTML" : "Laudo HTML"
      ),
      isLocal
        ? el(
            "button",
            { type: "button", className: "chip-btn", onClick: callbacks.onInstallPreCommit },
            icon("shield", 12),
            isSimple ? "Proteger Git (1-Clique)" : "Pre-Commit Hook"
          )
        : null,
      el(
        "button",
        { type: "button", className: "chip-btn", onClick: () => callbacks.onExport("cyclonedx") },
        isSimple ? "Inventário SBOM" : "CycloneDX 1.5"
      ),
      el(
        "button",
        { type: "button", className: "chip-btn", onClick: () => callbacks.onExport("svg") },
        "Selo SVG"
      ),
      el(
        "button",
        { type: "button", className: "chip-btn", onClick: () => callbacks.onExport("sarif") },
        "SARIF"
      ),
      !isSimple
        ? el(
            "button",
            {
              type: "button",
              className: "chip-btn",
              onClick: async () => {
                await copyToClipboard("npx hexward mcp");
                showToast("Comando 'npx hexward mcp' copiado!");
              },
            },
            "MCP"
          )
        : null
    )
  );
}

export function renderUnifiedWorkbench(container, report, state, callbacks) {
  clearNode(container);
  const isSimple = state.langMode === "simple";

  const macroStrip = buildMacroChronosStrip(report, state, callbacks);
  const guardiansBar = buildGuardiansBar(report, state, callbacks);

  const searchInput = el("input", {
    type: "search",
    className: "peek-search-input",
    value: state.searchQuery || "",
    placeholder: isSimple
      ? "Buscar por palavra, página ou nome do arquivo (sem perder o cursor)..."
      : "Filtrar por regra (SAST/TAINT/AI), CWE ou caminho do módulo...",
    autocomplete: "off",
  });

  const sevChipsBox = el("div", { className: "toolbar-row" });
  const listContainer = el("div", { className: "peek-list" });

  function getFiltered() {
    const q = (state.searchQuery || "").trim().toLowerCase();
    return report.findings.filter((f) => {
      if (state.severityFilter === "highplus" && f.severity !== "critical" && f.severity !== "high") return false;
      if (state.categoryFilter !== "all" && f.category !== state.categoryFilter) return false;
      if (!q) return true;
      const hay = `${f.title} ${f.simpleTitle || ""} ${f.file} ${f.ruleId} ${f.cwe || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function paintFiltersAndRows() {
    clearNode(sevChipsBox);
    clearNode(listContainer);

    const filterDefs = [
      { id: "all", label: isSimple ? "Todos" : "Todos" },
      { id: "highplus", label: isSimple ? "Mais Urgentes" : "Critical + High" },
      { cat: "sast", label: isSimple ? "Código & IA" : "AST / Taint / IA" },
      { cat: "secrets", label: isSimple ? "Senhas" : "Segredos" },
      { cat: "dependencies", label: isSimple ? "Pacotes" : "OSV Deps" },
      { cat: "architecture", label: isSimple ? "Organização" : "Arquitetura" },
    ];

    for (const def of filterDefs) {
      const isActive = def.cat
        ? state.categoryFilter === def.cat
        : state.categoryFilter === "all" && state.severityFilter === def.id;
      sevChipsBox.appendChild(
        el(
          "button",
          {
            type: "button",
            className: `chip-btn${isActive ? " active" : ""}`,
            onClick: () => {
              if (def.cat) {
                state.categoryFilter = state.categoryFilter === def.cat ? "all" : def.cat;
              } else {
                state.categoryFilter = "all";
                state.severityFilter = def.id;
              }
              paintFiltersAndRows();
            },
          },
          def.label
        )
      );
    }

    const visible = getFiltered();
    if (visible.length === 0) {
      const cleanMsg =
        report.findings.length === 0
          ? isSimple
            ? "Parabéns! Nenhum problema encontrado. Seu projeto atingiu 100/100 (A+)!"
            : "0 achados em todos os motores estáticos. Integridade máxima 100/100 [A+] confirmada!"
          : "Nenhum item corresponde ao filtro digitado.";
      listContainer.appendChild(el("div", { className: "pane-box empty-placeholder" }, cleanMsg));
      return;
    }

    visible.forEach((f, idx) => {
      const isExpanded = state.selectedFindingId === f.id;
      if (isExpanded) {
        listContainer.appendChild(
          createExpandedPeekCard(f, state, {
            onCollapse: () => {
              state.selectedFindingId = null;
              paintFiltersAndRows();
            },
            onApplyDiskPatch: callbacks.onApplyDiskPatch,
            onToggleSimulate: callbacks.onToggleSimulate,
            onRequestAi: callbacks.onRequestAi,
            onOpenInExplorer: callbacks.onOpenInExplorer,
          })
        );
        return;
      }

      const isSim = state.simulatedFixed.has(f.id);
      const gain = estimatePointGain(f.severity);
      const blastRoutes = f.blastRadius?.affectedRoutes || 0;

      listContainer.appendChild(
        el(
          "div",
          {
            className: `peek-row${isSim ? " mitigated" : ""}`,
            onClick: () => {
              state.selectedFindingId = f.id;
              paintFiltersAndRows();
            },
          },
          el(
            "div",
            { className: "peek-row-left" },
            el("span", { className: `badge-sev badge-${isSim ? "ok" : f.severity}` }, isSim ? "OK" : f.severity.toUpperCase()),
            el("span", { className: "peek-row-title" }, `${idx + 1}. ${isSimple ? f.simpleTitle || f.title : `${f.ruleId} · ${f.title}`}`),
            el("span", { className: "mono text-muted" }, `${f.file}:${f.line}`)
          ),
          el(
            "div",
            { className: "toolbar-row" },
            blastRoutes > 0
              ? el("span", { className: "blast-pill" }, isSimple ? `${blastRoutes} pág.` : `${blastRoutes} rotas`)
              : null,
            el(
              "span",
              { className: "code-pill" },
              isSim ? (isSimple ? "Simulado ✓" : "Mitigado ✓") : `+${gain} pts`
            )
          )
        )
      );
    });
  }

  searchInput.addEventListener("input", () => {
    state.searchQuery = searchInput.value;
    paintFiltersAndRows();
  });

  paintFiltersAndRows();

  const toolbar = el("div", { className: "peek-toolbar" }, searchInput, sevChipsBox);

  container.appendChild(el("div", { className: "unified-stage" }, macroStrip, guardiansBar, toolbar, listContainer));
}
