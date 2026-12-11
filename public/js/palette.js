import { $, $$, clearNode, el, updateScrollLock } from "./dom.js";
import { icon } from "./icons.js";
import { openFindings, state } from "./state.js";

let paletteIndex = 0;
let paletteItems = [];
let paletteHandlers = null;

function buildCommands() {
  if (!paletteHandlers) return [];
  const h = paletteHandlers;
  const cmds = [
    { id: "project", label: "Tela inicial / Selecionar projeto", iconName: "folder", hint: "início", run: () => h.openProject() },
    { id: "theme", label: "Alternar tema claro/escuro", iconName: state.theme === "dark" ? "sun" : "moon", hint: "tema", run: () => h.toggleTheme() },
    { id: "lang", label: state.engineer ? "Mudar para linguagem Simples" : "Mudar para modo Técnico", iconName: "terminal", hint: "leitura", run: () => h.toggleLang() },
    { id: "settings", label: "Abrir preferências e IA", iconName: "settings", hint: "ajustes", run: () => h.openSettings() },
  ];

  if (state.report) {
    cmds.unshift(
      { id: "overview", label: "Ir para Visão geral", iconName: "grid", hint: "Visão geral", run: () => h.setView("overview") },
      { id: "findings", label: "Ir para Apontamentos", iconName: "alert", hint: `${openFindings().length} abertos`, run: () => h.setView("findings") },
      { id: "critical", label: "Revisar apenas críticos", iconName: "alert", hint: "filtro", run: () => h.reviewCritical() },
      { id: "scan", label: "Iniciar nova varredura", iconName: "refresh", hint: "scan", run: () => h.runScan() },
      { id: "files", label: "Ir para Arquivos", iconName: "file", hint: "Arquivos", run: () => h.setView("files") },
      { id: "reports", label: "Ir para Relatórios", iconName: "download", hint: "Relatórios", run: () => h.setView("reports") }
    );
    cmds.push({
      id: "sentinel",
      label: state.sentinelEnabled ? "Pausar Sentinela em tempo real" : "Ativar Sentinela em tempo real",
      iconName: "shield",
      hint: "live",
      run: () => h.toggleSentinel(),
    });
  }
  if (state.rollbackCount > 0) {
    cmds.splice(4, 0, { id: "rollback", label: "Desfazer último patch no disco", iconName: "undo", hint: `${state.rollbackCount} disponível`, run: () => h.rollback() });
  }
  return cmds;
}

function paintActivePaletteItem() {
  for (const [idx, itemEl] of $$("#palette-list .palette-item").entries()) {
    itemEl.classList.toggle("active", idx === paletteIndex);
  }
}

function renderPaletteList(query) {
  const q = query.trim().toLowerCase();
  paletteItems = buildCommands().filter((c) => !q || `${c.label} ${c.hint}`.toLowerCase().includes(q));
  paletteIndex = Math.min(paletteIndex, Math.max(0, paletteItems.length - 1));

  const list = $("#palette-list");
  if (!list) return;
  clearNode(list);
  if (!paletteItems.length) {
    list.appendChild(el("div", { className: "palette-empty" }, "Nenhum comando encontrado."));
    return;
  }
  for (const [i, cmd] of paletteItems.entries()) {
    list.appendChild(
      el(
        "button",
        {
          type: "button",
          className: `palette-item${i === paletteIndex ? " active" : ""}`,
          "data-command": cmd.id,
          onClick: () => {
            closePalette();
            cmd.run();
          },
        },
        icon(cmd.iconName),
        el("span", {}, cmd.label),
        el("small", {}, cmd.hint)
      )
    );
  }
}

export function openPalette(handlers) {
  paletteHandlers = handlers;
  const root = $("#palette-root");
  if (!root) return;
  clearNode(root);
  root.hidden = false;

  const input = el("input", { id: "palette-input", type: "text", placeholder: "Buscar um comando…", autocomplete: "off" });
  root.appendChild(el("div", { className: "palette-backdrop", "data-action": "close-palette" }));
  root.appendChild(
    el(
      "div",
      { className: "palette", role: "dialog", "aria-modal": "true", "aria-label": "Comandos" },
      el("div", { className: "palette-input" }, icon("search"), input, el("kbd", {}, "Esc")),
      el("div", { className: "palette-list", id: "palette-list" }),
      el("div", { className: "palette-foot" }, el("span", {}, "↑ ↓ navegar"), el("span", {}, "↵ executar"), el("span", {}, "Esc fechar"))
    )
  );

  paletteIndex = 0;
  renderPaletteList("");

  input.addEventListener("input", () => renderPaletteList(input.value));
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      paletteIndex = Math.min(paletteIndex + 1, Math.max(0, paletteItems.length - 1));
      paintActivePaletteItem();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      paletteIndex = Math.max(paletteIndex - 1, 0);
      paintActivePaletteItem();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = paletteItems[paletteIndex];
      if (chosen) {
        closePalette();
        chosen.run();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      closePalette();
    }
  });

  input.focus();
  updateScrollLock();
}

export function closePalette() {
  const root = $("#palette-root");
  if (!root) return;
  root.hidden = true;
  clearNode(root);
  updateScrollLock();
}
