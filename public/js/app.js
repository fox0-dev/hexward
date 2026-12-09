import {
  fetchCachedReport, fetchHistory, fetchServerMeta, loadAiConfig,
  loadLangMode, loadTheme, requestRemediationApi, runScanApi,
  saveLangMode, saveTheme,
} from "./api.js";
import { clearNode, showToast } from "./dom.js";
import {
  bindAiModalInteractiveControls, handleAiConfigSubmit, handleAiPingClick,
  openAiConfigModal, openFolderPickerModal, refreshAiHeaderBadge, renderThemeStudioModal,
} from "./folder-modal.js";
import { populateGlossaryModal, startScanTelemetry } from "./onboarding.js";
import { createPaletteActions, renderCommandPalette, renderFloatingDock } from "./palette.js";
import {
  connectSentinelStream, executeDiskPatch, executePreCommitInstall,
  executeRollback, stopSentinelStream, syncSentinelIndicator, triggerReportDownload,
} from "./sentinel-client.js";
import { renderArchitectureView, renderDependenciesView } from "./view-arch-deps.js";
import { renderCodeExplorerView } from "./view-explorer.js";
import { renderUnifiedWorkbench } from "./view-unified.js";
import { renderWelcomePresentation } from "./view-welcome.js";
import { createBrandWordmark } from "./wordmark.js";

const state = {
  theme: loadTheme(),
  langMode: loadLangMode(),
  mode: "local",
  targetInput: "",
  offline: false,
  sentinelEnabled: true,
  sentinelSource: null,
  meta: null,
  report: null,
  initialSessionScore: null,
  scrubberIdx: null,
  history: [],
  activeNav: "overview",
  severityFilter: "all",
  categoryFilter: "all",
  depFilter: "all",
  searchQuery: "",
  selectedFindingId: null,
  simulatedFixed: new Set(),
  remediationCache: new Map(),
  aiWarnings: new Map(),
  hasAiConfigured: Boolean(loadAiConfig()),
  explorer: { selectedFile: null, fileFilter: "", highlightLine: null },
};

const refs = {
  brandLogoSlot: document.getElementById("brand-logo-slot"),
  sentinelBtn: document.getElementById("btn-sentinel-toggle"),
  sentinelLabel: document.getElementById("sentinel-label"),
  langSimpleBtn: document.getElementById("btn-lang-simple"),
  langEngBtn: document.getElementById("btn-lang-eng"),
  activeProjectBar: document.getElementById("active-project-bar"),
  activeProjectLabel: document.getElementById("active-project-label"),
  headerAiLabel: document.getElementById("header-ai-label"),
  progressLine: document.getElementById("scan-progress"),
  telemetryBar: document.getElementById("scan-telemetry"),
  alertStrip: document.getElementById("alert-strip"),
  guideSlot: document.getElementById("context-guide-slot"),
  stage: document.getElementById("workspace-stage"),
  floatingDock: document.getElementById("floating-dock"),
  folderModal: document.getElementById("folder-modal"),
  folderBody: document.getElementById("folder-picker-body"),
  glossaryModal: document.getElementById("glossary-modal"),
  glossaryList: document.getElementById("glossary-list"),
  themeModal: document.getElementById("theme-modal"),
  themeGrid: document.getElementById("theme-studio-grid"),
  headerThemeOrb: document.getElementById("header-theme-orb"),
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
  if (refs.headerThemeOrb) {
    refs.headerThemeOrb.className = `theme-dot-mini theme-orb t-${theme}`;
  }
}

function openThemeStudio() {
  renderThemeStudioModal(refs.themeModal, refs.themeGrid, state.theme, (chosen) => {
    applyTheme(chosen);
    if (!state.report) renderStage();
  });
}

function applyLangMode(nextMode) {
  state.langMode = nextMode === "engineer" ? "engineer" : "simple";
  saveLangMode(state.langMode);
  refs.langSimpleBtn?.classList.toggle("active", state.langMode === "simple");
  refs.langEngBtn?.classList.toggle("active", state.langMode === "engineer");
  syncSentinelIndicator(state, refs);
  renderAll();
}

function setAlert(msg) {
  refs.alertStrip.classList.toggle("hidden", !msg);
  refs.alertStrip.textContent = msg || "";
}

function resetToHome() {
  stopSentinelStream(state);
  state.report = null;
  state.initialSessionScore = null;
  state.scrubberIdx = null;
  state.activeNav = "overview";
  setAlert("");
  renderAll();
}

function openFolderPicker() {
  const startPath = state.targetInput && !state.targetInput.startsWith("https://")
    ? state.targetInput
    : state.meta?.cwd || "";
  void openFolderPickerModal(refs.folderModal, refs.folderBody, startPath, {
    onPickAndScan: (chosenPath) => {
      state.mode = "local";
      state.targetInput = chosenPath;
      void triggerScan();
    },
  });
}

async function loadHistorySession(scanId) {
  try {
    state.report = await fetchCachedReport(scanId);
    state.initialSessionScore = state.report.score.overall;
    state.scrubberIdx = null;
    state.selectedFindingId = null;
    state.explorer.selectedFile = state.report.filesIndex[0]?.file || null;
    state.activeNav = "overview";
    connectSentinelStream(state, refs, renderAll);
    renderAll();
  } catch (err) {
    setAlert(err instanceof Error ? err.message : "Sessão expirada.");
  }
}

function renderHeaderState() {
  const hasReport = Boolean(state.report);
  refs.backIntroBtn?.classList.toggle("hidden", !hasReport);
  refs.activeProjectBar?.classList.toggle("hidden", !hasReport);
  if (hasReport && refs.activeProjectLabel) {
    refs.activeProjectLabel.textContent = `${state.report.targetName} · ${state.report.summary.durationMs}ms`;
  }
  clearNode(refs.guideSlot);
  syncSentinelIndicator(state, refs);
}

function renderStage() {
  renderHeaderState();

  if (!state.report) {
    renderWelcomePresentation(
      refs.stage,
      {
        theme: state.theme,
        langMode: state.langMode,
        mode: state.mode,
        currentInput: state.targetInput,
        history: state.history,
        aiConfig: loadAiConfig(),
        ollamaModels: state.meta?.ollamaModels || [],
      },
      {
        onSetLangMode: applyLangMode,
        onSelectTheme: (t) => { applyTheme(t); renderStage(); },
        onSyncInput: (val) => { state.targetInput = val; },
        onBrowseFolder: openFolderPicker,
        onRunDemo: () => { state.mode = "demo"; void triggerScan(); },
        onRunSelf: () => { state.mode = "self"; void triggerScan(); },
        onRunGithub: (url) => { state.mode = "github"; state.targetInput = url; void triggerScan(); },
        onLoadHistory: (id) => void loadHistorySession(id),
        onOpenAi: () => openAiConfigModal(refs.aiModal),
      }
    );
    return;
  }

  if (state.activeNav === "architecture") {
    renderArchitectureView(
      refs.stage,
      state.report,
      state.langMode,
      (file, line) => {
        state.explorer.selectedFile = file;
        state.explorer.highlightLine = line || null;
        state.activeNav = "explorer";
        renderAll();
      },
      () => { state.activeNav = "overview"; renderAll(); }
    );
    return;
  }

  if (state.activeNav === "dependencies") {
    renderDependenciesView(
      refs.stage,
      state.report,
      state.depFilter,
      (flt) => { state.depFilter = flt; renderStage(); },
      () => { state.activeNav = "overview"; renderAll(); }
    );
    return;
  }

  if (state.activeNav === "explorer") {
    void renderCodeExplorerView(refs.stage, state.report, state.explorer, {
      onBackUnified: () => { state.activeNav = "overview"; renderAll(); },
      onSelectFile: (file) => { state.explorer.selectedFile = file; state.explorer.highlightLine = null; renderStage(); },
      onJumpFinding: (findingId) => {
        state.selectedFindingId = findingId;
        state.severityFilter = "all";
        state.categoryFilter = "all";
        state.activeNav = "overview";
        renderAll();
      },
    });
    return;
  }

  state.hasAiConfigured = Boolean(loadAiConfig());
  renderUnifiedWorkbench(refs.stage, state.report, state, {
    onScrubTime: (idx) => { state.scrubberIdx = idx; },
    onRollbackPatch: () => void executeRollback(state, setAlert, renderAll),
    onNavigate: (nav) => { state.activeNav = nav; renderAll(); },
    onExport: (fmt) => triggerReportDownload(state, fmt),
    onInstallPreCommit: () => void executePreCommitInstall(state, setAlert),
    onApplyDiskPatch: (id, diff) => executeDiskPatch(state, id, diff, setAlert, renderAll),
    onOpenAiConfig: () => openAiConfigModal(refs.aiModal),
    onToggleSimulate: (id) => {
      if (state.simulatedFixed.has(id)) state.simulatedFixed.delete(id);
      else state.simulatedFixed.add(id);
      renderStage();
    },
    onRequestAi: async (findingId) => {
      const cfg = loadAiConfig();
      if (!cfg) {
        state.aiWarnings.set(findingId, {
          isError: true,
          message:
            "Você ainda não adicionou sua IA. Clique em 'Adicionar Minha IA' ao lado para configurar sua chave (ChatGPT, Gemini, Groq) ou ativar o Ollama local — sem isso a geração por IA não funciona.",
        });
        showToast("Adicione sua IA primeiro em 'Configurar IA' para gerar patches com IA.");
        renderStage();
        return;
      }

      try {
        const res = await requestRemediationApi(state.report.scanId, findingId, cfg);
        state.remediationCache.set(findingId, res);
        if (res.aiFallbackReason || res.source !== "ai") {
          refreshAiHeaderBadge(refs.headerAiLabel, "error");
          state.aiWarnings.set(findingId, {
            isError: true,
            message: `Sua IA (${cfg.provider.toUpperCase()}) não funcionou: ${res.aiFallbackReason || "falha de resposta."} Exibindo apenas a correção estática padrão.`,
          });
          showToast("Sua IA não respondeu — verifique o aviso no card.");
        } else {
          refreshAiHeaderBadge(refs.headerAiLabel, "ok");
          state.aiWarnings.delete(findingId);
          showToast(`Patch gerado com sucesso via ${res.model}!`);
        }
      } catch (err) {
        refreshAiHeaderBadge(refs.headerAiLabel, "error");
        const msg = err instanceof Error ? err.message : "Falha na comunicação com a IA.";
        state.aiWarnings.set(findingId, { isError: true, message: `Sua IA não funcionou: ${msg}` });
      }
      renderStage();
    },
    onOpenInExplorer: (file, line) => {
      state.explorer.selectedFile = file;
      state.explorer.highlightLine = line || null;
      state.activeNav = "explorer";
      renderAll();
    },
  });
}

function renderAll() {
  renderFloatingDock(refs.floatingDock, state, {
    onSelectNav: (id) => { state.activeNav = id; renderAll(); },
    onResetHome: resetToHome,
  });
  renderStage();
}

async function triggerScan() {
  setAlert("");
  refs.progressLine.classList.remove("hidden");
  const stopTelemetry = startScanTelemetry(refs.telemetryBar);

  try {
    const report = await runScanApi({
      mode: state.mode,
      offline: state.offline,
      targetPath: state.mode === "local" ? state.targetInput : undefined,
      githubUrl: state.mode === "github" ? state.targetInput : undefined,
    });

    state.report = report;
    state.initialSessionScore = report.score.overall;
    state.scrubberIdx = null;
    state.activeNav = "overview";
    state.selectedFindingId = null;
    state.explorer.selectedFile = report.filesIndex[0]?.file || null;
    state.simulatedFixed.clear();
    state.remediationCache.clear();
    state.history = await fetchHistory();
    connectSentinelStream(state, refs, renderAll);
    showToast(`Análise concluída: ${report.score.overall}/100 (${report.score.grade})`);
    renderAll();
  } catch (err) {
    setAlert(err instanceof Error ? err.message : "Erro ao analisar projeto.");
  } finally {
    stopTelemetry();
    refs.progressLine.classList.add("hidden");
  }
}

function getPaletteHandlers() {
  return createPaletteActions(state, {
    onToggleLang: () => applyLangMode(state.langMode === "simple" ? "engineer" : "simple"),
    onResetHome: resetToHome,
    onBrowseFolder: openFolderPicker,
    onRunDemo: () => { state.mode = "demo"; void triggerScan(); },
    onRunSelf: () => { state.mode = "self"; void triggerScan(); },
    onLoadHistory: (scanId) => void loadHistorySession(scanId),
    onOpenGlossary: () => { populateGlossaryModal(refs.glossaryList); refs.glossaryModal.classList.remove("hidden"); },
    onToggleTheme: openThemeStudio,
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
  refs.backIntroBtn?.addEventListener("click", resetToHome);
  document.getElementById("brand-home-trigger")?.addEventListener("click", resetToHome);
  document.getElementById("btn-new-scan")?.addEventListener("click", resetToHome);
  document.getElementById("btn-folder-close")?.addEventListener("click", () => refs.folderModal.classList.add("hidden"));
  refs.langSimpleBtn?.addEventListener("click", () => applyLangMode("simple"));
  refs.langEngBtn?.addEventListener("click", () => applyLangMode("engineer"));

  refs.sentinelBtn?.addEventListener("click", () => {
    state.sentinelEnabled = !state.sentinelEnabled;
    connectSentinelStream(state, refs, renderAll);
    showToast(state.sentinelEnabled ? "Sentinela em Tempo Real ativada!" : "Sentinela pausada.");
  });

  document.getElementById("btn-header-ai")?.addEventListener("click", () => openAiConfigModal(refs.aiModal));
  document.getElementById("btn-ai-ping")?.addEventListener("click", () => void handleAiPingClick(refs.headerAiLabel));
  document.getElementById("btn-open-glossary")?.addEventListener("click", () => {
    populateGlossaryModal(refs.glossaryList);
    refs.glossaryModal.classList.remove("hidden");
  });
  document.getElementById("btn-glossary-close")?.addEventListener("click", () => refs.glossaryModal.classList.add("hidden"));
  document.getElementById("btn-theme-toggle")?.addEventListener("click", openThemeStudio);
  document.getElementById("btn-theme-close")?.addEventListener("click", () => refs.themeModal?.classList.add("hidden"));
  document.getElementById("btn-palette-trigger")?.addEventListener("click", openPalette);
  document.getElementById("btn-ai-close")?.addEventListener("click", () => refs.aiModal.classList.add("hidden"));
  bindAiModalInteractiveControls();

  refs.aiForm.addEventListener("submit", (ev) =>
    handleAiConfigSubmit(ev, refs.aiModal, refs.headerAiLabel, (health) => {
      state.hasAiConfigured = Boolean(loadAiConfig());
      if (health === "ok") state.aiWarnings.clear();
      renderStage();
    })
  );
  refs.paletteInput.addEventListener("input", () => {
    renderCommandPalette(refs.paletteList, refs.paletteInput.value, getPaletteHandlers(), () => refs.paletteModal.classList.add("hidden"));
  });

  const allModals = [refs.paletteModal, refs.aiModal, refs.glossaryModal, refs.folderModal, refs.themeModal];
  allModals.forEach((modal) => {
    modal?.addEventListener("click", (ev) => { if (ev.target === modal) modal.classList.add("hidden"); });
  });

  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); openPalette(); return; }
    if (ev.key === "Escape") { allModals.forEach((m) => m?.classList.add("hidden")); return; }
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName || "")) return;

    if (ev.key.toLowerCase() === "m") {
      ev.preventDefault();
      applyLangMode(state.langMode === "simple" ? "engineer" : "simple");
      showToast(state.langMode === "simple" ? "Modo: Linguagem Simples" : "Modo: Engenheiro");
      return;
    }
    if (state.report && state.activeNav === "overview" && (ev.key === "j" || ev.key === "k")) {
      const list = state.report.findings;
      if (!list.length) return;
      const curIdx = Math.max(0, list.findIndex((f) => f.id === state.selectedFindingId));
      const nextIdx = ev.key === "j" ? Math.min(list.length - 1, curIdx + 1) : Math.max(0, curIdx - 1);
      state.selectedFindingId = list[nextIdx].id;
      renderStage();
    }
  });
}

async function bootstrap() {
  applyTheme(state.theme);
  refs.langSimpleBtn?.classList.toggle("active", state.langMode === "simple");
  refs.langEngBtn?.classList.toggle("active", state.langMode === "engineer");
  refreshAiHeaderBadge(refs.headerAiLabel);
  refs.brandLogoSlot.appendChild(createBrandWordmark(23));
  bindGlobalListeners();

  try {
    state.meta = await fetchServerMeta();
    state.history = await fetchHistory();
    document.getElementById("brand-version").textContent = `v${state.meta.version}`;
    state.targetInput = state.meta.cwd || "";
    if (state.meta.ollamaModels?.length) {
      document.getElementById("ollama-hint").textContent = `Ollama local detectado: ${state.meta.ollamaModels.join(", ")}`;
    }
  } catch {
    // Continua em modo local
  }

  renderAll();
  if (new URLSearchParams(window.location.search).get("demo") === "1") {
    history.replaceState({}, "", window.location.pathname);
    state.mode = "demo";
    void triggerScan();
  }
}

void bootstrap();
