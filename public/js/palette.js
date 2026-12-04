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
    listContainer.appendChild(
      el(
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
      )
    );
  }
}

export function renderFloatingDock(dockEl, state, handlers) {
  clearNode(dockEl);
  if (!state.report) {
    dockEl.classList.add("hidden");
    return;
  }

  dockEl.classList.remove("hidden");
  const items = [
    { id: "overview", label: "Resumo", ic: "overview", pill: state.report.score.grade },
    { id: "findings", label: "Falhas & IA", ic: "spark", pill: String(state.report.findings.length) },
    { id: "explorer", label: "Código", ic: "code", pill: String(state.report.filesIndex.length) },
    { id: "architecture", label: "Organização", ic: "layers", pill: String(state.report.duplicates.length) },
    { id: "dependencies", label: "Bibliotecas", ic: "package", pill: String(state.report.packages.length) },
  ];

  for (const item of items) {
    dockEl.appendChild(
      el(
        "button",
        {
          type: "button",
          className: `dock-btn${state.activeNav === item.id ? " active" : ""}`,
          onClick: () => handlers.onSelectNav(item.id),
        },
        icon(item.ic, 15),
        el("span", {}, item.label),
        el("span", { className: "dock-pill" }, item.pill)
      )
    );
  }

  dockEl.appendChild(el("div", { className: "dock-sep" }));
  dockEl.appendChild(
    el(
      "button",
      {
        type: "button",
        className: "dock-btn",
        title: "Voltar ao Spotlight inicial para analisar outro projeto",
        onClick: handlers.onResetHome,
      },
      icon("search", 15),
      el("span", {}, "Novo Scan")
    )
  );
}

export function createPaletteActions(state, handlers) {
  const base = [
    { label: "Nova Análise (Voltar ao Spotlight Inicial)", hint: "Início", run: handlers.onResetHome },
    { label: "Escolher Pasta do Computador Visualmente", hint: "Pasta", run: handlers.onBrowseFolder },
    { label: "Configurar IA (Ollama Local, ChatGPT ou Gemini)", hint: "IA", run: handlers.onOpenAi },
    { label: "Iniciar Demonstração Guiada (5 passos)", hint: "Tour", run: handlers.onStartTour },
    { label: "Carregar Projeto Vulnerável de Teste (Demo)", hint: "Scan", run: handlers.onRunDemo },
    { label: "Executar Auto-Auditoria do HexWard (100/100)", hint: "Scan", run: handlers.onRunSelf },
    { label: "Abrir Glossário Simplificado", hint: "Ajuda", run: handlers.onOpenGlossary },
    { label: "Alternar Tema Escuro / Claro", hint: "UI", run: handlers.onToggleTheme },
  ];

  for (const h of state.history || []) {
    base.push({
      label: `Reabrir recente: ${h.targetName}`,
      hint: `${h.score} ${h.grade}`,
      run: () => handlers.onLoadHistory(h.scanId),
    });
  }

  if (state.report) {
    base.push(
      { label: "Ir para Resumo Executivo", hint: "Dock", run: () => handlers.onSelectNav("overview") },
      { label: "Ir para Falhas & Patches IA", hint: "Dock", run: () => handlers.onSelectNav("findings") },
      { label: "Ir para Explorador de Código", hint: "Dock", run: () => handlers.onSelectNav("explorer") }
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
