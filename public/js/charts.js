import { el, svgEl } from "./dom.js";

const SEV_WEIGHTS = { critical: 26, high: 14, medium: 6, low: 2, info: 0 };

const LANG_COLORS = {
  TypeScript: "#3178c6",
  JavaScript: "#f7df1e",
  Python: "#3572A5",
  HTML: "#e34c26",
  CSS: "#663399",
  PowerShell: "#5391fe",
  Shell: "#89e051",
  SQL: "#e38c00",
  Dockerfile: "#38bdf8",
};

export function scoreColor(score) {
  if (score >= 90) return "#10b981";
  if (score >= 75) return "#38bdf8";
  if (score >= 55) return "#eab308";
  return "#f43f5e";
}

export function simulateScore(findings, mitigatedIds) {
  const active = findings.filter((f) => !mitigatedIds.has(f.id));
  const pen = (cats) => {
    let sum = 0;
    for (const f of active) {
      if (cats.includes(f.category)) sum += SEV_WEIGHTS[f.severity] || 0;
    }
    return Math.max(0, Math.min(100, 100 - Math.min(100, sum)));
  };

  const security = pen(["sast"]);
  const secrets = pen(["secrets"]);
  const architecture = pen(["architecture", "duplication"]);
  const dependencies = pen(["dependencies"]);
  const overall =
    active.length === 0
      ? 100
      : Math.round(security * 0.38 + secrets * 0.3 + architecture * 0.18 + dependencies * 0.14);

  let grade = "F";
  if (overall >= 97) grade = "A+";
  else if (overall >= 90) grade = "A";
  else if (overall >= 80) grade = "B";
  else if (overall >= 65) grade = "C";
  else if (overall >= 50) grade = "D";

  return { overall, grade, security, secrets, architecture, dependencies };
}

export function createScoreGauge(score, grade) {
  const r = 44;
  const circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;
  const stroke = scoreColor(score);

  const svg = svgEl(
    "svg",
    { width: "108", height: "108", viewBox: "0 0 108 108" },
    svgEl("circle", { cx: "54", cy: "54", r: String(r), fill: "none", stroke: "rgba(148,163,184,0.16)", "stroke-width": "8" }),
    svgEl("circle", {
      class: "gauge-progress-arc",
      cx: "54",
      cy: "54",
      r: String(r),
      fill: "none",
      stroke,
      "stroke-width": "8",
      "stroke-linecap": "round",
      "stroke-dasharray": circ.toFixed(1),
      "stroke-dashoffset": offset.toFixed(1),
      transform: "rotate(-90 54 54)",
    })
  );

  return el(
    "div",
    { className: "gauge-box" },
    svg,
    el(
      "div",
      { className: "gauge-center" },
      el("span", { className: "gauge-grade" }, grade),
      el("span", { className: "gauge-score" }, `${score}/100`)
    )
  );
}

export function createRadarChart(scores, compact = false) {
  const axes = [
    { label: "SAST", val: scores.security },
    { label: "Keys", val: scores.secrets },
    { label: "Arq", val: scores.architecture },
    { label: "Deps", val: scores.dependencies },
    { label: "Geral", val: scores.overall },
  ];

  const svgW = compact ? 168 : 260;
  const svgH = compact ? 128 : 204;
  const cx = svgW / 2;
  const cy = svgH / 2 + 2;
  const maxR = compact ? 42 : 68;

  const pt = (idx, ratio) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / axes.length;
    const x = cx + Math.cos(angle) * maxR * ratio;
    const y = cy + Math.sin(angle) * maxR * ratio;
    return [x, y];
  };

  const rings = [0.33, 0.66, 1].map((level) => {
    const points = axes.map((_, i) => pt(i, level).map((n) => n.toFixed(1)).join(",")).join(" ");
    return svgEl("polygon", {
      points,
      fill: "none",
      stroke: "rgba(148,163,184,0.18)",
      "stroke-width": "1",
    });
  });

  const spokes = axes.map((_, i) => {
    const [x, y] = pt(i, 1);
    return svgEl("line", {
      x1: String(cx),
      y1: String(cy),
      x2: x.toFixed(1),
      y2: y.toFixed(1),
      stroke: "rgba(148,163,184,0.16)",
      "stroke-width": "1",
    });
  });

  const dataPts = axes.map((a, i) => pt(i, Math.max(0.08, a.val / 100)));
  const polyPoints = dataPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

  const labels = axes.map((a, i) => {
    const [x, y] = pt(i, 1.24);
    return svgEl(
      "text",
      {
        x: x.toFixed(1),
        y: y.toFixed(1),
        "text-anchor": "middle",
        "dominant-baseline": "middle",
        fill: "var(--text-secondary)",
        "font-size": "10.5",
        "font-family": "ui-monospace, monospace",
      },
      `${a.label} ${a.val}`
    );
  });

  const dots = dataPts.map(([x, y]) =>
    svgEl("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: "3", fill: "#3b82f6" })
  );

  const sweepWedge = svgEl(
    "g",
    { class: "radar-sweep-beam" },
    svgEl("path", {
      d: `M ${cx} ${cy} L ${cx} ${cy - maxR} A ${maxR} ${maxR} 0 0 1 ${(cx + maxR * 0.58).toFixed(1)} ${(cy - maxR * 0.81).toFixed(1)} Z`,
      fill: "rgba(56, 189, 248, 0.12)",
    }),
    svgEl("line", {
      x1: String(cx),
      y1: String(cy),
      x2: String(cx),
      y2: String(cy - maxR),
      stroke: "rgba(56, 189, 248, 0.55)",
      "stroke-width": "1.2",
    })
  );

  return el(
    "div",
    { className: "radar-wrap" },
    svgEl(
      "svg",
      { width: String(svgW), height: String(svgH), viewBox: `0 0 ${svgW} ${svgH}` },
      ...rings,
      ...spokes,
      compact ? null : sweepWedge,
      svgEl("polygon", {
        points: polyPoints,
        fill: "rgba(99,102,241,0.22)",
        stroke: "var(--accent, #6366f1)",
        "stroke-width": "2",
      }),
      ...dots,
      ...labels
    )
  );
}

export function createLanguageBar(languagesMap) {
  const entries = Object.entries(languagesMap || {}).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((acc, [, v]) => acc + v, 0) || 1;

  let cursor = 0;
  const rects = entries.map(([lang, count]) => {
    const w = Math.max(1.5, (count / total) * 100);
    const r = svgEl("rect", {
      x: cursor.toFixed(2),
      y: "0",
      width: w.toFixed(2),
      height: "8",
      fill: LANG_COLORS[lang] || "#64748b",
    });
    cursor += w;
    return r;
  });

  const legend = entries.slice(0, 6).map(([lang, count]) => {
    const pct = Math.round((count / total) * 100);
    const dot = svgEl("svg", { width: "8", height: "8", viewBox: "0 0 8 8" }, svgEl("circle", { cx: "4", cy: "4", r: "4", fill: LANG_COLORS[lang] || "#64748b" }));
    return el("span", { className: "lang-dot-item" }, dot, `${lang} ${pct}%`);
  });

  return el(
    "div",
    {},
    svgEl("svg", { width: "100%", height: "8", viewBox: "0 0 100 8", preserveAspectRatio: "none" }, ...rects),
    el("div", { className: "lang-legend" }, ...legend)
  );
}

export function createHotspotTreemap(filesIndex, onOpenFile, isSimple = false) {
  const items = (filesIndex || [])
    .filter((f) => f.lines > 0)
    .sort((a, b) => b.lines - a.lines)
    .slice(0, 16);

  if (items.length === 0) {
    return el("div", { className: "empty-placeholder" }, "Nenhum arquivo indexado.");
  }

  const tiles = items.map((item) => {
    let sevClass = "badge-ok";
    let sevText = isSimple ? "Limpo" : "OK";
    if (item.highestSeverity === "critical" || item.highestSeverity === "high") {
      sevClass = "badge-critical";
      sevText = `${item.findingsCount} alerta(s)`;
    } else if (item.findingsCount > 0 || item.maxComplexity > 18) {
      sevClass = "badge-medium";
      sevText = `${item.findingsCount} alerta(s)`;
    }

    const metaLabel = isSimple
      ? `${item.lines} linhas · ${item.language}`
      : `${item.lines} LOC · CC:${item.maxComplexity} · ${item.language}`;

    return el(
      "button",
      {
        type: "button",
        className: "file-map-tile",
        onClick: () => onOpenFile(item.file),
      },
      el(
        "div",
        { className: "tag-row" },
        el("strong", { className: "mono" }, item.file),
        el("span", { className: `badge-sev ${sevClass}` }, sevText)
      ),
      el("span", { className: "mono text-muted" }, metaLabel)
    );
  });

  return el("div", { className: "file-map-grid" }, ...tiles);
}
