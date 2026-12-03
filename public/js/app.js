import { fetchServerMeta, loadAiConfig, requestRemediationApi, runScanApi, saveAiConfig } from "./api.js";
import { renderFindingDetail } from "./render-detail.js";
import {
  renderDuplicatesTable,
  renderFindingsList,
  renderHotspotsTable,
  renderSummaryStrip,
  renderVulnerabilitiesTable,
} from "./render-list.js";

const state = {
  mode: "local",
  meta: null,
  report: null,
  activeView: "findings",
  severityFilter: "all",
  categoryFilter: "all",
  searchQuery: "",
  selectedFindingId: null,
  remediationCache: new Map(),
};

const dom = {
  scanForm: document.getElementById("scan-form"),
  scanPrefix: document.getElementById("scan-prefix"),
  scanInput: document.getElementById("scan-target-input"),
  offlineCheck: document.getElementById("scan-offline-check"),
  runBtn: document.getElementById("btn-run-scan"),
  banner: document.getElementById("status-banner"),
  emptyState: document.getElementById("empty-state"),
  workspace: document.getElementById("report-workspace"),
  summaryStrip: document.getElementById("summary-strip"),
  findingsLayout: document.getElementById("findings-layout"),
  tableLayout: document.getElementById("table-layout"),
  findingsList: document.getElementById("findings-list"),
  findingDetail: document.getElementById("finding-detail"),
  filterSearch: document.getElementById("filter-search"),
  filterCategory: document.getElementById("filter-category"),
  aiModal: document.getElementById("ai-modal"),
  aiForm: document.getElementById("ai-config-form"),
};

function showError(msg) {
  if (!msg) {
    dom.banner.classList.add("hidden");
    dom.banner.textContent = "";
    return;
  }
  dom.banner.textContent = msg;
  dom.banner.classList.remove("hidden");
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
      (f.cwe && f.cwe.toLowerCase().includes(q))
    );
  });
}

function syncView() {
  if (!state.report) return;

  dom.emptyState.classList.add("hidden");
  dom.workspace.classList.remove("hidden");

  document.getElementById("count-findings").textContent = String(state.report.findings.length);
  document.getElementById("count-hotspots").textContent = String(state.report.hotspots.length);
  document.getElementById("count-duplicates").textContent = String(state.report.duplicates.length);
  document.getElementById("count-vulns").textContent = String(state.report.vulnerabilities.length);

  renderSummaryStrip(dom.summaryStrip, state.report, state.severityFilter, (sev) => {
    state.severityFilter = sev;
    state.activeView = "findings";
    updateSubviewTabs();
    syncView();
  });

  if (state.activeView !== "findings") {
    dom.findingsLayout.classList.add("hidden");
    dom.tableLayout.classList.remove("hidden");
    if (state.activeView === "hotspots") renderHotspotsTable(dom.tableLayout, state.report.hotspots);
    else if (state.activeView === "duplicates") renderDuplicatesTable(dom.tableLayout, state.report.duplicates);
    else renderVulnerabilitiesTable(dom.tableLayout, state.report.vulnerabilities);
    return;
  }

  dom.findingsLayout.classList.remove("hidden");
  dom.tableLayout.classList.add("hidden");

  const filtered = getFilteredFindings();
  if (!filtered.some((f) => f.id === state.selectedFindingId)) {
    state.selectedFindingId = filtered[0]?.id || null;
  }

  renderFindingsList(dom.findingsList, filtered, state.selectedFindingId, (id) => {
    state.selectedFindingId = id;
    syncView();
  });

  const activeFinding = filtered.find((f) => f.id === state.selectedFindingId) || null;
  renderFindingDetail(dom.findingDetail, activeFinding, state.remediationCache, handleAiRemediation);
}

function setScanMode(mode) {
  state.mode = mode;
  document.querySelectorAll(".mode-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-mode") === mode);
  });

  dom.scanInput.disabled = mode === "demo" || mode === "self";
  if (mode === "github") {
    dom.scanPrefix.textContent = "GIT";
    dom.scanInput.value = "";
    dom.scanInput.placeholder = "https://github.com/usuario/repositorio";
  } else if (mode === "demo") {
    dom.scanPrefix.textContent = "DEMO";
    dom.scanInput.value = "examples/vulnerable-target (sandbox embutido)";
  } else if (mode === "self") {
    dom.scanPrefix.textContent = "SELF";
    dom.scanInput.value = state.meta?.selfPath || ".";
  } else {
    dom.scanPrefix.textContent = "PATH";
    dom.scanInput.value = state.meta?.cwd || "";
    dom.scanInput.placeholder = "Caminho da pasta local";
  }
}

async function executeScan() {
  showError("");
  dom.runBtn.disabled = true;
  dom.runBtn.textContent = "Analisando...";

  try {
    const payload = {
      mode: state.mode,
      offline: dom.offlineCheck.checked,
      targetPath: state.mode === "local" ? dom.scanInput.value : undefined,
      githubUrl: state.mode === "github" ? dom.scanInput.value : undefined,
    };

    const report = await runScanApi(payload);
    state.report = report;
    state.severityFilter = "all";
    state.selectedFindingId = report.findings[0]?.id || null;
    state.remediationCache.clear();
    syncView();
  } catch (err) {
    showError(err instanceof Error ? err.message : "Erro inesperado na analise.");
  } finally {
    dom.runBtn.disabled = false;
    dom.runBtn.textContent = "Executar Analise";
  }
}

async function handleAiRemediation(findingId) {
  if (!state.report) return;
  try {
    const cfg = loadAiConfig();
    const res = await requestRemediationApi(state.report.scanId, findingId, cfg || undefined);
    state.remediationCache.set(findingId, res);
    syncView();
  } catch (err) {
    showError(err instanceof Error ? err.message : "Falha ao solicitar patch.");
    syncView();
  }
}

function updateSubviewTabs() {
  document.querySelectorAll(".subview-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.getAttribute("data-view") === state.activeView);
  });
}

function bindKeyboardShortcuts() {
  document.addEventListener("keydown", (ev) => {
    const tag = document.activeElement?.tagName;
    if (ev.key === "Escape") {
      dom.aiModal.classList.add("hidden");
      return;
    }
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    if (ev.key === "/") {
      ev.preventDefault();
      dom.filterSearch?.focus();
    } else if ((ev.key === "j" || ev.key === "k") && state.report && state.activeView === "findings") {
      const list = getFilteredFindings();
      if (!list.length) return;
      const idx = list.findIndex((f) => f.id === state.selectedFindingId);
      const next = ev.key === "j" ? Math.min(list.length - 1, idx + 1) : Math.max(0, idx - 1);
      state.selectedFindingId = list[next].id;
      syncView();
    }
  });
}

function bindEvents() {
  document.querySelectorAll(".mode-tab").forEach((btn) => {
    btn.addEventListener("click", () => setScanMode(btn.getAttribute("data-mode") || "local"));
  });

  document.querySelectorAll(".subview-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.activeView = tab.getAttribute("data-view") || "findings";
      updateSubviewTabs();
      syncView();
    });
  });

  document.querySelectorAll("[data-export]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.report) return;
      const fmt = btn.getAttribute("data-export") || "json";
      window.location.href = `/api/export/${encodeURIComponent(state.report.scanId)}?format=${encodeURIComponent(fmt)}`;
    });
  });

  dom.scanForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void executeScan();
  });

  document.getElementById("btn-quick-demo")?.addEventListener("click", () => {
    setScanMode("demo");
    void executeScan();
  });

  document.getElementById("btn-quick-self")?.addEventListener("click", () => {
    setScanMode("self");
    void executeScan();
  });

  dom.filterSearch.addEventListener("input", () => {
    state.searchQuery = dom.filterSearch.value;
    syncView();
  });

  dom.filterCategory.addEventListener("change", () => {
    state.categoryFilter = dom.filterCategory.value;
    syncView();
  });

  document.getElementById("btn-open-ai")?.addEventListener("click", () => {
    const saved = loadAiConfig();
    document.getElementById("ai-provider").value = saved?.provider || "none";
    document.getElementById("ai-model").value = saved?.model || "";
    document.getElementById("ai-baseurl").value = saved?.baseUrl || "";
    document.getElementById("ai-apikey").value = saved?.apiKey || "";
    dom.aiModal.classList.remove("hidden");
  });

  const closeAi = () => dom.aiModal.classList.add("hidden");
  document.getElementById("btn-close-ai")?.addEventListener("click", closeAi);
  document.getElementById("btn-cancel-ai")?.addEventListener("click", closeAi);

  dom.aiForm.addEventListener("submit", (ev) => {
    ev.preventDefault();
    saveAiConfig({
      provider: document.getElementById("ai-provider").value,
      model: document.getElementById("ai-model").value.trim(),
      baseUrl: document.getElementById("ai-baseurl").value.trim() || undefined,
      apiKey: document.getElementById("ai-apikey").value.trim() || undefined,
    });
    closeAi();
  });

  bindKeyboardShortcuts();
}

async function init() {
  bindEvents();
  try {
    state.meta = await fetchServerMeta();
    document.getElementById("meta-version").textContent = `v${state.meta.version}`;
    if (state.meta.ollamaModels?.length) {
      document.getElementById("ollama-detected-hint").textContent =
        `Modelos Ollama detectados localmente: ${state.meta.ollamaModels.join(", ")}`;
    }
    setScanMode("local");
  } catch {
    setScanMode("local");
  }
}

void init();
