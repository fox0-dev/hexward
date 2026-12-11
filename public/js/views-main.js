import { $, $$, clearNode, el, svgEl, svgSingleBar, svgStackedBar } from "./dom.js";
import { icon } from "./icons.js";
import {
  ago,
  computeBreakdown,
  counts,
  filteredFindings,
  findingTitle,
  fmtReach,
  grade,
  gradeClass,
  liveAreas,
  openFindings,
  ringClass,
  score,
  sessionDelta,
  SEV,
  sortFindings,
  state,
  STATUS,
} from "./state.js";

export function updateLastScan() {
  const label = $("#last-scan");
  if (label) label.textContent = state.scanning ? "varrendo…" : ago(state.scanAt);
}

export function updateTopbar() {
  const nameEl = $("#project-name");
  const branchEl = $("#project-branch");
  if (nameEl) nameEl.textContent = state.project.name;
  if (branchEl) branchEl.textContent = state.project.branch;

  const sentinelBtn = $("#sentinel-btn");
  const sentinelLbl = $("#sentinel-label");
  const isRemote = Boolean(state.report && /^https?:\/\//i.test(state.report.targetPath));
  if (sentinelBtn && sentinelLbl) {
    sentinelBtn.hidden = isRemote;
    sentinelBtn.classList.toggle("is-paused", !state.sentinelEnabled);
    sentinelLbl.textContent = state.sentinelEnabled ? "Sentinela ativa" : "Sentinela pausada";
  }
  updateLastScan();
}

export function renderRail() {
  const openCount = openFindings().length;
  const badgeEl = $("#rail-count");
  if (badgeEl) {
    badgeEl.textContent = String(openCount);
    badgeEl.classList.toggle("is-clean", openCount === 0);
  }
  for (const btn of $$(".rail-item[data-view]")) {
    btn.classList.toggle("is-active", btn.dataset.view === state.view);
  }
}

function renderStatusOrSevBadge(f) {
  if (state.statusFilter === "all" && f.status !== "open") {
    return el("span", { className: `badge status-${f.status}` }, STATUS[f.status]);
  }
  return el("span", { className: `badge sev-${f.severity}` }, SEV[f.severity]);
}

function buildPriorityRow(f) {
  return el(
    "tr",
    { className: "finding-row", "data-action": "open-finding", "data-id": f.id, tabindex: "0" },
    el("td", {}, el("span", { className: `badge sev-${f.severity}` }, SEV[f.severity])),
    el(
      "td",
      { className: "cell-finding" },
      el("span", { className: "finding-title" }, findingTitle(f)),
      f.reach ? el("span", { className: "reach reach-inline" }, fmtReach(f.reach)) : null
    ),
    el("td", { className: "cell-file" }, `${f.file}:${f.line}`),
    el("td", { className: "cell-impact" }, `+${f.impact}`),
    el("td", { className: "cell-arrow" }, icon("chevron-right"))
  );
}

function buildFindingRow(f) {
  const checked = state.selected.has(f.id);
  const rowCls = `finding-row${f.status !== "open" ? " is-done" : ""}${checked ? " is-selected" : ""}`;
  return el(
    "tr",
    { className: rowCls, "data-action": "open-finding", "data-id": f.id, tabindex: "0" },
    el(
      "td",
      {},
      el("input", {
        className: "check",
        type: "checkbox",
        "data-select": f.id,
        checked,
        "aria-label": `Selecionar ${findingTitle(f)}`,
      })
    ),
    el("td", {}, renderStatusOrSevBadge(f)),
    el(
      "td",
      { className: "cell-finding" },
      el("span", { className: "finding-title title-block" }, findingTitle(f)),
      el("span", { className: "finding-sub" }, `${f.file}:${f.line}`, el("span", {}, f.category))
    ),
    el("td", { className: "cell-reach" }, f.reach ? el("span", { className: "reach" }, fmtReach(f.reach)) : el("span", { className: "muted" }, "—")),
    el("td", { className: "cell-impact" }, `+${f.impact}`),
    el("td", { className: "cell-arrow" }, icon("chevron-right"))
  );
}

function buildScoreCard(s, g, c, total, focus) {
  const circ = 326.73;
  const off = (circ * (1 - s / 100)).toFixed(2);
  const delta = sessionDelta();
  const segments = ["critical", "high", "medium", "low"].map((k) => ({
    key: k,
    pct: total > 0 ? (c[k] / total) * 100 : 0,
  }));
  const legendItems = ["critical", "high", "medium", "low"].map((sev) =>
    el("span", {}, el("i", { className: sev }), `${c[sev]} ${SEV[sev].toLowerCase()}${c[sev] === 1 ? "" : "s"}`)
  );

  const leadParagraph = focus
    ? el(
        "p",
        {},
        c.critical > 0 ? `Comece pelos ${c.critical} críticos. O maior risco está em ` : "O maior risco aberto está em ",
        el("code", {}, `${focus.file}:${focus.line}`),
        "."
      )
    : el("p", {}, "Nenhum apontamento em aberto. A última varredura passou limpa.");

  return el(
    "article",
    { className: "card score-card" },
    el(
      "div",
      { className: "score-visual" },
      svgEl(
        "svg",
        { class: "ring", viewBox: "0 0 120 120", "aria-hidden": "true" },
        svgEl("circle", { class: "ring-track", cx: 60, cy: 60, r: 52 }),
        svgEl("circle", { class: `ring-value ${ringClass(s)}`, cx: 60, cy: 60, r: 52, "stroke-dasharray": circ, "stroke-dashoffset": off })
      ),
      el("div", { className: "score-num" }, el("strong", {}, s), el("span", {}, "de 100"))
    ),
    el(
      "div",
      { className: "score-copy" },
      el(
        "div",
        { className: "score-kicker" },
        el("span", { className: `grade ${gradeClass(g)}` }, `Conceito ${g}`),
        el("span", { className: "score-delta" }, delta > 0 ? `+${delta} pts nesta sessão` : `${c.critical} críticos abertos`)
      ),
      el("h2", {}, `${total} problema${total === 1 ? "" : "s"} em aberto`),
      leadParagraph,
      el("div", { className: "sev-bar", role: "img", "aria-label": "Distribuição por severidade" }, svgStackedBar(segments, 6)),
      el("div", { className: "sev-legend" }, ...legendItems),
      el(
        "div",
        { className: "score-actions" },
        c.critical > 0
          ? el("button", { type: "button", className: "btn primary", "data-action": "review-critical" }, `Revisar ${c.critical} crítico${c.critical === 1 ? "" : "s"}`)
          : el("button", { type: "button", className: "btn primary", "data-action": "all-findings" }, total ? `Revisar ${total} abertos` : "Ver apontamentos"),
        el("button", { type: "button", className: "btn ghost", "data-action": "all-findings" }, `Ver todos os ${total}`),
        state.rollbackCount > 0
          ? el("button", { type: "button", className: "btn ghost", "data-action": "rollback" }, icon("undo"), `Desfazer (${state.rollbackCount})`)
          : null
      )
    )
  );
}

function buildFocusCard(focus) {
  if (!focus) {
    return el(
      "article",
      { className: "card focus-card" },
      el("div", { className: "focus-empty" }, icon("shield"), el("strong", {}, "Tudo em dia"), el("span", {}, "Nenhum risco em aberto nesta varredura."))
    );
  }
  return el(
    "article",
    { className: "card focus-card" },
    el("div", { className: "focus-head" }, el("span", { className: "card-label" }, "Foco recomendado"), el("span", { className: "mono" }, focus.cwe)),
    el("span", { className: `badge sev-${focus.severity}` }, SEV[focus.severity]),
    el("h3", {}, findingTitle(focus)),
    el("p", { className: "focus-meta" }, icon("file"), el("span", { className: "mono" }, `${focus.file}:${focus.line}`), el("span", { className: "sep" }, "·"), fmtReach(focus.reach)),
    el("div", { className: "focus-impact" }, el("span", {}, "Impacto ao corrigir"), el("strong", {}, `+${focus.impact} pts`)),
    el("button", { type: "button", className: "btn primary wide", "data-action": "open-finding", "data-id": focus.id }, "Corrigir agora ", icon("arrow-right")),
    el("p", { className: "shield-note focus-note" }, icon("shield"), "Correção verificada com rollback automático.")
  );
}

export function renderOverview() {
  const root = $('[data-view-panel="overview"]');
  if (!root) return;
  clearNode(root);

  const c = counts();
  const openList = sortFindings(openFindings());
  const total = openList.length;
  const s = score();
  const g = grade(s);
  const focus = openList[0] || null;
  const nonCritScore = computeBreakdown(openList.filter((f) => f.severity !== "critical")).overall;
  const projected = Math.max(s, nonCritScore);

  const areaRows = liveAreas().map((a) => {
    const tone = a.value >= 80 ? "ok" : a.value >= 50 ? "warn" : "bad";
    return el("div", { className: "area-row" }, el("span", {}, a.label), el("div", { className: "area-bar" }, svgSingleBar(a.value, tone, 5)), el("strong", {}, a.value));
  });

  const priorityRows = openList.slice(0, 6).map(buildPriorityRow);
  const emptyRow = el("tr", {}, el("td", { colspan: "5" }, el("div", { className: "empty-state" }, el("strong", {}, "Nada em aberto"), el("p", {}, "Os apontamentos corrigidos saem desta lista."))));

  root.appendChild(
    el(
      "header",
      { className: "page-head" },
      el("div", {}, el("h1", {}, "Visão geral"), el("p", {}, `${state.project.files} arquivos · ${state.project.lines} linhas · ${state.project.routes} rotas · varredura em ${state.project.duration}`)),
      el("button", { type: "button", className: "btn ghost", "data-action": "nav", "data-view": "reports" }, icon("download"), "Exportar relatório")
    )
  );

  root.appendChild(
    el(
      "div",
      { className: "overview-grid" },
      buildScoreCard(s, g, c, total, focus),
      buildFocusCard(focus),
      el(
        "article",
        { className: "card priority-card" },
        el("div", { className: "card-head" }, el("h3", {}, "Prioridades"), el("button", { type: "button", className: "link-btn", "data-action": "all-findings" }, "Ver todos ", icon("arrow-right"))),
        el(
          "div",
          { className: "table-scroll" },
          el(
            "table",
            { className: "data-table" },
            el("thead", {}, el("tr", {}, el("th", {}, "Severidade"), el("th", {}, "Achado"), el("th", {}, "Arquivo"), el("th", {}, "Impacto"), el("th", {}))),
            el("tbody", {}, ...(priorityRows.length ? priorityRows : [emptyRow]))
          )
        )
      ),
      el(
        "article",
        { className: "card areas-card" },
        el("div", { className: "card-head plain" }, el("h3", {}, "Score por área"), el("span", { className: "sub-note" }, "última varredura")),
        el("div", { className: "area-list" }, ...areaRows),
        el("p", { className: "areas-foot" }, "O score geral combina código, segredos, estrutura e dependências. Corrigir um crítico costuma mover mais pontos que vários baixos."),
        c.critical > 0
          ? el("div", { className: "areas-projection" }, el("span", {}, `Se corrigir os ${c.critical} críticos`), el("strong", {}, `${s} → ${projected}`))
          : el("div", { className: "areas-projection" }, el("span", {}, "Nenhum crítico em aberto"), el("strong", {}, "Continuar assim"))
      )
    )
  );
}

export function renderChips() {
  const wrap = $("#filter-chips");
  if (!wrap) return;
  clearNode(wrap);
  const pool = state.findings.filter((f) => (state.statusFilter === "open" ? f.status === "open" : true));
  const defs = [
    { id: "all", label: "Todos", count: pool.length },
    { id: "critical", label: "Críticos", count: pool.filter((f) => f.severity === "critical").length },
    { id: "high", label: "Altos", count: pool.filter((f) => f.severity === "high").length },
    { id: "medium", label: "Médios", count: pool.filter((f) => f.severity === "medium").length },
    { id: "low", label: "Baixos", count: pool.filter((f) => f.severity === "low").length },
  ];
  for (const d of defs) {
    const active = d.id === "all" ? state.severityFilter.size === 0 : state.severityFilter.has(d.id);
    wrap.appendChild(
      el("button", { type: "button", className: `chip${active ? " active" : ""}`, "data-action": "filter-sev", "data-sev": d.id }, d.label, " ", el("b", {}, d.count))
    );
  }
}

export function syncSelectionUI() {
  for (const tr of $$("#findings-tbody tr.finding-row")) {
    const cb = tr.querySelector("[data-select]");
    const on = cb ? state.selected.has(cb.dataset.select) : false;
    tr.classList.toggle("is-selected", on);
    if (cb) cb.checked = on;
  }
  const bar = $("#bulk-bar");
  if (bar) {
    bar.hidden = state.selected.size === 0;
    const countEl = $("#bulk-count");
    if (countEl && state.selected.size) {
      countEl.textContent = `${state.selected.size} selecionado${state.selected.size === 1 ? "" : "s"}`;
    }
  }
  const all = $("#select-all");
  if (all) {
    const ids = filteredFindings().map((f) => f.id);
    all.checked = ids.length > 0 && ids.every((id) => state.selected.has(id));
    all.indeterminate = ids.some((id) => state.selected.has(id)) && !all.checked;
  }
}

export function fillFindingsTable() {
  const tbody = $("#findings-tbody");
  if (!tbody) return;
  const list = filteredFindings();
  clearNode(tbody);
  for (const f of list) tbody.appendChild(buildFindingRow(f));

  const emptyBox = $("#findings-empty");
  const tableEl = tbody.closest("table");
  if (emptyBox) emptyBox.hidden = list.length > 0;
  if (tableEl) tableEl.hidden = list.length === 0;

  const foot = $("#findings-foot");
  if (foot) {
    clearNode(foot);
    const filterLabel = state.severityFilter.size ? [...state.severityFilter].map((s) => SEV[s]).join(", ") : "todos";
    foot.appendChild(el("span", {}, `Mostrando ${list.length} de ${state.findings.length} · ${filterLabel}`));
    foot.appendChild(
      el("button", { type: "button", "data-action": "toggle-status" }, state.statusFilter === "open" ? "Mostrar corrigidos e ignorados" : "Mostrar apenas abertos")
    );
  }

  const openBadge = $("#open-count");
  if (openBadge) openBadge.textContent = `${openFindings().length} abertos`;
  renderRail();
  renderChips();
  syncSelectionUI();

  const q = $("#finding-search");
  if (q && document.activeElement !== q && q.value !== state.search) q.value = state.search;
  $(".search-clear")?.classList.toggle("hidden", !state.search);
}

export function renderFindings() {
  const root = $('[data-view-panel="findings"]');
  if (!root) return;
  clearNode(root);
  const cats = [...new Set(state.findings.map((f) => f.category))];

  root.appendChild(
    el(
      "header",
      { className: "page-head" },
      el("div", {}, el("div", { className: "title-row" }, el("h1", {}, "Apontamentos"), el("span", { className: "count-badge", id: "open-count" }, `${openFindings().length} abertos`)), el("p", {}, "Revise a evidência, aplique a correção e acompanhe o score.")),
      el("button", { type: "button", className: "btn ghost", "data-action": "nav", "data-view": "reports" }, icon("download"), "Exportar")
    )
  );

  root.appendChild(
    el(
      "div",
      { className: "card filters-card" },
      el(
        "div",
        { className: "search-field" },
        icon("search"),
        el("input", { id: "finding-search", type: "search", placeholder: "Buscar por título, arquivo ou CWE…", value: state.search, autocomplete: "off" }),
        el("button", { type: "button", className: `search-clear${state.search ? "" : " hidden"}`, "data-action": "clear-search", "aria-label": "Limpar busca" }, icon("x"))
      ),
      el(
        "div",
        { className: "filter-row" },
        el("div", { className: "chip-group", id: "filter-chips", role: "group", "aria-label": "Filtrar por severidade" }),
        el(
          "div",
          { className: "selects" },
          el(
            "select",
            { className: "select", id: "category-filter", "aria-label": "Categoria" },
            el("option", { value: "all", selected: state.category === "all" }, "Todas as categorias"),
            ...cats.map((c) => el("option", { value: c, selected: state.category === c }, c))
          ),
          el(
            "select",
            { className: "select", id: "sort-filter", "aria-label": "Ordenar" },
            el("option", { value: "severity", selected: state.sort === "severity" }, "Severidade"),
            el("option", { value: "impact", selected: state.sort === "impact" }, "Impacto"),
            el("option", { value: "file", selected: state.sort === "file" }, "Arquivo")
          )
        )
      )
    )
  );

  root.appendChild(
    el(
      "div",
      { className: "bulk-bar", id: "bulk-bar", hidden: true },
      el("strong", { id: "bulk-count" }, "0 selecionados"),
      el(
        "div",
        { className: "bulk-actions" },
        el("button", { type: "button", className: "btn sm ghost", "data-action": "bulk-ignore" }, icon("trash"), "Ignorar"),
        el("button", { type: "button", className: "btn sm primary", "data-action": "bulk-fix" }, icon("check"), "Corrigir"),
        el("button", { type: "button", className: "btn sm ghost", "data-action": "bulk-clear" }, "Limpar")
      )
    )
  );

  root.appendChild(
    el(
      "div",
      { className: "card findings-card" },
      el(
        "div",
        { className: "table-scroll" },
        el(
          "table",
          { className: "data-table" },
          el(
            "thead",
            {},
            el(
              "tr",
              {},
              el("th", {}, el("input", { className: "check", id: "select-all", type: "checkbox", "aria-label": "Selecionar todos" })),
              el("th", {}, "Severidade"),
              el("th", {}, "Apontamento"),
              el("th", { className: "col-reach" }, "Alcance"),
              el("th", {}, "Impacto"),
              el("th", {})
            )
          ),
          el("tbody", { id: "findings-tbody" })
        )
      ),
      el(
        "div",
        { id: "findings-empty", className: "empty-state", hidden: true },
        icon("search"),
        el("strong", {}, "Nenhum apontamento com esses filtros"),
        el("p", {}, "Ajuste a busca ou limpe os filtros para ver todos."),
        el("button", { type: "button", className: "btn sm ghost", "data-action": "clear-filters" }, "Limpar filtros")
      ),
      el("div", { className: "table-foot", id: "findings-foot" })
    )
  );

  fillFindingsTable();
}
