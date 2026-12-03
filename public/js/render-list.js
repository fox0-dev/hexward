import { clearNode, el, svgEl } from "./dom.js";

function scoreColorHex(score) {
  if (score >= 90) return "#22c55e";
  if (score >= 75) return "#38bdf8";
  if (score >= 55) return "#eab308";
  return "#e85d75";
}

function createScoreRing(score, grade) {
  const radius = 29;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const stroke = scoreColorHex(score);

  const svg = svgEl(
    "svg",
    { width: "72", height: "72", viewBox: "0 0 72 72" },
    svgEl("circle", {
      cx: "36",
      cy: "36",
      r: String(radius),
      fill: "none",
      stroke: "#212938",
      "stroke-width": "6",
    }),
    svgEl("circle", {
      cx: "36",
      cy: "36",
      r: String(radius),
      fill: "none",
      stroke,
      "stroke-width": "6",
      "stroke-linecap": "round",
      "stroke-dasharray": circumference.toFixed(1),
      "stroke-dashoffset": offset.toFixed(1),
      transform: "rotate(-90 36 36)",
    })
  );

  return el(
    "div",
    { className: "score-ring-wrap" },
    svg,
    el(
      "div",
      { className: "score-ring-label" },
      el("span", { className: "score-grade" }, grade),
      el("span", { className: "score-num" }, `${score}/100`)
    )
  );
}

function createDomainBar(label, value) {
  const barSvg = svgEl(
    "svg",
    { width: "100%", height: "6", viewBox: "0 0 100 6", preserveAspectRatio: "none" },
    svgEl("rect", { x: "0", y: "0", width: "100", height: "6", rx: "3", fill: "#0b0e14" }),
    svgEl("rect", { x: "0", y: "0", width: String(Math.max(2, value)), height: "6", rx: "3", fill: scoreColorHex(value) })
  );

  return el(
    "div",
    { className: "domain-item" },
    el(
      "div",
      { className: "domain-row-head" },
      el("span", { className: "domain-name" }, label),
      el("span", { className: "domain-val" }, `${value}%`)
    ),
    barSvg
  );
}

export function renderSummaryStrip(container, report, activeSevFilter, onSelectSev) {
  clearNode(container);
  const s = report.summary;

  const scorePanel = el(
    "div",
    { className: "metric-panel score-panel" },
    createScoreRing(report.score.overall, report.score.grade),
    el(
      "div",
      {},
      el("div", { className: "score-meta-title" }, report.targetName),
      el("div", { className: "score-meta-sub" }, `${s.totalFiles} arq · ${s.totalLines} linhas · ${s.durationMs}ms`)
    )
  );

  const domainsPanel = el(
    "div",
    { className: "metric-panel domains-grid" },
    createDomainBar("SAST / OWASP", report.score.security),
    createDomainBar("Segredos", report.score.secrets),
    createDomainBar("Arquitetura", report.score.architecture),
    createDomainBar("Dependencias", report.score.dependencies)
  );

  const severities = [
    { key: "critical", label: "Critico", cls: "text-critical", count: s.bySeverity.critical },
    { key: "high", label: "Alto", cls: "text-high", count: s.bySeverity.high },
    { key: "medium", label: "Medio", cls: "text-medium", count: s.bySeverity.medium },
    { key: "low", label: "Baixo", cls: "text-low", count: s.bySeverity.low },
  ];

  const sevBoxes = severities.map((item) =>
    el(
      "button",
      {
        type: "button",
        className: `sev-box${activeSevFilter === item.key ? " active" : ""}`,
        onClick: () => onSelectSev(activeSevFilter === item.key ? "all" : item.key),
      },
      el("span", { className: `sev-count ${item.cls}` }, String(item.count)),
      el("span", { className: "sev-label" }, item.label)
    )
  );

  const sevPanel = el("div", { className: "metric-panel" }, el("div", { className: "sev-grid" }, sevBoxes));

  container.appendChild(scorePanel);
  container.appendChild(domainsPanel);
  container.appendChild(sevPanel);
}

export function renderFindingsList(container, findings, selectedId, onSelect) {
  clearNode(container);

  if (findings.length === 0) {
    container.appendChild(
      el("div", { className: "empty-box" }, "Nenhum achado corresponde aos filtros atuais.")
    );
    return;
  }

  for (const f of findings) {
    const row = el(
      "div",
      {
        className: `finding-row${f.id === selectedId ? " selected" : ""}`,
        onClick: () => onSelect(f.id),
      },
      el(
        "div",
        { className: "finding-row-top" },
        el("span", { className: `badge-sev badge-${f.severity}` }, f.severity),
        el("span", { className: "finding-rule" }, f.ruleId)
      ),
      el("div", { className: "finding-row-title" }, f.title),
      el("div", { className: "finding-row-loc" }, `${f.file}:${f.line}`)
    );
    container.appendChild(row);
  }
}

export function renderHotspotsTable(container, hotspots) {
  clearNode(container);
  if (!hotspots.length) {
    container.appendChild(el("div", { className: "empty-box" }, "Nenhum arquivo de codigo analisado."));
    return;
  }

  const rows = hotspots.map((h) =>
    el(
      "tr",
      {},
      el("td", { className: "mono-cell" }, h.file),
      el("td", {}, h.language),
      el("td", { className: "mono-cell" }, String(h.lines)),
      el("td", { className: "mono-cell" }, String(h.codeLines)),
      el(
        "td",
        { className: `mono-cell ${h.maxFunctionComplexity > 20 ? "text-high" : "text-ok"}` },
        `${h.maxFunctionComplexity}${h.maxFunctionName ? ` (${h.maxFunctionName})` : ""}`
      )
    )
  );

  container.appendChild(
    el(
      "table",
      { className: "data-table" },
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          el("th", {}, "Arquivo"),
          el("th", {}, "Linguagem"),
          el("th", {}, "Linhas Totais"),
          el("th", {}, "Linhas de Codigo"),
          el("th", {}, "Complexidade Max.")
        )
      ),
      el("tbody", {}, rows)
    )
  );
}

export function renderDuplicatesTable(container, duplicates) {
  clearNode(container);
  if (!duplicates.length) {
    container.appendChild(el("div", { className: "empty-box" }, "Nenhum bloco duplicado detectado."));
    return;
  }

  const rows = duplicates.map((d) =>
    el(
      "tr",
      {},
      el("td", { className: "mono-cell" }, `${d.firstFile}:${d.firstStartLine}`),
      el("td", { className: "mono-cell" }, `${d.secondFile}:${d.secondStartLine}`),
      el("td", { className: "mono-cell" }, `${d.linesCount} linhas`),
      el("td", { className: "mono-cell" }, d.preview)
    )
  );

  container.appendChild(
    el(
      "table",
      { className: "data-table" },
      el(
        "thead",
        {},
        el("tr", {}, el("th", {}, "Origem A"), el("th", {}, "Origem B"), el("th", {}, "Tamanho"), el("th", {}, "Amostra"))
      ),
      el("tbody", {}, rows)
    )
  );
}

export function renderVulnerabilitiesTable(container, vulns) {
  clearNode(container);
  if (!vulns.length) {
    container.appendChild(
      el("div", { className: "empty-box" }, "Nenhuma vulnerabilidade OSV conhecida detectada nas dependencias.")
    );
    return;
  }

  const rows = vulns.map((v) =>
    el(
      "tr",
      {},
      el("td", {}, el("span", { className: `badge-sev badge-${v.severity}` }, v.severity)),
      el("td", { className: "mono-cell" }, v.id),
      el("td", { className: "mono-cell" }, `${v.packageName}@${v.version}`),
      el("td", { className: "mono-cell" }, v.fixedVersion || "-"),
      el("td", {}, v.summary)
    )
  );

  container.appendChild(
    el(
      "table",
      { className: "data-table" },
      el(
        "thead",
        {},
        el("tr", {}, el("th", {}, "Sev"), el("th", {}, "Advisory ID"), el("th", {}, "Pacote"), el("th", {}, "Correcao"), el("th", {}, "Resumo"))
      ),
      el("tbody", {}, rows)
    )
  );
}
