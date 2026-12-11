import { fetchCachedReport, fetchDirectoryList, fetchHistory, loadAiConfig } from "./api.js";
import { $, clearNode, el, svgEl, toast } from "./dom.js";
import { icon } from "./icons.js";
import { grade, gradeClass, state } from "./state.js";

let activeHomeTab = "local";
let currentBrowseDir = "";

function buildBrandLogo() {
  return svgEl(
    "svg",
    { viewBox: "0 0 32 32", width: "22", height: "22", fill: "none", "aria-hidden": "true" },
    svgEl("path", { d: "M16 3.2 27 9.6v12.8L16 28.8 5 22.4V9.6L16 3.2Z", stroke: "#7c6cff", "stroke-width": "1.7" }),
    svgEl("path", { d: "M11.8 10.8v10.4M20.2 10.8v10.4M11.8 16h8.4", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" })
  );
}

export function syncHomeControls() {
  const aiPill = $("#home-ai-pill");
  if (aiPill) {
    const cfg = loadAiConfig();
    const isOn = Boolean(cfg && cfg.provider && cfg.provider !== "none");
    aiPill.classList.toggle("is-on", isOn);
    const span = aiPill.querySelector("span");
    if (span) span.textContent = isOn ? `IA ativa: ${cfg.provider.toUpperCase()}` : "IA offline · Configurar";
  }
  for (const b of document.querySelectorAll("#home-lang-seg button")) {
    b.classList.toggle("active", (b.dataset.langSet === "eng") === state.engineer);
  }
  const themeBtn = $("#home-theme-btn");
  if (themeBtn) {
    clearNode(themeBtn);
    themeBtn.append(icon(state.theme === "dark" ? "sun" : "moon"));
  }
}

function renderLocalExplorer(slot, initialDir, onScan) {
  async function loadDir(targetDir) {
    clearNode(slot);
    slot.appendChild(el("p", { className: "muted" }, "Carregando pastas do computador…"));
    try {
      const data = await fetchDirectoryList(targetDir);
      currentBrowseDir = data.currentPath;
      clearNode(slot);

      const pathIn = el("input", {
        className: "text-input mono",
        id: "home-path-input",
        type: "text",
        value: data.currentPath,
        placeholder: "Digite ou cole o caminho da pasta do projeto…",
      });
      const triggerInputScan = () => {
        const val = pathIn.value.trim();
        if (!val) {
          toast("Informe um caminho", "Escolha ou digite a pasta do projeto.", "warn");
          return;
        }
        onScan({ mode: "local", targetPath: val });
      };
      pathIn.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); triggerInputScan(); }
      });

      const pathRow = el(
        "div",
        { className: "path-row" },
        pathIn,
        el("button", { type: "button", className: "btn primary", disabled: state.scanning, onClick: triggerInputScan }, icon("play"), "Analisar pasta")
      );

      const chips = el("div", { className: "preset-row" });
      for (const drv of data.drives || []) {
        const active = data.currentPath.toUpperCase().startsWith(drv.toUpperCase());
        chips.appendChild(el("button", { type: "button", className: `chip${active ? " active" : ""}`, onClick: () => void loadDir(drv) }, `Disco ${drv}`));
      }
      for (const sc of data.shortcuts || []) {
        const active = sc.fullPath === data.currentPath;
        chips.appendChild(el("button", { type: "button", className: `chip${active ? " active" : ""}`, onClick: () => void loadDir(sc.fullPath) }, sc.label));
      }

      const filterIn = el("input", { className: "filter-mini", type: "search", placeholder: "Filtrar subpastas…", autocomplete: "off" });
      const explorerBar = el(
        "div",
        { className: "explorer-bar" },
        el("div", { className: "explorer-current", title: data.currentPath }, icon("folder"), el("span", {}, data.currentPath)),
        el(
          "div",
          { className: "explorer-tools" },
          data.dirs.length > 4 ? filterIn : null,
          data.parentPath ? el("button", { type: "button", className: "btn sm ghost", onClick: () => void loadDir(data.parentPath) }, "Subir (..)") : null
        )
      );

      const listBox = el("div", { className: "home-dir-list" });
      const paintDirs = (q) => {
        clearNode(listBox);
        const term = (q || "").trim().toLowerCase();
        const visible = term ? data.dirs.filter((d) => d.name.toLowerCase().includes(term)) : data.dirs;
        if (!visible.length) {
          listBox.appendChild(el("div", { className: "palette-empty" }, "Nenhuma subpasta encontrada neste local."));
          return;
        }
        for (const d of visible) {
          listBox.appendChild(
            el(
              "div",
              { className: "dir-row" },
              el(
                "button",
                { type: "button", className: "dir-open", onClick: () => void loadDir(d.fullPath) },
                icon("folder"),
                el("span", {}, d.name),
                d.isProject ? el("span", { className: "badge status-fixed" }, "Projeto") : null
              ),
              el(
                "button",
                {
                  type: "button",
                  className: `btn sm ${d.isProject ? "primary" : "ghost"}`,
                  disabled: state.scanning,
                  onClick: () => onScan({ mode: "local", targetPath: d.fullPath }),
                },
                "Analisar"
              )
            )
          );
        }
      };

      filterIn.addEventListener("input", () => paintDirs(filterIn.value));
      paintDirs("");
      slot.append(pathRow, chips, explorerBar, listBox);
    } catch (err) {
      clearNode(slot);
      slot.appendChild(el("div", { className: "ai-alert err" }, err instanceof Error ? err.message : "Erro ao acessar diretórios locais."));
    }
  }

  void loadDir(initialDir);
}

function renderGithubExplorer(slot, onScan) {
  clearNode(slot);
  const urlIn = el("input", {
    className: "text-input mono",
    type: "url",
    placeholder: "https://github.com/organizacao/repositorio",
    value: /^https?:\/\//i.test(state.report?.targetPath || "") ? state.report.targetPath : "",
  });
  const submit = () => {
    const val = urlIn.value.trim();
    if (!val) {
      toast("URL obrigatória", "Informe um repositório público do GitHub (https://github.com/...).", "warn");
      return;
    }
    onScan({ mode: "github", githubUrl: val });
  };
  urlIn.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); submit(); }
  });
  slot.append(
    el(
      "div",
      { className: "gh-box" },
      el("p", {}, "Cole o endereço HTTPS de qualquer repositório público do GitHub. O HexWard faz uma leitura temporária (--depth 1) sem executar scripts do projeto."),
      el("div", { className: "path-row" }, urlIn, el("button", { type: "button", className: "btn primary", disabled: state.scanning, onClick: submit }, icon("play"), "Analisar repositório"))
    )
  );
  queueMicrotask(() => urlIn.focus());
}

async function renderRecentHistory(holder, onRestore) {
  const history = await fetchHistory();
  clearNode(holder);
  if (!history.length) {
    holder.hidden = true;
    return;
  }
  holder.hidden = false;
  const list = el("div", { className: "recent-list" });
  for (const h of history.slice(0, 4)) {
    const g = grade(h.score);
    list.appendChild(
      el(
        "button",
        {
          type: "button",
          className: "recent-row",
          onClick: async () => {
            try {
              const rep = await fetchCachedReport(h.scanId);
              onRestore(rep);
            } catch (err) {
              toast("Sessão expirada", err instanceof Error ? err.message : "Inicie uma nova varredura.", "warn");
            }
          },
        },
        el("div", { className: "recent-main" }, icon("clock"), el("strong", {}, h.targetName)),
        el(
          "div",
          { className: "recent-meta" },
          el("span", {}, `${h.findingsCount} achado${h.findingsCount === 1 ? "" : "s"}`),
          el("span", { className: `grade ${gradeClass(g)}` }, `${h.score}/100 · ${g}`),
          icon("chevron-right")
        )
      )
    );
  }
  holder.append(el("div", { className: "home-sec-head" }, el("span", { className: "card-label" }, "Sessões recentes")), list);
}

export function renderHomeScreen(callbacks) {
  const root = $("#home-screen");
  if (!root) return;
  clearNode(root);

  const topbar = el(
    "header",
    { className: "home-bar" },
    el("div", { className: "home-brand" }, el("div", { className: "home-logo" }, buildBrandLogo()), el("strong", {}, "HexWard"), el("span", { className: "home-ver" }, "2.0")),
    el(
      "div",
      { className: "home-bar-right" },
      el(
        "div",
        { className: "segmented", id: "home-lang-seg" },
        el("button", { type: "button", "data-lang-set": "simple", className: !state.engineer ? "active" : "" }, "Simples"),
        el("button", { type: "button", "data-lang-set": "eng", className: state.engineer ? "active" : "" }, "Técnico")
      ),
      el("button", { type: "button", className: "icon-btn", id: "home-theme-btn", "data-action": "toggle-theme", title: "Alternar tema claro/escuro", "aria-label": "Alternar tema" }, icon(state.theme === "dark" ? "sun" : "moon")),
      el("button", { type: "button", className: "btn sm ghost", "data-action": "settings" }, icon("settings"), "Ajustes & IA"),
      state.report
        ? el("button", { type: "button", className: "btn sm primary", "data-action": "resume-workbench" }, `Voltar a ${state.project.name}`, icon("arrow-right"))
        : null
    )
  );

  const bodySlot = el("div", { className: "launcher-body" });
  const offlineSw = el("button", {
    type: "button",
    className: `switch${state.offline ? " on" : ""}`,
    role: "switch",
    "aria-checked": String(state.offline),
    onClick: () => {
      state.offline = !state.offline;
      offlineSw.classList.toggle("on", state.offline);
      offlineSw.setAttribute("aria-checked", String(state.offline));
    },
  });

  const startDir = currentBrowseDir || (state.report && !/^https?:\/\//i.test(state.report.targetPath) ? state.report.targetPath : state.meta?.cwd || undefined);
  const paintActiveTab = () => {
    for (const b of root.querySelectorAll("[data-home-tab]")) {
      b.classList.toggle("active", b.dataset.homeTab === activeHomeTab);
    }
    if (activeHomeTab === "local") renderLocalExplorer(bodySlot, startDir, callbacks.onScan);
    else renderGithubExplorer(bodySlot, callbacks.onScan);
  };

  const cfg = loadAiConfig();
  const isAiOn = Boolean(cfg && cfg.provider && cfg.provider !== "none");

  const launcher = el(
    "article",
    { className: "card launcher-card" },
    el(
      "div",
      { className: "launcher-head" },
      el(
        "div",
        { className: "launcher-tabs" },
        el("button", { type: "button", className: "tab-btn", "data-home-tab": "local", onClick: () => { activeHomeTab = "local"; paintActiveTab(); } }, icon("folder"), "Pasta do computador"),
        el("button", { type: "button", className: "tab-btn", "data-home-tab": "github", onClick: () => { activeHomeTab = "github"; paintActiveTab(); } }, icon("branch"), "Repositório GitHub")
      ),
      el("label", { className: "offline-toggle" }, "Modo offline", offlineSw)
    ),
    bodySlot,
    el(
      "div",
      { className: "launcher-foot" },
      el("p", { className: "shield-note" }, icon("shield"), "Auditoria estática 100% local. Seu código não é executado."),
      el("button", { type: "button", className: `ai-pill${isAiOn ? " is-on" : ""}`, id: "home-ai-pill", "data-action": "settings" }, el("i"), el("span", {}, isAiOn ? `IA ativa: ${cfg.provider.toUpperCase()}` : "IA offline · Configurar"))
    )
  );

  const recentSec = el("div", { className: "home-sec", hidden: true });
  void renderRecentHistory(recentSec, callbacks.onRestore);

  const examplesSec = el(
    "div",
    { className: "home-sec" },
    el("div", { className: "home-sec-head" }, el("span", { className: "card-label" }, "Testar sem projeto próprio")),
    el(
      "div",
      { className: "quick-grid" },
      el(
        "button",
        { type: "button", className: "quick-card", onClick: () => callbacks.onScan({ mode: "demo" }) },
        el("strong", {}, "Laboratório de demonstração"),
        el("small", {}, "Abre um alvo de exemplo com 17 falhas reais para explorar correções e relatórios.")
      ),
      el(
        "button",
        { type: "button", className: "quick-card", onClick: () => callbacks.onScan({ mode: "self" }) },
        el("strong", {}, "Auto-auditoria do HexWard"),
        el("small", {}, "Executa a varredura sobre o próprio código-fonte do HexWard 2.0 (100/100 A+).")
      )
    )
  );

  root.append(
    topbar,
    el(
      "main",
      { className: "home-wrap" },
      el(
        "div",
        { className: "home-hero" },
        el("h1", {}, "Selecione um projeto para auditar"),
        el("p", {}, "Aponte uma pasta local ou um repositório público do GitHub para mapear vulnerabilidades, segredos, dependências e correções verificadas.")
      ),
      launcher,
      recentSec,
      examplesSec
    )
  );

  paintActiveTab();
}
