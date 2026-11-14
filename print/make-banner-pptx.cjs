// Builds print/banner.pptx: the wall banner as an editable PowerPoint.
//
// Two A4 portrait slides of three strips each, German then English, so
// each language prints as one sheet. Every piece is a real shape and can be
// dragged, retyped or recoloured.
//
// Each strip is laid out at 281 x 92 mm, the size it had when two filled a
// landscape sheet, and drawn at K times that, so it fits the portrait print
// width with its proportions unchanged. Positions and font sizes below are
// in that layout size; strip() and text() apply K.
//
// Fonts are deliberately ones that ship with Office. The site's own faces
// (Bitter, Cabin, Geist) are web fonts, not installed on a normal machine, so
// naming them here would only produce a silent substitution that looks wrong.
// Georgia stands in for Bitter and Trebuchet MS for Cabin.
//
// Run with the globally installed packages, nothing installed locally:
//   tk node print/make-banner-pptx.cjs
// It replaced make-banner-pptx.py (python-pptx and segno), which the rebuilt
// machine no longer had. Never hand-edit banner.pptx: change this and rerun.
const fs = require("fs");
const path = require("path");
const PptxGenJS = require("pptxgenjs");
const QRCode = require("qrcode");
// pptxgenjs carries its own copy of JSZip; used to set the slide size type.
const JSZip = require(path.join(path.dirname(require.resolve("pptxgenjs")), "..", "node_modules", "jszip"));

const ROOT = path.resolve(__dirname, "..");

// Two codes, each through the pub's own short redirect so a changed Google
// link or Instagram handle needs no reprint. The PNGs are regenerated on
// every run, so they cannot drift from these addresses.
const CODES = [
  ["https://oberrieden.pub/review", path.join(ROOT, "print", "qr-review.png")],
  ["https://oberrieden.pub/follow", path.join(ROOT, "print", "qr-follow.png")],
];

const MAROON = "531C23", GOLD = "DDBA7A", PAPER = "FBF7F0", TAN = "8A6239";

const PAGE_W = 210, PAGE_H = 297; // A4 portrait, mm
const SHEET = 8;                  // a printer cannot reach the paper edge
const W = 281, H = 92;            // the strip's layout size, mm
const K = (PAGE_W - SHEET * 2) / W; // 194 / 281: drawn 194 x 63.5 mm
const BAR = 12;                   // fascia board
const MARGIN = 14;
const QRSIZE = 42;                // two codes; at 50 only one fits beside the text
const QRGAP = 6;
const QRX = W - MARGIN - QRSIZE * 2 - QRGAP; // left edge of the first code
// Three strips 8mm apart to cut in, the block centred on the page:
// 3 x 63.5 + 2 x 8 = 206.5mm, starting 45.25mm down.
const GAP = 8;
const STRIP_Y = [0, 1, 2].map((i) => (PAGE_H - (3 * H * K + 2 * GAP)) / 2 + i * (H * K + GAP));

const DE = 0, EN = 1;
const PAGES = [[DE, DE, DE], [EN, EN, EN]];
const CONTENT = [
  { quip: "Neue Website. Immer noch das gleiche gute Bier.",
    ask: ["Hat es Ihnen gefallen? Sagen Sie es Google.", "Wenn nicht, dem Wirt."],
    caps: ["BEWERTEN SIE UNS", "FOLGEN SIE UNS"] },
  { quip: "New website. Still the same great beer.",
    ask: ["Enjoyed it? Tell Google.", "If not, tell the landlord."],
    caps: ["REVIEW US", "FOLLOW US"] },
];

const NOTES =
  "Three strips to a sheet, one language per slide. Finished size " +
  "194 x 63.5 mm each. Print at 100% scale with background graphics switched on, " +
  "or the maroon bar will not appear. There is no printed cut line: cut anywhere " +
  "in the white gaps between the strips.\n\n" +
  "The left code points at oberrieden.pub/review, which redirects to the pub's " +
  "Google listing; the right one at oberrieden.pub/follow, a page offering Instagram or Facebook. If either account " +
  "ever changes, the site is what changes - the codes stay valid, so printed " +
  "copies keep working.";

const mm = (v) => v / 25.4; // pptxgenjs works in inches

function text(slide, x, y, w, h, body, o) {
  const lines = Array.isArray(body) ? body : [body];
  const runs = lines.map((t, i) => ({ text: t, options: { breakLine: i < lines.length - 1 } }));
  slide.addText(runs, {
    x: mm(x), y: mm(y), w: mm(w), h: mm(h),
    // Type scales with the strip; one decimal, as PowerPoint shows it.
    fontFace: o.font, fontSize: Math.round(o.size * K * 10) / 10, color: o.colour, bold: !!o.bold,
    charSpacing: o.spacing && Math.round(o.spacing * K * 10) / 10, align: o.align || "left", valign: o.anchor || "top",
    // PowerPoint pads text boxes by default, which would push everything a
    // couple of millimetres off the alignment the shapes establish.
    margin: 0, wrap: true, fit: "none",
  });
}

function rect(slide, pres, x, y, w, h, fill, line) {
  slide.addShape(pres.ShapeType.rect, {
    x: mm(x), y: mm(y), w: mm(w), h: mm(h),
    fill: { color: fill },
    line: line ? { color: line, width: 1 } : { type: "none" },
  });
}

function strip(slide, pres, oy, c) {
  // Layout mm, measured from the strip's top-left, to page mm.
  const r = (x, y, w, h) => [SHEET + x * K, oy + y * K, w * K, h * K];
  // The edge of the sign, so it reads as an object hung on a dark wall, and
  // so it is clear where to cut.
  rect(slide, pres, ...r(0, 0, W, H), PAPER, MAROON);
  // The fascia board.
  rect(slide, pres, ...r(0, 0, W, BAR), MAROON);

  text(slide, ...r(MARGIN, 0, W - MARGIN * 2, BAR), "BIG BEN PUB  ·  OBERRIEDEN DORF",
    { font: "Trebuchet MS", size: 11.5, colour: GOLD, bold: true, spacing: 3, anchor: "middle" });
  text(slide, ...r(MARGIN, 24, QRX - MARGIN - 6, 20), "oberrieden.pub",
    { font: "Georgia", size: 50, colour: MAROON, bold: true });
  text(slide, ...r(MARGIN, 45.5, QRX - MARGIN - 6, 8), c.quip,
    { font: "Georgia", size: 18, colour: TAN, bold: true });
  text(slide, ...r(MARGIN, 55, QRX - MARGIN - 6, 13), c.ask,
    { font: "Calibri", size: 14, colour: MAROON });

  CODES.forEach(([, png], i) => {
    const x = QRX + i * (QRSIZE + QRGAP);
    const [px, py, pw] = r(x, 25, QRSIZE, QRSIZE);
    slide.addImage({ path: png, x: mm(px), y: mm(py), w: mm(pw), h: mm(pw) });
    text(slide, ...r(x - 3, 69, QRSIZE + 6, 6), c.caps[i],
      { font: "Trebuchet MS", size: 10, colour: MAROON, bold: true, spacing: 1.5, align: "center" });
  });
}

(async () => {
  for (const [url, png] of CODES) {
    // 29 modules plus a 2-module border, at 36 px: the 1188 px image the
    // codes have always had.
    await QRCode.toFile(png, url, {
      type: "png", errorCorrectionLevel: "Q", margin: 2, scale: 36,
      color: { dark: "#531C23FF", light: "#FBF7F0FF" },
    });
  }

  const pres = new PptxGenJS();
  pres.defineLayout({ name: "A4P", width: mm(PAGE_W), height: mm(PAGE_H) });
  pres.layout = "A4P";
  for (const page of PAGES) {
    const slide = pres.addSlide();
    slide.background = { color: "FFFFFF" };
    STRIP_Y.forEach((oy, i) => strip(slide, pres, oy, CONTENT[page[i]]));
    slide.addNotes(NOTES);
  }

  // The dimensions alone leave PowerPoint reporting "Custom". The sldSz type
  // attribute is what makes the Slide Size dialog say A4, which is what the
  // person printing it needs to see.
  const zip = await JSZip.loadAsync(await pres.write({ outputType: "nodebuffer" }));
  const p = "ppt/presentation.xml";
  let xml = await zip.file(p).async("string");
  xml = xml.replace(/<p:sldSz([^>]*?)\s*\/>/, (m, attrs) =>
    `<p:sldSz${attrs.replace(/\s+type="[^"]*"/, "")} type="A4"/>`);
  zip.file(p, xml);

  // BANNER_PPTX lets a check run write somewhere else, so the real file is not
  // clobbered while it is open in PowerPoint.
  const out = process.env.BANNER_PPTX || path.join(ROOT, "print", "banner.pptx");
  fs.writeFileSync(out, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log(`wrote ${out}  (${Math.floor(fs.statSync(out).size / 1024)} KB)`);
})();
