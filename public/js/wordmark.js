import { svgEl } from "./dom.js";

/**
 * Logotipo vetorial geometrico customizado HEXWARD (sem depender de fontes externas bloqueadas por CSP).
 * Desenha o escudo hexagonal tatico + letras angulares H E X W A R D sob medida.
 */
export function createBrandWordmark(height = 24) {
  const width = Math.round(height * 6.5);
  return svgEl(
    "svg",
    {
      class: "brand-wordmark-svg",
      width: String(width),
      height: String(height),
      viewBox: "0 0 234 36",
      fill: "none",
      role: "img",
      "aria-label": "HEXWARD",
    },
    // Escudo Hexagonal Duplo com nucleo ativo
    svgEl("polygon", {
      points: "18,2 32,10 32,26 18,34 4,26 4,10",
      fill: "rgba(59,130,246,0.16)",
      stroke: "#3b82f6",
      "stroke-width": "2.2",
    }),
    svgEl("polygon", {
      points: "18,8 26.5,13 26.5,23 18,28 9.5,23 9.5,13",
      fill: "none",
      stroke: "#38bdf8",
      "stroke-width": "1.1",
      "stroke-dasharray": "2.5 2",
    }),
    svgEl("circle", { cx: "18", cy: "18", r: "3.2", fill: "#38bdf8", class: "brand-core-pulse" }),

    // Tipografia vetorial proprietaria: H E X W A R D
    svgEl(
      "g",
      {
        stroke: "currentColor",
        "stroke-width": "2.8",
        "stroke-linecap": "square",
        "stroke-linejoin": "miter",
      },
      // H
      svgEl("path", { d: "M44 10V26M56 10V26M44 18H56" }),
      // E (corte tecnico no meio)
      svgEl("path", { d: "M77 10H65V26H77M65 18H74" }),
      // X (destaque ciano/azul cibernetico)
      svgEl("path", { d: "M84 10L98 26M98 10L84 26", stroke: "#3b82f6", "stroke-width": "3" }),
      // W (geometria angulada)
      svgEl("path", { d: "M106 10L110 26L116 15L122 26L126 10" }),
      // A (topo chanfrado)
      svgEl("path", { d: "M133 26L139 10H143L149 26M135.5 20.5H146.5" }),
      // R
      svgEl("path", { d: "M157 26V10H167L170 13V16.5L167 19H157M164 19L170.5 26" }),
      // D (chanfro geometrico direito)
      svgEl("path", { d: "M179 10V26H188.5L193 21.5V14.5L188.5 10H179Z" })
    )
  );
}
