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

export function renderFloatingDock(dockEl) {
  clearNode(dockEl);
  dockEl.classList.add("hidden");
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
