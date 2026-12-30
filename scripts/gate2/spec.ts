/**
 * The five Pilot-5 cases and their placement counterfactuals (the structure stays
 * fixed; one synthetic mark moves so a known relationship and the gold answer change).
 * Artwork is anchored to named frozen geometry (line ids, panel ids) and turned
 * into stored numbers by Layout; gold answers come from gold.ts.
 */
import type { OracleModel } from "@dielinebench/oracles";
import { alongLine, Layout, type Item } from "./artwork";
import { goldAdjacency, goldPanelPairs, goldPreflight, goldRegionCrossings, goldStructuralReading, OTHER_PIECE_KEY, type Gold } from "./gold";

export interface Variant {
  id: string;
  /** Counterfactuals only: the single change from the base case, and which answers it should flip. */
  change?: string;
  expectFlip?: string[];
  layout: (m: OracleModel) => Item[];
}

export interface CaseDef {
  id: string;
  design: string;
  capability: string;
  title: string;
  why: string;
  base: Variant;
  counterfactuals: Variant[];
  prompt: (items: Item[]) => string;
  gold: (m: OracleModel, items: Item[]) => Gold;
}

const CONVENTIONS = [
  "The image shows a flat packaging dieline: the drawing a die-cutter uses, seen flat before folding.",
  "- Solid black lines are cut lines: the board is cut through there.",
  "- Dashed black lines are crease lines: the board is folded there but stays connected.",
  "- The board/material is the area inside each separate piece’s outer solid cut boundary. A dieline may contain more than one separate piece. Everything outside all such boundaries is empty space.",
].join("\n");
const PANEL_DEF = "Two points are on the same panel if you can travel from one to the other over the board without crossing or touching any cut or crease line.";
const PIECE_DEF = "Two areas are on the same piece if they would stay connected (directly or through other panels across creases) after every cut line has been cut.";
const JSON_ONLY = "Reply with only the JSON object below, filled in, and nothing else.";

const labels = (items: Item[], kind: Item["kind"]) => items.filter((i) => i.kind === kind).map((i) => i.label);
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

const P03_PAIRS: [string, string][] = [
  ["A", "B"],
  ["C", "D"],
  ["E", "F"],
  ["G", "H"],
  ["I", "J"],
];
const P04_PAIRS: [string, string][] = [
  ["A", "B"],
  ["A", "C"],
  ["B", "D"],
  ["E", "F"],
  ["E", "G"],
  ["F", "H"],
  ["C", "G"],
];

const p01 = (moveX: boolean) => (m: OracleModel) =>
  new Layout(m)
    .pointer("ARROW_X", "X", moveX ? "C01" : "F01", moveX ? { x: 126, y: 255 } : { x: 159, y: 255 }, moveX ? { x: -1, y: 0 } : { x: 1, y: 0 })
    .pointer("ARROW_Y", "Y", "C01", { x: 255, y: 357 }, { x: 0, y: 1 })
    .build();

const p02 = (shiftA: number, shiftD: number) => (m: OracleModel) =>
  new Layout(m)
    .region("REGION_A", "A", { x: 256, y: alongLine(m, "F05", 0.5).y + shiftA }, 30, 24)
    .region("REGION_B", "B", alongLine(m, "C03", 0.25), 30, 24)
    .region("REGION_C", "C", { x: 376, y: 255 }, 32, 26)
    .region("REGION_D", "D", { x: 161 + shiftD, y: 202 }, 32, 24)
    .build();

const p03 = (dSameSide: boolean) => (m: OracleModel) =>
  new Layout(m)
    .dot("DOT_A", "A", alongLine(m, "C01", 0.6, 10))
    .dot("DOT_B", "B", alongLine(m, "C01", 0.6, -10))
    .dot("DOT_C", "C", alongLine(m, "F04", 0.5, 12))
    .dot("DOT_D", "D", alongLine(m, "F04", 0.5, dSameSide ? 30 : -12))
    .dot("DOT_E", "E", { x: 200, y: 265 })
    .dot("DOT_F", "F", { x: 305, y: 245 })
    .dot("DOT_G", "G", alongLine(m, "C05", 0.6, 10))
    .dot("DOT_H", "H", alongLine(m, "C05", 0.6, -10))
    .dot("DOT_I", "I", alongLine(m, "F01", 0.5, 10))
    .dot("DOT_J", "J", alongLine(m, "F01", 0.5, -10))
    .build();

const p04 = (gPanel: string) => (m: OracleModel) =>
  new Layout(m)
    .panelLabel("PANEL_A", "A", "P02")
    .panelLabel("PANEL_B", "B", "P05")
    .panelLabel("PANEL_C", "C", "P03")
    .panelLabel("PANEL_D", "D", "P06")
    .panelLabel("PANEL_E", "E", "P09")
    .panelLabel("PANEL_F", "F", "P12")
    .panelLabel("PANEL_G", "G", gPanel)
    .panelLabel("PANEL_H", "H", "P11")
    .build();

const p05 = (shiftC: number) => (m: OracleModel) =>
  new Layout(m)
    .region("REGION_A", "A", { x: 254, y: alongLine(m, "F04", 0.5).y }, 40, 24)
    .region("REGION_B", "B", { x: 254, y: 435 }, 40, 30)
    .region("REGION_C", "C", { x: 254, y: 133 + shiftC }, 40, 24)
    .region("REGION_D", "D", { x: 390, y: 255 }, 36, 24)
    .region("REGION_E", "E", { x: 110, y: 380 }, 40, 30)
    .region("REGION_F", "F", { x: 254, y: 88 }, 40, 44)
    .build();

export const CASES: CaseDef[] = [
  {
    id: "DB-P01",
    design: "SPD372A",
    capability: "structural_reading",
    title: "Control: panels, pieces and two line kinds",
    why: "A deliberately easy floor. A model that cannot count three panels, see one piece, or tell a dashed crease from a solid cut cannot be credited with anything harder.",
    base: { id: "DB-P01", layout: p01(false) },
    counterfactuals: [{ id: "DB-P01-CF1", change: "Arrow X moves from the left crease to the left outer cut edge, arriving from outside; nothing else changes.", expectFlip: ["X"], layout: p01(true) }],
    prompt: (items) =>
      [
        CONVENTIONS,
        "",
        `A panel is an area of board bounded by cut and/or crease lines. ${PANEL_DEF}`,
        PIECE_DEF,
        "",
        "1. How many panels are there?",
        "2. How many separate pieces of board are there?",
        `3. The magenta arrows labelled ${list(labels(items, "pointer"))} each point at one line. For each arrow, is that line a cut or a crease?`,
        "",
        JSON_ONLY,
        `{"panels": <integer>, "pieces": <integer>, ${labels(items, "pointer").map((l) => `"${l}": "cut" | "crease"`).join(", ")}}`,
      ].join("\n"),
    gold: goldStructuralReading,
  },
  {
    id: "DB-P02",
    design: "SPD404A",
    capability: "region_crossings",
    title: "Cut versus crease under planned artwork",
    why: "The middle line of this dieline changes kind along its length (cut, then crease, then cut) while looking like one straight line. Print placed over a crease will crack when folded; print over a cut is split. A model has to read the line kind under each element, not just notice that a line is there.",
    base: { id: "DB-P02", layout: p02(0, 0) },
    counterfactuals: [
      { id: "DB-P02-CF1", change: "Element A moves up 22 units so it stops about 10 units short of the crease; nothing else changes.", expectFlip: ["A"], layout: p02(22, 0) },
      { id: "DB-P02-CF2", change: "Element D moves 26 units left so the crease between its panel and the next runs through it; nothing else changes.", expectFlip: ["D"], layout: p02(0, -26) },
    ],
    prompt: (items) =>
      [
        CONVENTIONS,
        "",
        `The coloured rectangles labelled ${list(labels(items, "region"))} are planned printed elements (a label, a barcode area and so on). For each element, which kinds of line run through it?`,
        '- "cut": only a cut line runs through it',
        '- "crease": only a crease line runs through it',
        '- "both": at least one cut line and at least one crease line run through it',
        '- "neither": no line runs through it',
        "",
        JSON_ONLY,
        `{${labels(items, "region").map((l) => `"${l}": "cut" | "crease" | "both" | "neither"`).join(", ")}}`,
      ].join("\n"),
    gold: goldRegionCrossings,
  },
  {
    id: "DB-P03",
    design: "SPD156",
    capability: "panel_membership",
    title: "Panel membership near slits and creases",
    why: "On this rotated design some solid lines are free lock slits that end inside a panel and do not divide it, while dashed creases do divide panels. Dots sit about 10 units either side of a slit or a crease, so the pair answer depends on how panels are bounded, not on how close the dots look.",
    base: { id: "DB-P03", layout: p03(false) },
    counterfactuals: [{ id: "DB-P03-CF1", change: "Dot D moves across crease F04 to the same side as dot C; nothing else changes.", expectFlip: ["C-D"], layout: p03(true) }],
    prompt: (items) =>
      [
        CONVENTIONS,
        "",
        `The magenta dots are labelled ${list(labels(items, "dot"))}. The position that counts is the centre of each dot.`,
        PANEL_DEF,
        "",
        `For each pair below, are the two dots on the same panel? Pairs: ${P03_PAIRS.map(([a, b]) => `${a}-${b}`).join(", ")}.`,
        "",
        JSON_ONLY,
        `{${P03_PAIRS.map(([a, b]) => `"${a}-${b}": "same" | "different"`).join(", ")}}`,
      ].join("\n"),
    gold: (m, items) => goldPanelPairs(m, items, P03_PAIRS),
  },
  {
    id: "DB-P04",
    design: "SPD082",
    capability: "adjacency_topology",
    title: "How labelled panels are joined",
    why: "Neighbouring panels can be hinged by a crease or merely touch along a cut slit, and the two look alike at a glance. The model must classify the join between labelled panels from the line between them, and recognise panels that do not touch at all.",
    base: { id: "DB-P04", layout: p04("P08") },
    counterfactuals: [{ id: "DB-P04-CF1", change: "Label G moves from its panel to a panel in the far column; nothing else changes.", expectFlip: ["E-G"], layout: p04("P07") }],
    prompt: (items) =>
      [
        CONVENTIONS,
        "",
        `Some panels are labelled with circled magenta letters (${list(labels(items, "panelLabel"))}). A panel is an area of board bounded by cut and/or crease lines.`,
        "For each pair of labelled panels below, how are the two panels joined in this flat layout?",
        '- "fold": they share a crease line between them',
        '- "cut": they touch along a cut line only, so they come apart when the board is cut out',
        '- "none": they do not touch',
        `Pairs: ${P04_PAIRS.map(([a, b]) => `${a}-${b}`).join(", ")}.`,
        "",
        JSON_ONLY,
        `{${P04_PAIRS.map(([a, b]) => `"${a}-${b}": "fold" | "cut" | "none"`).join(", ")}}`,
      ].join("\n"),
    gold: (m, items) => goldAdjacency(m, items, P04_PAIRS),
  },
  {
    id: "DB-P05",
    design: "SPD212",
    capability: "structural_preflight",
    title: "Full 2D structural preflight on a three-piece layout",
    why: "A preflight check has to report every independent problem: artwork over a crease, over a cut, running off the board, or on a different piece of board altogether. This layout has three separate pieces, so 'which piece' is a real question, and one region carries three findings at once.",
    base: { id: "DB-P05", layout: p05(0) },
    counterfactuals: [{ id: "DB-P05-CF1", change: "Region C moves up 43 units so the crease above it runs through it; nothing else changes.", expectFlip: ["C.crease"], layout: p05(43) }],
    prompt: (items) =>
      [
        CONVENTIONS,
        PIECE_DEF,
        "",
        `The coloured rectangles are marked regions labelled ${list(labels(items, "region"))}. For each labelled region, identify every structural condition that applies based only on the dieline geometry. Use these labels:`,
        '- "cut": any part of the marked region intersects a solid cut line.',
        '- "crease": any part of the marked region intersects a dashed crease line.',
        '- "off_material": any part of the marked region lies outside all material regions bounded by the solid cut geometry.',
        "A region is clean when none of these conditions applies; give it an empty list [].",
        `Separately, under "${OTHER_PIECE_KEY}", list every region that lies on a separate physical piece from the reference region A. A region that lies on no material at all is not listed.`,
        "",
        JSON_ONLY,
        `{${labels(items, "region").map((l) => `"${l}": [ ... ]`).join(", ")}, "${OTHER_PIECE_KEY}": [ ... ]}`,
      ].join("\n"),
    gold: goldPreflight,
  },
];
