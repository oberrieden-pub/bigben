// Builds the two printed sheets from their templates:
//   print/banner.html    one A4 landscape sheet holding two banner strips,
//                        281 x 92 mm, German above and English below
//   print/qr-cards.html  one A4 portrait sheet of eight small cards, the
//                        address and the two codes only
//
// Self-contained on purpose. The fonts are embedded and the QR codes are
// inline SVG, so the landlord can open either file on any machine, print it,
// and get the pub's own typefaces and a scannable code with no network.
//
// Run with the globally installed qrcode package, nothing installed locally:
//   tk node print/make-banner.cjs
// It replaced make-banner.py (segno), which the rebuilt machine no longer had.
const fs = require("fs");
const path = require("path");
const QRCode = require("qrcode");

const ROOT = path.resolve(__dirname, "..");
const FONTS = path.join(ROOT, "public", "fonts");

// Each code points at a short page on the pub's own site, not straight at
// Google, Instagram or Facebook. Printable as text, a less dense code that scans from further
// away, and if a target ever changes only that page changes -
// nothing has to be reprinted.
const REVIEW = "https://oberrieden.pub/review";
const FOLLOW = "https://oberrieden.pub/follow";

const font = (name) => fs.readFileSync(path.join(FONTS, name)).toString("base64");

// Inline SVG that scales to whatever the tile gives it. Error level Q
// survives a bit of pub wall; a quiet zone of 2 modules is the minimum a
// phone camera reliably locks onto. Maroon on a transparent ground, so the
// strip's cream shows through: 12.6:1, which any phone reads.
async function qr(data) {
  const svg = await QRCode.toString(data, {
    type: "svg", errorCorrectionLevel: "Q", margin: 2,
    color: { dark: "#531C23", light: "#0000" },
  });
  // qrcode gives a viewBox and no width or height, so CSS sizes it; drop the
  // empty background path that the transparent light colour leaves.
  return svg.replace(/<path fill="#0000"[^>]*\/>/, "").trim();
}

// The cards sheet holds one card between <!-- card --> and <!-- /card -->,
// repeated here, so a change to the card is made once.
const SHEETS = [
  { template: "banner.template.html", out: "banner.html" },
  { template: "qr-cards.template.html", out: "qr-cards.html", cards: 8 },
];

(async () => {
  const tokens = [
    ["__CABIN__", font("cabin-600-latin.woff2")],
    ["__BITTER__", font("bitter-700-latin.woff2")],
    ["__GEIST6__", font("geist-600-latin.woff2")],
    ["__QR_REVIEW__", await qr(REVIEW)],
    ["__QR_FOLLOW__", await qr(FOLLOW)],
  ];
  for (const sheet of SHEETS) {
    let html = fs.readFileSync(path.join(ROOT, "print", sheet.template), "utf8");
    if (sheet.cards) {
      const m = html.match(/<!-- card -->([\s\S]*?)<!-- \/card -->/);
      if (!m) throw new Error(sheet.template + " has no <!-- card --> block");
      html = html.replace(m[0], m[1].trim().concat("\n").repeat(sheet.cards));
    }
    // Every sheet carries both codes, and no token may be left behind.
    for (const must of ["__QR_REVIEW__", "__QR_FOLLOW__"]) {
      if (!html.includes(must)) throw new Error(sheet.template + " has no " + must);
    }
    for (const [token, value] of tokens) html = html.split(token).join(value);
    const left = html.match(/__[A-Z0-9_]+__/);
    if (left) throw new Error(sheet.template + " still has " + left[0]);
    const out = path.join(ROOT, "print", sheet.out);
    fs.writeFileSync(out, html);
    console.log(`wrote ${out}  (${Math.floor(fs.statSync(out).size / 1024)} KB)`);
  }
})();
