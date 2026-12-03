import {
  fetchCachedReport,
  fetchHistory,
  fetchServerMeta,
  loadAiConfig,
  loadTheme,
  loadTriageMap,
  requestRemediationApi,
  runScanApi,
  saveAiConfig,
  saveTheme,
  saveTriageStatus,
} from "./api.js";
import { clearNode, el, showToast } from "./dom.js";
import { icon } from "./icons.js";
import { renderCommandPalette } from "./palette.js";
import { renderArchitectureView, renderDependenciesView } from "./view-arch-deps.js";
import { renderCodeExplorerView } from "./view-explorer.js";
import { renderFindingsWorkbench } from "./view-findings.js";
import { renderLaunchpad, renderOverviewDashboard } from "./view-overview.js";

const state = {
  theme: loadTheme(),
  mode: "local",
  meta: null,
  report: null,
  history: [],
  activeNav: "overview",
  severityFilter: "all",
  categoryFilter: "all",
  groupBy: "none",
  diffMode: "split",
  depFilter: "all",
  searchQuery: "",
  selectedFindingId: null,
  simulatedFixed: new Set(),
  triageMap: loadTriageMap(),
  remediationCache: new Map(),
  explorer: { selectedFile: null, fileFilter: "", highlightLine: null },
};

const refs = {
  brandLogoSlot: document.getElementById("brand-logo-slot"),
  navContainer: document.getElementById("sidebar-nav"),
  historyList: document.getElementById("history-list"),
  scanForm: document.getElementById("scan-form"),
  omniboxTag: document.getElementById("omnibox-tag"),
  omniboxInput: document.getElementById("omnibox-input"),
  offlineCheck: document.getElementById("offline-check"),
  runBtn: document.getElementById("btn-run-scan"),
  progressLine: document.getElementById("scan-progress"),
  alertStrip: document.getElementById("alert-strip"),
  stage: document.getElementById("workspace-stage"),
  exportGroup: document.getElementById("export-actions"),
  aiModal: document.getElementById("ai-modal"),
  aiForm: document.getElementById("ai-form"),
  paletteModal: document.getElementById("palette-modal"),
  paletteInput: document.getElementById("palette-input"),
  paletteList: document.getElementById("palette-list"),
};

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute("data-theme", theme);
  saveTheme(theme);
}

function setAlert(msg) {
  if (!msg) {
    refs.alertStrip.classList.add("hidden");
    refs.alertStrip.textContent = "";
    return;
  }
  refs.alertStrip.textContent = msg;
  refs.alertStrip.classList.remove("hidden");
}

function getFilteredFindings() {
  if (!state.report) return [];
  const q = state.searchQuery.trim().toLowerCase();
  return state.report.findings.filter((f) => {
    if (state.severityFilter !== "all" && f.severity !== state.severityFilter) return false;
    if (state.categoryFilter !== "all" && f.category !== state.categoryFilter) return false;
    if (!q) return true;
    return (
      f.title.toLowerCase().includes(q) ||
      f.file.toLowerCase().includes(q) ||
      f.ruleId.toLowerCase().includes(q) ||
      Boolean(f.cwe && f.cwe.toLowerCase().includes(q))
    );
  });
}

function renderSidebar() {
  clearNode(refs.navContainer);
  const hasReport = Boolean(state.report);
  const items = [
    { id: "overview", label: "Visao Executiva", ic: "overview", count: hasReport ? state.report.score.grade : null },
    { id: "findings", label: "Vulnerabilidades", ic: "shield", count: hasReport ? state.report.findings.length : null },
    { id: "explorer", label: "Explorador de Codigo", ic: "code", count: hasReport ? state.report.filesIndex.length : null },
    { id: "architecture", label: "Arquitetura & Clones", ic: "layers", count: hasReport ? state.report.duplicates.length : null },
    { id: "dependencies", label: "Supply-Chain & OSV", ic: "package", count: hasReport ? state.report.packages.length : null },
  ];

  for (const item of items) {
    const btn = el(
      "button",
      {
        type: "button",
        className: `nav-btn${state.activeNav === item.id ? " active" : ""}`,
        disabled: !hasReport && item.id !== "overview",
        onClick: () => {
          state.activeNav = item.id;
          renderAll();
        },
      },
      el("span", { className: "nav-btn-left" }, icon(item.ic, 15), item.label),
      item.count !== null ? el("span", { className: "nav-pill" }, String(item.count)) : null
    );
    refs.navContainer.appendChild(btn);
  }

  clearNode(refs.historyList);
  for (const h of state.history) {
    refs.historyList.appendChild(
      el(
        "button",
        {
          type: "button",
          className: `history-item${state.report?.scanId === h.scanId ? " active" : ""}`,
          onClick: async () => {
            try {
              state.report = await fetchCachedReport(h.scanId);
              state.selectedFindingId = state.report.findings[0]?.id || null;
              renderAll();
            } catch (err) {
              setAlert(err instanceof Error ? err.message : "Sessao expirada.");
            }
          },
        },
        el("span", { className: "history-name" }, h.targetName),
        el("span", { className: "history-grade" }, `${h.score} ${h.grade}`)
      )
    );
  }
}

function renderStage() {
  refs.exportGroup.classList.toggle("hidden", !state.report);

  if (!state.report) {
    renderLaunchpad(refs.stage, {
      onRunDemo: () => { setMode("demo"); void triggerScan(); },
      onRunSelf: () => { setMode("self"); void triggerScan(); },
      onFocusMode: (m) => { setMode(m); refs.omniboxInput.focus(); },
      onOpenPalette: openPalette,
      onOpenAi: openAiModal,
    });
    return;
  }

  if (state.activeNav === "overview") {
    renderOverviewDashboard(refs.stage, state.report, state.simulatedFixed, {
      onJumpSeverity: (sev) => {
        state.severityFilter = sev;
        state.activeNav = "findings";
        renderAll();
      },
      onToggleSimulate: (id) => {
        if (state.simulatedFixed.has(id)) state.simulatedFixed.delete(id);
        else state.simulatedFixed.add(id);
        renderStage();
      },
      onOpenFile: (file) => {
        state.explorer.selectedFile = file;
        state.explorer.highlightLine = null;
        state.activeNav = "explorer";
        renderAll();
      },
    });
    return;
  }

  if (state.activeNav === "findings") {
    const filtered = getFilteredFindings();
    if (!filtered.some((f) => f.id === state.selectedFindingId)) {
      state.selectedFindingId = filtered[0]?.id || null;
    }

    renderFindingsWorkbench(refs.stage, filtered, state, {
      onSearch: (val) => { state.searchQuery = val; renderStage(); },
      onSetSeverity: (sev) => { state.severityFilter = sev; renderStage(); },
      onSetCategory: (cat) => { state.categoryFilter = cat; renderStage(); },
      onSetGroupBy: (grp) => { state.groupBy = grp; renderStage(); },
      onSetDiffMode: (m) => { state.diffMode = m; renderStage(); },
      onSelectFinding: (id) => { state.selectedFindingId = id; renderStage(); },
      onChangeTriage: (id, status) => {
        saveTriageStatus(id, status);
        state.triageMap = loadTriageMap();
        if (status === "mitigated") state.simulatedFixed.add(id);
        else state.simulatedFixed.delete(id);
        showToast("Status de triagem atualizado.");
        renderStage();
      },
      onOpenInExplorer: (file, line) => {
        state.explorer.selectedFile = file;
        state.explorer.highlightLine = line;
        state.activeNav = "explorer";
        renderAll();
      },
      onRequestAi: async (findingId) => {
        try {
          const res = await requestRemediationApi(state.report.scanId, findingId, loadAiConfig() || undefined);
          state.remediationCache.set(findingId, res);
          showToast(res.source === "ai" ? `Patch sintetizado via ${res.model}.` : "Patch de referencia gerado.");
        } catch (err) {
          setAlert(err instanceof Error ? err.message : "Falha na geracao do patch.");
        }
        renderStage();
      },
    });
    return;
  }

  if (state.activeNav === "explorer") {
    void renderCodeExplorerView(refs.stage, state.report, state.explorer, {
      onFilterTree: (val) => { state.explorer.fileFilter = val; renderStage(); },
      onSelectFile: (file) => { state.explorer.selectedFile = file; state.explorer.highlightLine = null; renderStage(); },
      onJumpFinding: (findingId) => {
        state.selectedFindingId = findingId;
        state.severityFilter = "all";
        state.categoryFilter = "all";
        state.activeNav = "findings";
        renderAll();
      },
    });
    return;
  }

  if (state.activeNav === "architecture") {
    renderArchitectureView(refs.stage, state.report, (file) => {
      state.explorer.selectedFile = file;
      state.activeNav = "explorer";
      renderAll();
    });
    return;
  }

  renderDependenciesView(refs.stage, state.report, state.depFilter, (flt) => {
    state.depFilter = flt;
    renderStage();
  });
}

function renderAll() {
  renderSidebar();
  renderStage();
}

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-mode") === mode);
  });

  refs.omniboxInput.disabled = mode === "demo" || mode === "self";
  if (mode === "github") {
    refs.omniboxTag.textContent = "GITHUB";
    refs.omniboxInput.value = "";
    refs.omniboxInput.placeholder = "https://github.com/usuario/repositorio";
  } else if (mode === "demo") {
    refs.omniboxTag.textContent = "SANDBOX";
    refs.omniboxInput.value = "examples/vulnerable-target";
  } else if (mode === "self") {
    refs.omniboxTag.textContent = "SELF";
    refs.omniboxInput.value = state.meta?.selfPath || ".";
  } else {
    refs.omniboxTag.textContent = "LOCAL";
    refs.omniboxInput.value = state.meta?.cwd || "";
    refs.omniboxInput.placeholder = "Caminho absoluto ou relativo do projeto";
  }
}

async function triggerScan() {
  setAlert("");
  refs.runBtn.disabled = true;
  refs.progressLine.classList.remove("hidden");

  try {
    const report = await runScanApi({
      mode: state.mode,
      offline: refs.offlineCheck.checked,
      targetPath: state.mode === "local" ? refs.omniboxInput.value : undefined,
      githubUrl: state.mode === "github" ? refs.omniboxInput.value : undefined,
    });

    state.report = report;
    state.selectedFindingId = report.findings[0]?.id || null;
    state.explorer.selectedFile = report.filesIndex[0]?.file || null;
    state.simulatedFixed.clear();
    state.remediationCache.clear();
    state.history = await fetchHistory();
    showToast(`Analise concluida: ${report.score.overall}/100 (${report.score.grade})`);
    renderAll();
  } catch (err) {
    setAlert(err instanceof Error ? err.message : "Erro ao processar varredura.");
  } finally {
    refs.runBtn.disabled = false;
    refs.progressLine.classList.add("hidden");
  }
}

function openAiModal() {
  const cfg = loadAiConfig();
  document.getElementById("ai-provider").value = cfg?.provider || "none";
  document.getElementById("ai-model").value = cfg?.model || "";
  document.getElementById("ai-baseurl").value = cfg?.baseUrl || "";
  document.getElementById("ai-apikey").value = cfg?.apiKey || "";
  refs.aiModal.classList.remove("hidden");
}

function buildPaletteActions() {
  const base = [
    { label: "Executar Sandbox Vulneravel (Demo)", hint: "Scan", run: () => { setMode("demo"); void triggerScan(); } },
    { label: "Executar Auto-Auditoria do Hexward (100/100)", hint: "Scan", run: () => { setMode("self"); void triggerScan(); } },
    { label: "Alternar Tema Escuro / Claro", hint: "UI", run: () => applyTheme(state.theme === "dark" ? "light" : "dark") },
    { label: "Configurar Provedor de IA (Ollama / OpenAI / Gemini)", hint: "LLM", run: openAiModal },
  ];

  if (state.report) {
    base.push(
      { label: "Ir para Visao Executiva", hint: "View", run: () => { state.activeNav = "overview"; renderAll(); } },
      { label: "Ir para Inspetor de Vulnerabilidades", hint: "View", run: () => { state.activeNav = "findings"; renderAll(); } },
      { label: "Ir para Explorador de Codigo", hint: "View", run: () => { state.activeNav = "explorer"; renderAll(); } },
      { label: "Exportar Relatorio SARIF 2.1.0", hint: "SARIF", run: () => { window.location.href = `/api/export/${state.report.scanId}?format=sarif`; } }
    );
    for (const f of state.report.filesIndex) {
      base.push({
        label: `Abrir arquivo: ${f.file}`,
        hint: `${f.lines}L`,
        run: () => { state.explorer.selectedFile = f.file; state.activeNav = "explorer"; renderAll(); },
      });
    }
  }
  return base;
}

function openPalette() {
  refs.paletteInput.value = "";
  refs.paletteModal.classList.remove("hidden");
  renderCommandPalette(refs.paletteList, "", buildPaletteActions(), () => refs.paletteModal.classList.add("hidden"));
  refs.paletteInput.focus();
}

function bindGlobalListeners() {
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.getAttribute("data-mode") || "local"));
  });

  refs.scanForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void triggerScan();
  });

  document.querySelectorAll("[data-export]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.report) return;
      const fmt = btn.getAttribute("data-export") || "json";
      window.location.href = `/api/export/${encodeURIComponent(state.report.scanId)}?format=${encodeURIComponent(fmt)}`;
    });
  });

  document.getElementById("btn-theme-toggle")?.addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  });
  document.getElementById("btn-ai-settings")?.addEventListener("click", openAiModal);
  document.getElementById("btn-palette-trigger")?.addEventListener("click", openPalette);
  document.getElementById("btn-ai-close")?.addEventListener("click", () => refs.aiModal.classList.add("hidden"));

  refs.aiForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    saveAiConfig({
      provider: document.getElementById("ai-provider").value,
      model: document.getElementById("ai-model").value.trim(),
      baseUrl: document.getElementById("ai-baseurl").value.trim() || undefined,
      apiKey: document.getElementById("ai-apikey").value.trim() || undefined,
    });
    refs.aiModal.classList.add("hidden");
    showToast("Configuracao de IA salva nesta sessao.");
  });

  refs.paletteInput.addEventListener("input", () => {
    renderCommandPalette(refs.paletteList, refs.paletteInput.value, buildPaletteActions(), () => refs.paletteModal.classList.add("hidden"));
  });

  refs.paletteModal.addEventListener("click", (ev) => {
    if (ev.target === refs.paletteModal) refs.paletteModal.classList.add("hidden");
  });

  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      openPalette();
      return;
    }
    if (ev.key === "Escape") {
      refs.aiModal.classList.add("hidden");
      refs.paletteModal.classList.add("hidden");
    }
  });
}

async function bootstrap() {
  applyTheme(state.theme);
  refs.brandLogoSlot.appendChild(icon("hexLogo", 22));
  bindGlobalListeners();

  try {
    state.meta = await fetchServerMeta();
    state.history = await fetchHistory();
    document.getElementById("brand-version").textContent = `v${state.meta.version}`;
    if (state.meta.ollamaModels?.length) {
      document.getElementById("ollama-hint").textContent = `Ollama ativo: ${state.meta.ollamaModels.join(", ")}`;
    }
  } catch {
    // Continua em modo padrao caso offline
  }

  setMode("local");
  renderAll();
}

void bootstrap();
