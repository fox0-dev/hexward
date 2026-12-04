import { el, svgEl } from "./dom.js";

/**
 * Logotipo HEXWARD em perfeito esquadro:
 * Escudo hexagonal geometrico simetrico + tipografia alinhada por hinting nativo na mesma linha de base.
 */
export function createBrandWordmark(height = 24) {
  const iconSize = Math.round(height * 1.05);
  const fontSize = Math.round(height * 0.72);

  const shield = svgEl(
    "svg",
    {
      class: "brand-shield-svg",
      width: String(iconSize),
      height: String(iconSize),
      viewBox: "0 0 32 32",
      fill: "none",
      "aria-hidden": "true",
    },
    svgEl("polygon", {
      points: "16,2 29,9.5 29,22.5 16,30 3,22.5 3,9.5",
      fill: "rgba(59,130,246,0.16)",
      stroke: "#3b82f6",
      "stroke-width": "2.2",
      "stroke-linejoin": "round",
    }),
    svgEl("polygon", {
      points: "16,7.5 24,12 24,20 16,24.5 8,20 8,12",
      fill: "none",
      stroke: "#38bdf8",
      "stroke-width": "1.2",
      "stroke-dasharray": "2.5 2",
      "stroke-linejoin": "round",
    }),
    svgEl("circle", {
      cx: "16",
      cy: "16",
      r: "3",
      fill: "#38bdf8",
      class: "brand-core-pulse",
    })
  );

  const text = el(
    "span",
    {
      className: "brand-wordmark-text",
      style: undefined,
    },
    "HE",
    el("span", { className: "brand-wordmark-x" }, "X"),
    "WARD"
  );
  text.dataset.size = fontSize >= 18 ? "lg" : "sm";

  return el("span", { className: "brand-wordmark-wrap", role: "img", "aria-label": "HEXWARD" }, shield, text);
}
