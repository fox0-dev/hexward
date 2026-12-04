import {
  fetchCachedReport, fetchHistory, fetchServerMeta, loadAiConfig, loadTheme,
  loadTriageMap, requestRemediationApi, runScanApi, saveTheme, saveTriageStatus,
} from "./api.js";
import { clearNode, showToast } from "./dom.js";
import {
  decorateSidebarFooterIcons, handleAiConfigSubmit, openAiConfigModal, openFolderPickerModal, refreshAiHeaderBadge,
} from "./folder-modal.js";
import {
  createContextGuideBar, getTourStepNav, populateGlossaryModal, renderTourDock, startScanTelemetry,
} from "./onboarding.js";
import { createPaletteActions, renderCommandPalette, renderSidebarLists } from "./palette.js";
import { renderArchitectureView, renderDependenciesView } from "./view-arch-deps.js";
import { renderCodeExplorerView } from "./view-explorer.js";
import { renderFindingsWorkbench } from "./view-findings.js";
import { renderLaunchpad, renderOverviewDashboard } from "./view-overview.js";
import { createBrandWordmark } from "./wordmark.js";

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
  hiddenGuides: new Set(),
  tourStep: -1,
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
  browseBtn: document.getElementById("btn-browse-folder"),
  offlineCheck: document.getElementById("offline-check"),
  runBtn: document.getElementById("btn-run-scan"),
  headerAiLabel: document.getElementById("header-ai-label"),
  progressLine: document.getElementById("scan-progress"),
  telemetryBar: document.getElementById("scan-telemetry"),
  alertStrip: document.getElementById("alert-strip"),
  guideSlot: document.getElementById("context-guide-slot"),
  stage: document.getElementById("workspace-stage"),
  tourDock: document.getElementById("tour-dock"),
  exportGroup: document.getElementById("export-actions"),
  folderModal: document.getElementById("folder-modal"),
  folderBody: document.getElementById("folder-picker-body"),
  glossaryModal: document.getElementById("glossary-modal"),
  glossaryList: document.getElementById("glossary-list"),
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
  refs.alertStrip.classList.toggle("hidden", !msg);
  refs.alertStrip.textContent = msg || "";
}

function openGlossary() {
  populateGlossaryModal(refs.glossaryList);
  refs.glossaryModal.classList.remove("hidden");
}

function openFolderPicker() {
  const startPath = state.mode === "local" && refs.omniboxInput.value ? refs.omniboxInput.value : state.meta?.cwd || "";
  void openFolderPickerModal(refs.folderModal, refs.folderBody, startPath, {
    onPickAndScan: (chosenPath) => {
      setMode("local", true);
      refs.omniboxInput.value = chosenPath;
      void triggerScan();
    },
  });
}

async function startInteractiveTour() {
  if (!state.report) {
    setMode("demo", true);
    await triggerScan();
  }
  if (!state.report) return;
  state.tourStep = 0;
  state.activeNav = getTourStepNav(0);
  renderAll();
}

async function previewAiPatchNow() {
  if (!state.report || !state.report.findings.length) {
    setMode("demo", true);
    await triggerScan();
  }
  if (!state.report || !state.report.findings.length) return;
  const withPatch = state.report.findings.find((f) => Boolean(f.suggestedPatch)) || state.report.findings[0];
  state.selectedFindingId = withPatch.id;
  state.severityFilter = "all";
  state.categoryFilter = "all";
  state.activeNav = "findings";
  renderAll();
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

function renderGuideAndTour() {
  clearNode(refs.guideSlot);
  if (state.report) {
    const bar = createContextGuideBar(state.activeNav, state.hiddenGuides, {
      onStartTour: () => void startInteractiveTour(),
      onOpenGlossary: openGlossary,
      onDismiss: (v) => { state.hiddenGuides.add(v); renderGuideAndTour(); },
    });
    if (bar) refs.guideSlot.appendChild(bar);
  }

  renderTourDock(refs.tourDock, state.tourStep, {
    onStep: (nextIdx, navTarget) => { state.tourStep = nextIdx; state.activeNav = navTarget; renderAll(); },
    onClose: () => { state.tourStep = -1; renderGuideAndTour(); },
  });
}

function renderStage() {
  refs.exportGroup.classList.toggle("hidden", !state.report);
  renderGuideAndTour();

  if (!state.report) {
    renderLaunchpad(
      refs.stage,
      {
        mode: state.mode,
        currentInput: refs.omniboxInput.value,
        aiConfig: loadAiConfig(),
        ollamaModels: state.meta?.ollamaModels || [],
      },
      {
        onSelectMode: (m) => { setMode(m); renderStage(); },
        onSyncInput: (val) => { refs.omniboxInput.value = val; },
        onBrowseFolder: openFolderPicker,
        onTriggerScan: () => void triggerScan(),
        onStartTour: () => void startInteractiveTour(),
        onRunDemo: () => { setMode("demo", true); void triggerScan(); },
        onOpenGlossary: openGlossary,
        onOpenAi: () => openAiConfigModal(refs.aiModal),
        onPreviewAiPatch: () => void previewAiPatchNow(),
      }
    );
    return;
  }

  if (state.activeNav === "overview") {
    renderOverviewDashboard(refs.stage, state.report, state.simulatedFixed, {
      onJumpSeverity: (sev) => { state.severityFilter = sev; state.activeNav = "findings"; renderAll(); },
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
      onOpenAi: () => openAiConfigModal(refs.aiModal),
      onChangeTriage: (id, status) => {
        saveTriageStatus(id, status);
        state.triageMap = loadTriageMap();
        if (status === "mitigated") state.simulatedFixed.add(id);
        else state.simulatedFixed.delete(id);
        showToast("Status atualizado.");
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
          showToast(res.source === "ai" ? `Código corrigido via ${res.model}!` : "Patch Antes/Depois gerado!");
        } catch (err) {
          setAlert(err instanceof Error ? err.message : "Falha na geração do patch.");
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

  renderDependenciesView(refs.stage, state.report, state.depFilter, (flt) => { state.depFilter = flt; renderStage(); });
}

function renderAll() {
  renderSidebarLists(refs.navContainer, refs.historyList, state, {
    onSelectNav: (id) => { state.activeNav = id; renderAll(); },
    onLoadHistory: async (scanId) => {
      try {
        state.report = await fetchCachedReport(scanId);
        state.selectedFindingId = state.report.findings[0]?.id || null;
        state.explorer.selectedFile = state.report.filesIndex[0]?.file || null;
        renderAll();
      } catch (err) {
        setAlert(err instanceof Error ? err.message : "Sessão expirada.");
      }
    },
  });
  renderStage();
}

function setMode(mode, skipRender = false) {
  state.mode = mode;
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-mode") === mode);
  });

  refs.omniboxInput.disabled = mode === "demo" || mode === "self";
  refs.browseBtn?.classList.toggle("hidden", mode !== "local");

  if (mode === "github") {
    refs.omniboxTag.textContent = "GITHUB";
    refs.omniboxInput.value = "";
    refs.omniboxInput.placeholder = "https://github.com/usuario/repositorio";
  } else if (mode === "demo") {
    refs.omniboxTag.textContent = "DEMO";
    refs.omniboxInput.value = "examples/vulnerable-target";
  } else if (mode === "self") {
    refs.omniboxTag.textContent = "SELF";
    refs.omniboxInput.value = state.meta?.selfPath || ".";
  } else {
    refs.omniboxTag.textContent = "PASTA";
    refs.omniboxInput.value = state.meta?.cwd || "";
    refs.omniboxInput.placeholder = "Escolha uma pasta ou digite o caminho";
  }
  if (!skipRender && !state.report) renderStage();
}

async function triggerScan() {
  setAlert("");
  refs.runBtn.disabled = true;
  refs.progressLine.classList.remove("hidden");
  const stopTelemetry = startScanTelemetry(refs.telemetryBar);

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
    showToast(`Análise concluída: ${report.score.overall}/100 (${report.score.grade})`);
    renderAll();
  } catch (err) {
    setAlert(err instanceof Error ? err.message : "Erro ao analisar projeto.");
  } finally {
    stopTelemetry();
    refs.runBtn.disabled = false;
    refs.progressLine.classList.add("hidden");
  }
}

function getPaletteHandlers() {
  return createPaletteActions(state, {
    onBrowseFolder: openFolderPicker,
    onStartTour: () => void startInteractiveTour(),
    onRunDemo: () => { setMode("demo", true); void triggerScan(); },
    onRunSelf: () => { setMode("self", true); void triggerScan(); },
    onOpenGlossary: openGlossary,
    onToggleTheme: () => applyTheme(state.theme === "dark" ? "light" : "dark"),
    onOpenAi: () => openAiConfigModal(refs.aiModal),
    onSelectNav: (id) => { state.activeNav = id; renderAll(); },
    onOpenFile: (file) => { state.explorer.selectedFile = file; state.activeNav = "explorer"; renderAll(); },
  });
}

function openPalette() {
  refs.paletteInput.value = "";
  refs.paletteModal.classList.remove("hidden");
  renderCommandPalette(refs.paletteList, "", getPaletteHandlers(), () => refs.paletteModal.classList.add("hidden"));
  refs.paletteInput.focus();
}

function bindGlobalListeners() {
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.getAttribute("data-mode") || "local"));
  });

  document.getElementById("brand-home-trigger")?.addEventListener("click", () => {
    state.report = null;
    state.tourStep = -1;
    state.activeNav = "overview";
    renderAll();
  });

  refs.scanForm.addEventListener("submit", (ev) => { ev.preventDefault(); void triggerScan(); });
  refs.browseBtn?.addEventListener("click", openFolderPicker);
  document.getElementById("btn-folder-close")?.addEventListener("click", () => refs.folderModal.classList.add("hidden"));

  document.querySelectorAll("[data-export]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.report) return;
      const fmt = btn.getAttribute("data-export") || "json";
      window.location.href = `/api/export/${encodeURIComponent(state.report.scanId)}?format=${encodeURIComponent(fmt)}`;
    });
  });

  document.getElementById("btn-start-tour")?.addEventListener("click", () => void startInteractiveTour());
  document.getElementById("btn-header-tour")?.addEventListener("click", () => void startInteractiveTour());
  document.getElementById("btn-header-ai")?.addEventListener("click", () => openAiConfigModal(refs.aiModal));
  document.getElementById("btn-open-glossary")?.addEventListener("click", openGlossary);
  document.getElementById("btn-glossary-close")?.addEventListener("click", () => refs.glossaryModal.classList.add("hidden"));
  document.getElementById("btn-theme-toggle")?.addEventListener("click", () => applyTheme(state.theme === "dark" ? "light" : "dark"));
  document.getElementById("btn-ai-settings")?.addEventListener("click", () => openAiConfigModal(refs.aiModal));
  document.getElementById("btn-palette-trigger")?.addEventListener("click", openPalette);
  document.getElementById("btn-ai-close")?.addEventListener("click", () => refs.aiModal.classList.add("hidden"));

  refs.aiForm.addEventListener("submit", (ev) =>
    handleAiConfigSubmit(ev, refs.aiModal, refs.headerAiLabel, () => { if (!state.report) renderStage(); })
  );

  refs.paletteInput.addEventListener("input", () => {
    renderCommandPalette(refs.paletteList, refs.paletteInput.value, getPaletteHandlers(), () => refs.paletteModal.classList.add("hidden"));
  });

  [refs.paletteModal, refs.aiModal, refs.glossaryModal, refs.folderModal].forEach((modal) => {
    modal?.addEventListener("click", (ev) => { if (ev.target === modal) modal.classList.add("hidden"); });
  });

  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); openPalette(); return; }
    if (ev.key === "Escape") {
      [refs.aiModal, refs.paletteModal, refs.glossaryModal, refs.folderModal].forEach((m) => m?.classList.add("hidden"));
    }
  });
}

async function bootstrap() {
  applyTheme(state.theme);
  refreshAiHeaderBadge(refs.headerAiLabel);
  decorateSidebarFooterIcons();
  refs.brandLogoSlot.appendChild(createBrandWordmark(23));
  bindGlobalListeners();

  try {
    state.meta = await fetchServerMeta();
    state.history = await fetchHistory();
    document.getElementById("brand-version").textContent = `v${state.meta.version}`;
    if (state.meta.ollamaModels?.length) {
      document.getElementById("ollama-hint").textContent = `Ollama local detectado: ${state.meta.ollamaModels.join(", ")}`;
    }
  } catch {
    // Segue em modo local
  }

  setMode("local", true);
  renderAll();
  if (new URLSearchParams(window.location.search).get("demo") === "1") {
    history.replaceState({}, "", window.location.pathname);
    void startInteractiveTour();
  }
}

void bootstrap();
