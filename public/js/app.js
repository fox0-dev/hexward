import { fetchServerMeta, installPreCommitApi, runScanApi } from "./api.js";
import { $, clearNode, copyText, el, toast } from "./dom.js";
import { closeDrawer, openDrawer, runDrawerAiRemediation } from "./drawer.js";
import { hydrateStaticIcons, icon } from "./icons.js";
import {
  applyConfirmedFix,
  applyConfirmedIgnore,
  closeModal,
  confirmFix,
  confirmIgnore,
  openFileViewerModal,
  openSettings,
  performRollback,
  reopenFinding,
  setLanguageMode,
  setTheme,
  syncSettingsControls,
} from "./modals.js";
import { closePalette, openPalette } from "./palette.js";
import { applyPrefsToDom, filteredFindings, ingestScanReport, openFindings, state } from "./state.js";
import { renderHomeScreen } from "./view-home.js";
import { fillFindingsTable, renderFindings, syncSelectionUI, updateLastScan, updateTopbar } from "./views-main.js";
import { renderAll, setView } from "./views-secondary.js";

function setShellMode(isHome) {
  const homeEl = $("#home-screen");
  const appEl = $("#app-shell");
  if (homeEl) homeEl.hidden = !isHome;
  if (appEl) appEl.hidden = isHome;
  if (isHome) {
    closeDrawer();
    document.title = "HexWard — Selecionar projeto";
  }
}

function showHomeScreen() {
  setShellMode(true);
  renderHomeScreen({
    onScan: (payload) => void executeScan(payload),
    onRestore: (rep) => restoreReportSession(rep),
  });
}

function resumeWorkbench() {
  if (!state.report) return;
  setShellMode(false);
  renderAll();
}

function stopSentinel() {
  if (state.sentinelSource) {
    state.sentinelSource.close();
    state.sentinelSource = null;
  }
}

function connectSentinel() {
  stopSentinel();
  updateTopbar();
  if (!state.sentinelEnabled || !state.report || /^https?:\/\//i.test(state.report.targetPath)) return;

  const es = new EventSource(`/api/watch?path=${encodeURIComponent(state.report.targetPath)}`);
  es.addEventListener("change", async (ev) => {
    if (state.scanning || !state.report || !$("#home-screen")?.hidden) return;
    let changedFile = "arquivo";
    try {
      changedFile = JSON.parse(ev.data || "{}").file || "arquivo";
    } catch {
      /* ignora */
    }
    const pill = $("#sentinel-btn");
    pill?.classList.add("is-flash");
    setTimeout(() => pill?.classList.remove("is-flash"), 900);
    try {
      const prev = state.report.score.overall;
      const updated = await runScanApi({ mode: "local", targetPath: state.report.targetPath, offline: state.offline });
      ingestScanReport(updated, true);
      renderAll();
      const diff = updated.score.overall - prev;
      const deltaTxt = diff > 0 ? ` (+${diff} pts)` : diff < 0 ? ` (${diff} pts)` : "";
      toast("Sentinela atualizou o projeto", `${changedFile} salvo · score ${updated.score.overall}/100${deltaTxt}`, "info");
    } catch {
      /* mantém último relatório */
    }
  });
  state.sentinelSource = es;
}

function toggleSentinel() {
  state.sentinelEnabled = !state.sentinelEnabled;
  connectSentinel();
  toast(state.sentinelEnabled ? "Sentinela ativada" : "Sentinela pausada", state.sentinelEnabled ? "Reanalisa automaticamente ao salvar arquivos." : "Monitoramento em tempo real pausado.", "info");
}

function setScanButtonBusy(busy) {
  const btn = $("#scan-btn");
  if (!btn) return;
  btn.disabled = busy;
  clearNode(btn);
  if (busy) {
    btn.append(el("span", { className: "spin" }, icon("loader")), el("span", {}, "Varrendo…"));
  } else {
    btn.append(icon("refresh"), el("span", {}, "Nova varredura"));
  }
}

async function executeScan(payload, silentToast = false) {
  if (state.scanning) return;
  const reqPayload = { ...(payload || state.lastScanPayload), offline: state.offline };
  state.lastScanPayload = reqPayload;
  state.scanning = true;
  document.body.classList.add("scanning");
  setScanButtonBusy(true);
  updateLastScan();

  try {
    const report = await runScanApi(reqPayload);
    ingestScanReport(report, false);
    state.view = "overview";
    setShellMode(false);
    connectSentinel();
    renderAll();
    if (!silentToast) {
      toast("Varredura concluída", `${openFindings().length} apontamentos em ${state.project.duration}`, "ok");
    }
  } catch (err) {
    toast("Falha na varredura", err instanceof Error ? err.message : "Erro ao escanear projeto.", "warn");
  } finally {
    state.scanning = false;
    document.body.classList.remove("scanning");
    setScanButtonBusy(false);
    updateLastScan();
  }
}

function restoreReportSession(report) {
  const isRemote = /^https?:\/\//i.test(report.targetPath || "");
  state.lastScanPayload = isRemote
    ? { mode: "github", githubUrl: report.targetPath }
    : { mode: "local", targetPath: report.targetPath };
  ingestScanReport(report, false);
  state.view = "overview";
  setShellMode(false);
  connectSentinel();
  renderAll();
}

function reviewCritical() {
  setShellMode(false);
  state.statusFilter = "open";
  state.severityFilter = new Set(["critical"]);
  state.category = "all";
  state.search = "";
  setView("findings");
}

function showAllFindings() {
  setShellMode(false);
  state.statusFilter = "open";
  state.severityFilter = new Set();
  state.category = "all";
  state.search = "";
  setView("findings");
}

function exportReport(format) {
  if (!state.report) return;
  const qs = new URLSearchParams({
    format: format === "markdown" ? "md" : format,
    lang: state.engineer ? "engineer" : "simple",
  });
  if (typeof state.initialSessionScore === "number") {
    qs.set("initialScore", String(state.initialSessionScore));
  }
  window.location.href = `/api/export/${encodeURIComponent(state.report.scanId)}?${qs.toString()}`;
  toast("Download iniciado", `${state.project.name} · ${format.toUpperCase()}`, "ok");
}

async function installGitGuard() {
  if (!state.report) return;
  try {
    const res = await installPreCommitApi(state.report.scanId);
    if (res.ok) toast("Hook instalado no Git", res.message, "ok");
    else {
      toast("Script baixado", res.message, "info");
      exportReport("precommit");
    }
  } catch (err) {
    toast("Não foi possível instalar o hook", err instanceof Error ? err.message : "Erro no Git Guard.", "warn");
  }
}

const paletteBindings = () => ({
  setView: (v) => { setShellMode(false); setView(v); },
  reviewCritical,
  runScan: () => void executeScan(state.lastScanPayload),
  openProject: () => showHomeScreen(),
  toggleTheme: () => setTheme(state.theme === "dark" ? "light" : "dark"),
  toggleLang: () => setLanguageMode(!state.engineer),
  toggleSentinel,
  rollback: () => void performRollback(1),
  openSettings,
});

const ACTION_MAP = {
  nav: (node) => { closeDrawer(); setShellMode(false); setView(node.dataset.view); },
  scan: () => void executeScan(state.lastScanPayload),
  palette: () => openPalette(paletteBindings()),
  project: () => showHomeScreen(),
  "resume-workbench": () => resumeWorkbench(),
  "toggle-theme": () => setTheme(state.theme === "dark" ? "light" : "dark"),
  settings: () => openSettings(),
  "toggle-sentinel": () => toggleSentinel(),
  "close-drawer": () => closeDrawer(),
  "close-modal": () => closeModal(),
  "close-palette": () => closePalette(),
  "open-finding": (node) => openDrawer(node.dataset.id),
  "review-critical": () => reviewCritical(),
  "all-findings": () => showAllFindings(),
  "filter-sev": (node) => {
    const sev = node.dataset.sev;
    if (sev === "all") state.severityFilter.clear();
    else if (state.severityFilter.has(sev)) state.severityFilter.delete(sev);
    else state.severityFilter.add(sev);
    state.selected.clear();
    fillFindingsTable();
  },
  "clear-search": () => { state.search = ""; fillFindingsTable(); $("#finding-search")?.focus(); },
  "clear-filters": () => {
    state.search = ""; state.severityFilter.clear(); state.category = "all"; state.statusFilter = "open"; state.selected.clear();
    renderFindings();
  },
  "toggle-status": () => {
    state.statusFilter = state.statusFilter === "open" ? "all" : "open";
    state.selected.clear();
    fillFindingsTable();
  },
  "bulk-clear": () => { state.selected.clear(); fillFindingsTable(); },
  "bulk-fix": () => confirmFix([...state.selected]),
  "bulk-ignore": () => confirmIgnore([...state.selected]),
  "fix-one": (node) => confirmFix([node.dataset.id]),
  "ignore-one": (node) => confirmIgnore([node.dataset.id]),
  "reopen-one": (node) => reopenFinding(node.dataset.id),
  "confirm-fix": () => void applyConfirmedFix(),
  "confirm-ignore": () => applyConfirmedIgnore(),
  rollback: () => void performRollback(1),
  "ai-remediate": (node) => void runDrawerAiRemediation(node.dataset.id, openSettings),
  "view-file": (node) => void openFileViewerModal(node.dataset.path, node.dataset.line),
  "open-file": (node) => {
    state.search = node.dataset.file;
    state.statusFilter = "open";
    state.category = "all";
    state.severityFilter.clear();
    setView("findings");
  },
  export: (node) => exportReport(node.dataset.format),
  "guard-precommit": () => void installGitGuard(),
  "copy-ci": () => {
    const cmd = "npx hexward scan . --format sarif --out hexward.sarif --fail-on high\ngh api repos/{owner}/{repo}/code-scanning/sarifs -f sarif=@hexward.sarif";
    void copyText(cmd).then((ok) =>
      toast(ok ? "Comando copiado" : "Não foi possível copiar", ok ? "Cole no seu terminal ou workflow." : "Selecione o texto manualmente.", ok ? "ok" : "warn")
    );
  },
  "toggle-motion": () => {
    state.reduceMotion = !state.reduceMotion;
    applyPrefsToDom();
    syncSettingsControls();
  },
};

function bindGlobalEvents() {
  document.addEventListener("click", (e) => {
    if (e.target.closest(".check")) return;
    const themeBtn = e.target.closest("[data-theme-set]");
    if (themeBtn) { setTheme(themeBtn.dataset.themeSet); return; }
    const langBtn = e.target.closest("[data-lang-set]");
    if (langBtn) { setLanguageMode(langBtn.dataset.langSet === "eng"); return; }

    const actionEl = e.target.closest("[data-action]");
    if (actionEl) {
      const fn = ACTION_MAP[actionEl.dataset.action];
      if (fn) fn(actionEl);
    }
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "select-all") {
      for (const id of filteredFindings().map((f) => f.id)) {
        if (t.checked) state.selected.add(id);
        else state.selected.delete(id);
      }
      syncSelectionUI();
    } else if (t.matches("[data-select]")) {
      if (t.checked) state.selected.add(t.dataset.select);
      else state.selected.delete(t.dataset.select);
      syncSelectionUI();
    } else if (t.id === "category-filter") {
      state.category = t.value;
      fillFindingsTable();
    } else if (t.id === "sort-filter") {
      state.sort = t.value;
      fillFindingsTable();
    }
  });

  document.addEventListener("input", (e) => {
    if (e.target.id === "finding-search") {
      state.search = e.target.value;
      fillFindingsTable();
    }
  });

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if ($("#palette-root").hidden) openPalette(paletteBindings());
      else closePalette();
      return;
    }
    if (e.key === "Escape") {
      if (!$("#palette-root").hidden) closePalette();
      else if (!$("#modal-root").hidden) closeModal();
      else if (!$("#drawer").hidden) closeDrawer();
      return;
    }
    if (e.key === "/" && state.view === "findings" && $("#home-screen")?.hidden && !e.target.closest("input,textarea,select")) {
      e.preventDefault();
      $("#finding-search")?.focus();
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".finding-row, .file-row")) {
      e.preventDefault();
      if (e.target.dataset.id) openDrawer(e.target.dataset.id);
      else if (e.target.dataset.file) ACTION_MAP["open-file"](e.target);
    }
  });
}

async function bootstrap() {
  hydrateStaticIcons();
  applyPrefsToDom();
  bindGlobalEvents();
  setInterval(updateLastScan, 30000);

  try {
    state.meta = await fetchServerMeta();
  } catch {
    state.meta = null;
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get("demo") === "1") {
    await executeScan({ mode: "demo" }, true);
    return;
  }

  showHomeScreen();
}

void bootstrap();
