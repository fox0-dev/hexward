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

  const isSimple = state.langMode === "simple";
  dockEl.classList.remove("hidden");
  const routesCount = state.report.surface?.endpoints?.length || 0;

  const items = [
    {
      id: "overview",
      label: isSimple ? "Painel 4-em-1" : "Triage 4-em-1",
      ic: "spark",
      pill: `${state.report.score.overall} ${state.report.score.grade}`,
    },
    {
      id: "architecture",
      label: isSimple ? "Rotas & Estrutura" : "Superfície & Ciclos",
      ic: "layers",
      pill: String(routesCount),
    },
    {
      id: "dependencies",
      label: isSimple ? "Bibliotecas" : "Pacotes OSV",
      ic: "package",
      pill: String(state.report.packages.length),
    },
    {
      id: "explorer",
      label: isSimple ? "Arquivos" : "Código",
      ic: "code",
      pill: String(state.report.filesIndex.length),
    },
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
        title: "Voltar à Tela de Apresentação Inicial",
        onClick: handlers.onResetHome,
      },
      icon("search", 15),
      el("span", {}, "Início")
    )
  );
}

export function createPaletteActions(state, handlers) {
  const base = [
    { label: "Alternar entre Linguagem Simples e Modo Engenheiro", hint: "Tecla M", run: handlers.onToggleLang },
    { label: "Voltar para a Tela de Apresentação Inicial", hint: "Início", run: handlers.onResetHome },
    { label: "Escolher Pasta do Computador Visualmente", hint: "Pasta", run: handlers.onBrowseFolder },
    { label: "Configurar e Testar IA (Ollama, GPT, Groq, Gemini)", hint: "IA", run: handlers.onOpenAi },
    { label: "Carregar Projeto Demo Interativo 2.0", hint: "Demo", run: handlers.onRunDemo },
    { label: "Executar Auto-Auditoria do HexWard (100/100 A+)", hint: "Self", run: handlers.onRunSelf },
    { label: "Abrir Glossário Simplificado", hint: "Ajuda", run: handlers.onOpenGlossary },
    { label: "Alternar Tema Escuro / Claro", hint: "Tema", run: handlers.onToggleTheme },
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
      { label: "Ir para Painel Unificado 4-em-1", hint: "Dock", run: () => handlers.onSelectNav("overview") },
      { label: "Ir para Superfície de Rotas & Arquitetura", hint: "Dock", run: () => handlers.onSelectNav("architecture") },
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
