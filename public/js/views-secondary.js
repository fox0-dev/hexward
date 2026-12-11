import { $, $$, clearNode, el, svgSingleBar } from "./dom.js";
import { icon } from "./icons.js";
import { openFindings, state } from "./state.js";
import { renderFindings, renderOverview, renderRail, updateTopbar } from "./views-main.js";

export function renderFiles() {
  const root = $('[data-view-panel="files"]');
  if (!root) return;
  clearNode(root);

  const map = new Map();
  for (const f of openFindings()) {
    if (!map.has(f.path)) map.set(f.path, { file: f.file, path: f.path, list: [], reach: 0 });
    const group = map.get(f.path);
    group.list.push(f);
    group.reach = Math.max(group.reach, f.reach);
  }

  const files = [...map.values()]
    .map((g) => ({ ...g, risk: g.list.reduce((sum, f) => sum + f.impact, 0) }))
    .sort((a, b) => b.risk - a.risk);
  const maxRisk = Math.max(1, ...files.map((f) => f.risk));

  root.appendChild(
    el(
      "header",
      { className: "page-head" },
      el("div", {}, el("h1", {}, "Arquivos"), el("p", {}, "Risco somado por impacto e alcance. Clique em um arquivo para filtrar os apontamentos.")),
      el("span", { className: "count-badge" }, `${files.length} arquivo${files.length === 1 ? "" : "s"} com achados`)
    )
  );

  const listCard = el("div", { className: "card file-list" });
  if (!files.length) {
    listCard.appendChild(
      el("div", { className: "empty-state" }, icon("shield"), el("strong", {}, "Nenhum arquivo com risco"), el("p", {}, "Tudo corrigido nesta varredura."))
    );
  } else {
    for (const g of files) {
      const sevs = ["critical", "high", "medium", "low"].filter((s) => g.list.some((f) => f.severity === s));
      const pct = (g.risk / maxRisk) * 100;
      listCard.appendChild(
        el(
          "div",
          { className: "file-row", "data-action": "open-file", "data-file": g.path, tabindex: "0" },
          el(
            "div",
            { className: "file-main" },
            el("div", { className: "file-ico" }, icon("file")),
            el("div", { className: "file-text" }, el("div", { className: "file-name" }, g.file), el("div", { className: "file-path" }, g.path))
          ),
          el(
            "div",
            { className: "col-count file-count" },
            el("b", {}, g.list.length),
            ` achado${g.list.length === 1 ? "" : "s"}`,
            el("div", { className: "file-sevs" }, ...sevs.map((s) => el("i", { className: s })))
          ),
          el("div", { className: "col-reach file-count" }, g.reach ? `${g.reach} rota${g.reach === 1 ? "" : "s"}` : el("span", { className: "muted" }, "—")),
          el(
            "div",
            { className: "col-risk risk-wrap" },
            el("div", { className: "risk-bar" }, svgSingleBar(pct, `seg-${sevs[0] || "low"}`, 5)),
            el("span", { className: "risk-val" }, g.risk)
          ),
          el("div", { className: "cell-arrow" }, icon("chevron-right"))
        )
      );
    }
  }
  root.appendChild(listCard);
}

export function renderReports() {
  const root = $('[data-view-panel="reports"]');
  if (!root) return;
  clearNode(root);

  const cards = [
    { id: "sarif", iconName: "shield", name: "SARIF 2.1.0", tag: ".sarif", desc: "Para GitHub Code Scanning, VS Code e qualquer leitor SARIF." },
    { id: "cyclonedx", iconName: "package", name: "CycloneDX 1.5", tag: ".json", desc: "Inventário oficial SBOM de componentes e dependências para auditoria." },
    { id: "html", iconName: "file", name: "Relatório executivo", tag: ".html", desc: "Documento autocontido com score, evolução da sessão, achados e evidências." },
    { id: "md", iconName: "terminal", name: "Resumo para PR", tag: ".md", desc: "Tabela enxuta para colar no pull request ou no chat do time." },
    { id: "svg", iconName: "sparkle", name: "Selo de Score SVG", tag: ".svg", desc: "Badge vetorial dinâmico com nota e conceito para exibir no README." },
    { id: "precommit", iconName: "branch", name: "Proteção Git Pre-Commit", tag: "hook", desc: "Instala em 1 clique o hook local que bloqueia commits com falhas críticas.", action: "guard-precommit", btnLabel: "Instalar no Git" },
  ];

  root.appendChild(
    el("header", { className: "page-head" }, el("div", {}, el("h1", {}, "Relatórios"), el("p", {}, "Exporte os resultados para o seu fluxo. Tudo gerado localmente pelo motor do HexWard.")))
  );

  root.appendChild(
    el(
      "div",
      { className: "reports-grid" },
      ...cards.map((c) =>
        el(
          "article",
          { className: "card report-card" },
          el("div", { className: "report-top" }, el("div", { className: "report-icon" }, icon(c.iconName)), el("span", { className: "format-tag" }, c.tag)),
          el("h3", {}, c.name),
          el("p", {}, c.desc),
          el(
            "div",
            { className: "report-actions" },
            c.action
              ? el("button", { type: "button", className: "btn sm ghost", "data-action": c.action }, icon("shield"), c.btnLabel)
              : el("button", { type: "button", className: "btn sm ghost", "data-action": "export", "data-format": c.id }, icon("download"), "Baixar")
          )
        )
      )
    )
  );

  root.appendChild(
    el(
      "article",
      { className: "card pipeline-card" },
      el("h3", {}, "Pipeline em 30 segundos"),
      el("p", { className: "sub" }, "Gere o SARIF e envie para o Code Scanning no mesmo passo."),
      el(
        "pre",
        { className: "snippet" },
        el("button", { type: "button", className: "copy-btn", "data-action": "copy-ci" }, icon("copy"), "Copiar"),
        el("span", { className: "cm" }, "# instala, varre e reprova o build se houver risco alto"),
        "\nnpx hexward scan . --format sarif --out hexward.sarif ",
        el("span", { className: "fl" }, "--fail-on high"),
        "\n\n",
        el("span", { className: "cm" }, "# envia o resultado para o GitHub Code Scanning"),
        "\ngh api repos/{owner}/{repo}/code-scanning/sarifs -f sarif=@hexward.sarif"
      )
    )
  );
}

const VIEW_TITLES = {
  overview: "Visão geral",
  findings: "Apontamentos",
  files: "Arquivos",
  reports: "Relatórios",
};

export function setView(view, silent = false) {
  state.view = VIEW_TITLES[view] ? view : "overview";
  for (const panel of $$("[data-view-panel]")) {
    panel.hidden = panel.dataset.viewPanel !== state.view;
  }
  renderRail();
  if (state.view === "overview") renderOverview();
  else if (state.view === "findings") renderFindings();
  else if (state.view === "files") renderFiles();
  else if (state.view === "reports") renderReports();
  if (!silent) window.scrollTo({ top: 0, behavior: "instant" });
  document.title = `HexWard — ${VIEW_TITLES[state.view]}`;
}

export function renderAll() {
  updateTopbar();
  renderRail();
  renderOverview();
  renderFindings();
  renderFiles();
  renderReports();
  setView(state.view, true);
}
