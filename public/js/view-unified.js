import { createRadarChart, simulateScore } from "./charts.js";
import { createExpandedPeekCard } from "./curtain-lens.js";
import { clearNode, copyToClipboard, el, showToast } from "./dom.js";
import { icon } from "./icons.js";

let exportOutsideBound = false;
function bindExportMenuDismissOnce() {
  if (exportOutsideBound) return;
  exportOutsideBound = true;
  document.addEventListener("click", () => {
    document.querySelectorAll(".export-menu-pop").forEach((m) => m.classList.add("hidden"));
  });
}

function estimatePointGain(severity) {
  if (severity === "critical") return 18;
  if (severity === "high") return 11;
  if (severity === "medium") return 5;
  return 2;
}

function buildExecutiveTopGrid(report, state, callbacks, onQuickSevClick) {
  const isSimple = state.langMode === "simple";
  const liveSimulated = simulateScore(report.findings, state.simulatedFixed);
  const timeline = report.timeline && report.timeline.length >= 2
    ? report.timeline
    : [{ shortHash: "HEAD", subject: "Estado Atual", simpleLabel: "Agora", score: liveSimulated }];

  const liveIdx = Math.max(0, timeline.length - 2);
  let selectedIdx = typeof state.scrubberIdx === "number" && state.scrubberIdx < timeline.length
    ? state.scrubberIdx
    : liveIdx;

  const scoreNumEl = el("div", { className: "macro-score-big" });
  const gradeBadgeEl = el("span", { className: "badge-sev" });
  const pillarsBox = el("div", { className: "exec-pillars-list" });
  const timeTitleEl = el("div", { className: "mono text-muted" });
  const radarSlot = el("div", {});

  function syncVisuals(idx) {
    const basePt = timeline[idx] || timeline[liveIdx];
    const sc = idx === liveIdx && state.simulatedFixed.size > 0 ? liveSimulated : basePt.score;

    scoreNumEl.textContent = String(sc.overall);
    scoreNumEl.className = `macro-score-big ${sc.overall >= 90 ? "text-ok" : sc.overall >= 70 ? "text-low" : "text-high"}`;
    gradeBadgeEl.textContent = `Conceito ${sc.grade}`;
    gradeBadgeEl.className = `badge-sev ${sc.overall >= 90 ? "badge-ok" : sc.overall >= 70 ? "badge-low" : "badge-high"}`;

    clearNode(pillarsBox);
    const items = [
      [isSimple ? "Código" : "SAST", sc.security],
      [isSimple ? "Senhas" : "Keys", sc.secrets],
      [isSimple ? "Estrutura" : "Arq", sc.architecture],
      [isSimple ? "Pacotes" : "OSV", sc.dependencies],
    ];
    for (const [lbl, val] of items) {
      pillarsBox.appendChild(
        el(
          "div",
          { className: "exec-pillar-item" },
          el("span", { className: "text-muted" }, lbl),
          el("strong", { className: `mono ${val >= 85 ? "text-ok" : val >= 65 ? "text-medium" : "text-critical"}` }, String(val))
        )
      );
    }

    timeTitleEl.textContent = isSimple ? basePt.simpleLabel : basePt.subject;
    clearNode(radarSlot);
    radarSlot.appendChild(createRadarChart(sc, true));
  }

  const slider = el("input", {
    type: "range",
    className: "scrubber-range",
    min: "0",
    max: String(timeline.length - 1),
    step: "1",
    value: String(selectedIdx),
    "aria-label": "Comparar evolução no tempo",
  });
  slider.addEventListener("input", () => {
    selectedIdx = Number(slider.value);
    callbacks.onScrubTime(selectedIdx);
    syncVisuals(selectedIdx);
  });

  syncVisuals(selectedIdx);

  const sessionGain =
    typeof state.initialSessionScore === "number" && report.score.overall > state.initialSessionScore
      ? el("span", { className: "session-evo-badge" }, `${state.initialSessionScore} -> ${report.score.overall}`)
      : null;

  const rollbackBtn =
    (report.rollbackCount || 0) > 0
      ? el(
          "button",
          { type: "button", className: "chip-btn", onClick: callbacks.onRollbackPatch },
          `Desfazer (${report.rollbackCount})`
        )
      : null;

  const card1 = el(
    "div",
    { className: "exec-card" },
    el(
      "div",
      { className: "tag-row" },
      el("span", { className: "sec-label" }, isSimple ? "Índice de Saúde" : "Score Consolidado"),
      el("div", { className: "toolbar-row" }, sessionGain, rollbackBtn, gradeBadgeEl)
    ),
    el("div", { className: "exec-score-row" }, el("div", { className: "exec-score-num-wrap" }, scoreNumEl), pillarsBox)
  );

  const bySev = report.summary.bySeverity;
  const kpiDefs = [
    { sev: "critical", label: "Críticos", count: bySev.critical || 0, cls: "text-critical" },
    { sev: "high", label: "Altos", count: bySev.high || 0, cls: "text-high" },
    { sev: "medium", label: "Médios", count: bySev.medium || 0, cls: "text-medium" },
    { sev: "low", label: "Baixos", count: (bySev.low || 0) + (bySev.info || 0), cls: "text-low" },
  ];

  const kpiRow = el(
    "div",
    { className: "sev-kpi-grid" },
    ...kpiDefs.map((k) =>
      el(
        "button",
        {
          type: "button",
          className: `sev-kpi-box${state.severityFilter === k.sev ? " active" : ""}`,
          onClick: () => onQuickSevClick(k.sev),
        },
        el("span", { className: `sev-kpi-val ${k.count > 0 ? k.cls : "text-ok"}` }, String(k.count)),
        el("span", { className: "sev-kpi-lbl" }, k.label)
      )
    )
  );

  const routesTotal = report.surface?.endpoints?.length || 0;
  const card2 = el(
    "div",
    { className: "exec-card" },
    kpiRow,
    el(
      "div",
      { className: "exec-telemetry-row mono" },
      el("span", {}, `${report.summary.totalFiles} arq`),
      el("span", {}, "·"),
      el("span", {}, `${report.summary.totalLines} linhas`),
      el("span", {}, "·"),
      el("span", {}, `${routesTotal} rotas`),
      el("span", {}, "·"),
      el("span", {}, `${report.packages.length} pacotes`),
      el("span", {}, "·"),
      el("span", {}, `${report.summary.durationMs}ms`)
    )
  );

  const card3 = el(
    "div",
    { className: "exec-card" },
    el(
      "div",
      { className: "exec-radar-flex" },
      el(
        "div",
        { className: "exec-time-col" },
        el("span", { className: "sec-label" }, isSimple ? "Evolução & Projeção" : "Time-Scrubber"),
        timeTitleEl,
        slider,
        el(
          "div",
          { className: "tag-row text-muted" },
          el("span", {}, "Antes"),
          el("span", { className: "text-ok" }, "Pós-Cura")
        )
      ),
      radarSlot
    )
  );

  return el("section", { className: "exec-top-grid" }, card1, card2, card3);
}

function buildWorkspaceAndToolsBar(report, state, callbacks) {
  const isSimple = state.langMode === "simple";
  const isLocal = !/^https?:\/\//i.test(report.targetPath);
  const routesCount = report.surface?.endpoints?.length || 0;

  const menuPop = el("div", { className: "export-menu-pop hidden" });
  const exportItems = [
    { fmt: "html", label: isSimple ? "Certificado Executivo (HTML)" : "Laudo Técnico (HTML)", tag: ".html" },
    { fmt: "cyclonedx", label: "Inventário SBOM CycloneDX 1.5", tag: ".cdx.json" },
    { fmt: "sarif", label: "GitHub Code Scanning (SARIF)", tag: ".sarif" },
    { fmt: "svg", label: "Selo de Nota para README", tag: ".svg" },
    { fmt: "md", label: "Relatório em Markdown", tag: ".md" },
    { fmt: "json", label: "Dados Completos (JSON)", tag: ".json" },
    { fmt: "gh-action", label: "Workflow GitHub Actions", tag: ".yml" },
  ];

  for (const item of exportItems) {
    menuPop.appendChild(
      el(
        "button",
        { type: "button", className: "export-menu-item", onClick: () => { menuPop.classList.add("hidden"); callbacks.onExport(item.fmt); } },
        el("span", {}, item.label),
        el("span", { className: "mono text-muted" }, item.tag)
      )
    );
  }

  menuPop.appendChild(
    el(
      "button",
      {
        type: "button",
        className: "export-menu-item",
        onClick: async () => { menuPop.classList.add("hidden"); await copyToClipboard("npx hexward mcp"); showToast("Comando 'npx hexward mcp' copiado!"); },
      },
      el("span", {}, "Copiar Servidor MCP (Cursor/VS Code)"),
      el("span", { className: "mono text-ok" }, "stdio")
    )
  );

  const exportWrap = el(
    "div",
    { className: "export-dropdown-wrap" },
    el("button", { type: "button", className: "chip-btn", onClick: (ev) => { ev.stopPropagation(); menuPop.classList.toggle("hidden"); } }, icon("download", 12), "Exportar & Ferramentas ▾"),
    menuPop
  );

  bindExportMenuDismissOnce();
  const navBtn = (id, text, active = false) =>
    el("button", { type: "button", className: `chip-btn${active ? " active" : ""}`, onClick: () => callbacks.onNavigate(id) }, text);

  return el(
    "section",
    { className: "workspace-bar" },
    el(
      "div",
      { className: "toolbar-row" },
      navBtn("overview", `Apontamentos (${report.findings.length})`, true),
      navBtn("architecture", isSimple ? `Rotas & Estrutura (${routesCount})` : `Superfície & Ciclos (${routesCount})`),
      navBtn("dependencies", `Dependências (${report.packages.length})`),
      navBtn("explorer", `Arquivos (${report.filesIndex.length})`)
    ),
    el(
      "div",
      { className: "toolbar-row" },
      isLocal ? el("button", { type: "button", className: "chip-btn", onClick: callbacks.onInstallPreCommit }, icon("shield", 12), "Pre-Commit Git") : null,
      exportWrap
    )
  );
}

export function renderUnifiedWorkbench(container, report, state, callbacks) {
  clearNode(container);
  const isSimple = state.langMode === "simple";

  const searchInput = el("input", {
    type: "search",
    className: "peek-search-input",
    value: state.searchQuery || "",
    placeholder: isSimple
      ? "Filtrar por problema, rota ou arquivo..."
      : "Filtrar por regra (SAST/TAINT/AI), CWE ou módulo...",
    autocomplete: "off",
  });

  const sevChipsBox = el("div", { className: "toolbar-row" });
  const listContainer = el("div", { className: "peek-list" });
  const topSlot = el("div", {});

  function getFiltered() {
    const q = (state.searchQuery || "").trim().toLowerCase();
    return report.findings.filter((f) => {
      if (state.severityFilter === "low") {
        if (f.severity !== "low" && f.severity !== "info") return false;
      } else if (state.severityFilter !== "all" && f.severity !== state.severityFilter) {
        return false;
      }
      if (state.categoryFilter !== "all" && f.category !== state.categoryFilter) return false;
      if (!q) return true;
      return `${f.title} ${f.simpleTitle || ""} ${f.file} ${f.ruleId} ${f.cwe || ""}`.toLowerCase().includes(q);
    });
  }

  function repaintAllLocal() {
    clearNode(topSlot);
    topSlot.appendChild(
      buildExecutiveTopGrid(report, state, callbacks, (clickedSev) => {
        state.severityFilter = state.severityFilter === clickedSev ? "all" : clickedSev;
        repaintAllLocal();
      })
    );
    paintFiltersAndRows();
  }

  function paintFiltersAndRows() {
    clearNode(sevChipsBox);
    clearNode(listContainer);

    const byCat = report.summary.byCategory;
    const catDefs = [
      { all: true, label: `Todos (${report.findings.length})` },
      { cat: "sast", label: `${isSimple ? "Código & IA" : "SAST/IA"} (${byCat.sast || 0})` },
      { cat: "secrets", label: `${isSimple ? "Senhas" : "Segredos"} (${byCat.secrets || 0})` },
      { cat: "dependencies", label: `Pacotes (${byCat.dependencies || 0})` },
      { cat: "architecture", label: `${isSimple ? "Estrutura" : "Arq"} (${(byCat.architecture || 0) + (byCat.duplication || 0)})` },
    ];

    for (const def of catDefs) {
      const isActive = def.all
        ? state.categoryFilter === "all" && state.severityFilter === "all"
        : state.categoryFilter === def.cat;
      sevChipsBox.appendChild(
        el(
          "button",
          {
            type: "button",
            className: `chip-btn${isActive ? " active" : ""}`,
            onClick: () => {
              if (def.all) {
                state.categoryFilter = "all";
                state.severityFilter = "all";
              } else if (def.cat === "architecture") {
                state.categoryFilter = state.categoryFilter === "architecture" ? "all" : "architecture";
              } else {
                state.categoryFilter = state.categoryFilter === def.cat ? "all" : def.cat;
              }
              repaintAllLocal();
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
          ? "Nenhum problema encontrado — projeto certificado com 100/100 (A+)."
          : "Nenhum apontamento corresponde ao filtro selecionado.";
      listContainer.appendChild(el("div", { className: "pane-box empty-placeholder" }, cleanMsg));
      return;
    }

    visible.forEach((f) => {
      if (state.selectedFindingId === f.id) {
        listContainer.appendChild(
          createExpandedPeekCard(f, state, {
            onCollapse: () => {
              state.selectedFindingId = null;
              paintFiltersAndRows();
            },
            onApplyDiskPatch: callbacks.onApplyDiskPatch,
            onToggleSimulate: callbacks.onToggleSimulate,
            onRequestAi: callbacks.onRequestAi,
            onOpenAiConfig: callbacks.onOpenAiConfig,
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
            el("span", { className: "peek-row-title" }, isSimple ? f.simpleTitle || f.title : `${f.ruleId} · ${f.title}`),
            el("span", { className: "mono text-muted" }, `${f.file}:${f.line}`)
          ),
          el(
            "div",
            { className: "toolbar-row" },
            blastRoutes > 0 ? el("span", { className: "blast-pill" }, `${blastRoutes} rota(s)`) : null,
            el("span", { className: "code-pill" }, isSim ? "Simulado" : `+${gain} pts`),
            el("span", { className: "chip-btn" }, "Corrigir")
          )
        )
      );
    });
  }

  searchInput.addEventListener("input", () => {
    state.searchQuery = searchInput.value;
    paintFiltersAndRows();
  });

  repaintAllLocal();

  const workspaceBar = buildWorkspaceAndToolsBar(report, state, callbacks);
  const toolbar = el("div", { className: "peek-toolbar" }, searchInput, sevChipsBox);

  container.appendChild(el("div", { className: "unified-stage" }, topSlot, workspaceBar, toolbar, listContainer));
}
