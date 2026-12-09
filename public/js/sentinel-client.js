import {
  applyVerifiedPatchApi,
  fetchHistory,
  installPreCommitApi,
  rollbackPatchApi,
  runScanApi,
} from "./api.js";
import { showToast } from "./dom.js";

export function stopSentinelStream(state) {
  if (state.sentinelSource) {
    state.sentinelSource.close();
    state.sentinelSource = null;
  }
}

export function syncSentinelIndicator(state, refs) {
  const isLocalReport = Boolean(state.report && !/^https?:\/\//i.test(state.report.targetPath));
  refs.sentinelBtn?.classList.toggle("hidden", !isLocalReport);
  if (!isLocalReport) return;

  const isSimple = state.langMode === "simple";
  refs.sentinelBtn?.classList.toggle("paused", !state.sentinelEnabled);
  if (refs.sentinelLabel) {
    refs.sentinelLabel.textContent = state.sentinelEnabled
      ? (isSimple ? "Sentinela Ativa" : "SSE Live ON")
      : (isSimple ? "Sentinela Pausada" : "SSE Pausado");
  }
}

export function connectSentinelStream(state, refs, onSilentUpdate) {
  stopSentinelStream(state);
  syncSentinelIndicator(state, refs);
  if (!state.sentinelEnabled || !state.report || /^https?:\/\//i.test(state.report.targetPath)) {
    return;
  }

  const url = `/api/watch?path=${encodeURIComponent(state.report.targetPath)}`;
  const es = new EventSource(url);
  es.addEventListener("change", (ev) => {
    try {
      const payload = JSON.parse(ev.data || "{}");
      refs.sentinelBtn?.classList.add("flash");
      setTimeout(() => refs.sentinelBtn?.classList.remove("flash"), 800);
      void refreshLiveScanSilently(state, payload.file || "arquivo", onSilentUpdate);
    } catch {
      // Ignora payload malformado
    }
  });
  state.sentinelSource = es;
}

async function refreshLiveScanSilently(state, changedFile, onSilentUpdate) {
  if (!state.report || /^https?:\/\//i.test(state.report.targetPath)) return;
  try {
    const prevScore = state.report.score.overall;
    const updated = await runScanApi({
      mode: "local",
      offline: state.offline,
      targetPath: state.report.targetPath,
    });
    state.report = updated;
    state.scrubberIdx = null;
    if (!updated.findings.some((f) => f.id === state.selectedFindingId)) {
      state.selectedFindingId = updated.findings[0]?.id || null;
    }
    const diff = updated.score.overall - prevScore;
    const deltaTxt = diff > 0 ? ` (+${diff} pts)` : diff < 0 ? ` (${diff} pts)` : "";
    showToast(`Sentinela detectou salvamento em ${changedFile}: nota ${updated.score.overall}/100${deltaTxt}`);
    onSilentUpdate();
  } catch {
    // Mantém último relatório válido
  }
}

export function triggerReportDownload(state, format) {
  if (!state.report) return;
  const qs = new URLSearchParams({ format, lang: state.langMode });
  if (typeof state.initialSessionScore === "number") {
    qs.set("initialScore", String(state.initialSessionScore));
  }
  window.location.href = `/api/export/${encodeURIComponent(state.report.scanId)}?${qs.toString()}`;
}

export async function executeDiskPatch(state, findingId, customDiff, setAlert, onUpdated) {
  if (!state.report) return;
  try {
    const res = await applyVerifiedPatchApi(state.report.scanId, findingId, customDiff, state.offline);
    state.report = { ...res.report, rollbackCount: res.rollbackCount };
    state.scrubberIdx = null;
    state.selectedFindingId = state.report.findings[0]?.id || null;
    state.history = await fetchHistory();
    showToast(`Cura validada no compilador TS e aplicada! Nota: ${state.report.score.overall}/100 (${state.report.score.grade})`);
    onUpdated();
  } catch (err) {
    setAlert(err instanceof Error ? err.message : "Erro ao aplicar patch no disco.");
    onUpdated();
  }
}

export async function executeRollback(state, setAlert, onUpdated) {
  if (!state.report) return;
  try {
    const res = await rollbackPatchApi(state.report.scanId, state.offline);
    state.report = { ...res.report, rollbackCount: res.rollbackCount };
    state.scrubberIdx = null;
    state.selectedFindingId = state.report.findings[0]?.id || null;
    showToast(`Rollback concluído (${res.rollback.restoredFile} restaurado).`);
    onUpdated();
  } catch (err) {
    setAlert(err instanceof Error ? err.message : "Falha ao executar Rollback.");
  }
}

export async function executePreCommitInstall(state, setAlert) {
  if (!state.report) return;
  try {
    const res = await installPreCommitApi(state.report.scanId);
    if (res.ok) {
      showToast(res.message);
    } else {
      showToast(`${res.message} Baixando script pre-commit...`);
      triggerReportDownload(state, "precommit");
    }
  } catch (err) {
    setAlert(err instanceof Error ? err.message : "Falha ao instalar Pre-Commit.");
  }
}
