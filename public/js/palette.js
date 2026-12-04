import { clearNode, el } from "./dom.js";
import { icon } from "./icons.js";

export function renderCommandPalette(listContainer, query, actions, onClose) {
  clearNode(listContainer);
  const q = query.trim().toLowerCase();

  const visible = actions.filter(
    (item) =>
      !q ||
      item.label.toLowerCase().includes(q) ||
      (item.hint && item.hint.toLowerCase().includes(q))
  );

  if (!visible.length) {
    listContainer.appendChild(el("div", { className: "empty-placeholder" }, "Nenhum comando ou arquivo correspondente."));
    return;
  }

  for (const act of visible.slice(0, 24)) {
    const row = el(
      "button",
      {
        type: "button",
        className: "palette-item",
        onClick: () => {
          onClose();
          act.run();
        },
      },
      el("span", {}, act.label),
      act.hint ? el("kbd", {}, act.hint) : null
    );
    listContainer.appendChild(row);
  }
}

export function renderSidebarLists(navContainer, historyContainer, state, handlers) {
  clearNode(navContainer);
  const hasReport = Boolean(state.report);
  const items = [
    { id: "overview", label: "Visao Executiva", ic: "overview", count: hasReport ? state.report.score.grade : null },
    { id: "findings", label: "Vulnerabilidades", ic: "shield", count: hasReport ? state.report.findings.length : null },
    { id: "explorer", label: "Explorador de Codigo", ic: "code", count: hasReport ? state.report.filesIndex.length : null },
    { id: "architecture", label: "Arquitetura & Clones", ic: "layers", count: hasReport ? state.report.duplicates.length : null },
    { id: "dependencies", label: "Supply-Chain & OSV", ic: "package", count: hasReport ? state.report.packages.length : null },
  ];

  for (const item of items) {
    navContainer.appendChild(
      el(
        "button",
        {
          type: "button",
          className: `nav-btn${state.activeNav === item.id ? " active" : ""}`,
          disabled: !hasReport && item.id !== "overview",
          onClick: () => handlers.onSelectNav(item.id),
        },
        el("span", { className: "nav-btn-left" }, icon(item.ic, 15), item.label),
        item.count !== null ? el("span", { className: "nav-pill" }, String(item.count)) : null
      )
    );
  }

  clearNode(historyContainer);
  for (const h of state.history) {
    historyContainer.appendChild(
      el(
        "button",
        {
          type: "button",
          className: `history-item${state.report?.scanId === h.scanId ? " active" : ""}`,
          onClick: () => handlers.onLoadHistory(h.scanId),
        },
        el("span", { className: "history-name" }, h.targetName),
        el("span", { className: "history-grade" }, `${h.score} ${h.grade}`)
      )
    );
  }
}

export function createPaletteActions(state, handlers) {
  const base = [
    { label: "Iniciar Demonstracao Guiada (5 passos)", hint: "Tour", run: handlers.onStartTour },
    { label: "Executar Sandbox Vulneravel (Demo)", hint: "Scan", run: handlers.onRunDemo },
    { label: "Executar Auto-Auditoria do Hexward (100/100)", hint: "Scan", run: handlers.onRunSelf },
    { label: "Abrir Glossario AppSec & Arquitetura", hint: "Ajuda", run: handlers.onOpenGlossary },
    { label: "Alternar Tema Escuro / Claro", hint: "UI", run: handlers.onToggleTheme },
    { label: "Configurar Provedor de IA (Ollama / OpenAI / Gemini)", hint: "LLM", run: handlers.onOpenAi },
  ];

  if (state.report) {
    base.push(
      { label: "Ir para Visao Executiva", hint: "View", run: () => handlers.onSelectNav("overview") },
      { label: "Ir para Inspetor de Vulnerabilidades", hint: "View", run: () => handlers.onSelectNav("findings") },
      { label: "Ir para Explorador de Codigo", hint: "View", run: () => handlers.onSelectNav("explorer") },
      {
        label: "Exportar Relatorio SARIF 2.1.0",
        hint: "SARIF",
        run: () => {
          window.location.href = `/api/export/${encodeURIComponent(state.report.scanId)}?format=sarif`;
        },
      }
    );
    for (const f of state.report.filesIndex) {
      base.push({
        label: `Abrir arquivo: ${f.file}`,
        hint: `${f.lines}L`,
        run: () => handlers.onOpenFile(f.file),
      });
    }
  }
  return base;
}
