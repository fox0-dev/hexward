import { svgEl } from "./dom.js";

const ICON_PATHS = {
  hexLogo: [
    ["polygon", { points: "12 2 21 7 21 17 12 22 3 17 3 7", stroke: "#3b82f6", "stroke-width": "2", fill: "rgba(59,130,246,0.16)" }],
    ["circle", { cx: "12", cy: "12", r: "3", fill: "#3b82f6" }],
  ],
  overview: [
    ["rect", { x: "3", y: "3", width: "7", height: "7", rx: "1.5" }],
    ["rect", { x: "14", y: "3", width: "7", height: "7", rx: "1.5" }],
    ["rect", { x: "3", y: "14", width: "7", height: "7", rx: "1.5" }],
    ["rect", { x: "14", y: "14", width: "7", height: "7", rx: "1.5" }],
  ],
  shield: [
    ["path", { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" }],
    ["path", { d: "M12 8v4" }],
    ["circle", { cx: "12", cy: "15.5", r: "0.8", fill: "currentColor" }],
  ],
  code: [
    ["polyline", { points: "16 18 22 12 16 6" }],
    ["polyline", { points: "8 6 2 12 8 18" }],
  ],
  layers: [
    ["polygon", { points: "12 2 2 7 12 12 22 7 12 2" }],
    ["polyline", { points: "2 17 12 22 22 17" }],
    ["polyline", { points: "2 12 12 17 22 12" }],
  ],
  package: [
    ["path", { d: "M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" }],
    ["polyline", { points: "3.3 7 12 12 20.7 7" }],
    ["line", { x1: "12", y1: "22", x2: "12", y2: "12" }],
  ],
  search: [
    ["circle", { cx: "11", cy: "11", r: "7" }],
    ["line", { x1: "21", y1: "21", x2: "16.65", y2: "16.65" }],
  ],
  cpu: [
    ["rect", { x: "4", y: "4", width: "16", height: "16", rx: "2" }],
    ["rect", { x: "9", y: "9", width: "6", height: "6" }],
    ["line", { x1: "9", y1: "1", x2: "9", y2: "4" }],
    ["line", { x1: "15", y1: "1", x2: "15", y2: "4" }],
    ["line", { x1: "9", y1: "20", x2: "9", y2: "23" }],
    ["line", { x1: "15", y1: "20", x2: "15", y2: "23" }],
  ],
  sun: [
    ["circle", { cx: "12", cy: "12", r: "4" }],
    ["line", { x1: "12", y1: "2", x2: "12", y2: "4" }],
    ["line", { x1: "12", y1: "20", x2: "12", y2: "22" }],
    ["line", { x1: "4.93", y1: "4.93", x2: "6.34", y2: "6.34" }],
    ["line", { x1: "17.66", y1: "17.66", x2: "19.07", y2: "19.07" }],
    ["line", { x1: "2", y1: "12", x2: "4", y2: "12" }],
    ["line", { x1: "20", y1: "12", x2: "22", y2: "12" }],
  ],
  download: [
    ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }],
    ["polyline", { points: "7 10 12 15 17 10" }],
    ["line", { x1: "12", y1: "15", x2: "12", y2: "3" }],
  ],
  play: [
    ["polygon", { points: "6 4 20 12 6 20 6 4", fill: "currentColor" }],
  ],
  git: [
    ["circle", { cx: "18", cy: "18", r: "3" }],
    ["circle", { cx: "6", cy: "6", r: "3" }],
    ["path", { d: "M6 9v12" }],
    ["path", { d: "M18 9a9 9 0 0 1-9 9" }],
  ],
  folder: [
    ["path", { d: "M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" }],
  ],
  spark: [
    ["path", { d: "M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z" }],
    ["path", { d: "M19 3v4M17 5h4" }],
  ],
};

export function icon(name, size = 16) {
  const shapes = ICON_PATHS[name] || ICON_PATHS.shield;
  const children = shapes.map(([tag, attrs]) => svgEl(tag, attrs));
  return svgEl(
    "svg",
    {
      class: "icon-svg",
      width: String(size),
      height: String(size),
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.8",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    },
    children
  );
}
