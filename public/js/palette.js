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
    { id: "overview", label: "Visão Executiva", ic: "overview", count: hasReport ? state.report.score.grade : null },
    { id: "findings", label: "Falhas & Patches IA", ic: "shield", count: hasReport ? state.report.findings.length : null },
    { id: "explorer", label: "Explorador de Código", ic: "code", count: hasReport ? state.report.filesIndex.length : null },
    { id: "architecture", label: "Organização & Clones", ic: "layers", count: hasReport ? state.report.duplicates.length : null },
    { id: "dependencies", label: "Bibliotecas & CVEs", ic: "package", count: hasReport ? state.report.packages.length : null },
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
    { label: "Escolher Pasta do Computador Visualmente", hint: "Pasta", run: handlers.onBrowseFolder },
    { label: "Configurar IA (Ollama Local, ChatGPT ou Gemini)", hint: "IA", run: handlers.onOpenAi },
    { label: "Iniciar Demonstração Guiada (5 passos)", hint: "Tour", run: handlers.onStartTour },
    { label: "Carregar Projeto Vulnerável de Teste (Demo)", hint: "Scan", run: handlers.onRunDemo },
    { label: "Executar Auto-Auditoria do HexWard (100/100)", hint: "Scan", run: handlers.onRunSelf },
    { label: "Abrir Glossário Simplificado", hint: "Ajuda", run: handlers.onOpenGlossary },
    { label: "Alternar Tema Escuro / Claro", hint: "UI", run: handlers.onToggleTheme },
  ];

  if (state.report) {
    base.push(
      { label: "Ir para Visão Executiva", hint: "View", run: () => handlers.onSelectNav("overview") },
      { label: "Ir para Falhas & Patches IA", hint: "View", run: () => handlers.onSelectNav("findings") },
      { label: "Ir para Explorador de Código", hint: "View", run: () => handlers.onSelectNav("explorer") },
      {
        label: "Exportar Relatório SARIF 2.1.0",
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
