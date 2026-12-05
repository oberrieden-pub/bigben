// Builds the two printed sheets from their templates:
//   print/banner-large.html  one A4 landscape sheet of two banner strips,
//                            281 x 92 mm, German above and English below
//   print/banner.html    two A4 portrait pages of three banner strips,
//                        194 x 63.5 mm: German, then English
//                        (both from banner.template.html)
//   print/qr-cards.html  one A4 portrait sheet of eight small cards, the
//                        address and the two codes only
//   print/menu-cards.html  the same, with the one code for the menu page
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
const MENU = "https://oberrieden.pub/menu";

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

// Each template writes a piece once, between <!-- name --> and <!-- /name -->,
// inside one <div class="sheet">. The pages are laid out here from those
// pieces, one sheet div per page, so a change of wording is made in one place
// however many times it appears.
// The two banner sizes share a template; size picks the CSS for each.
const SHEETS = [
  { template: "banner.template.html", out: "banner-large.html",
    set: { __PAGE__: "A4 landscape", __SIZE__: "large" },
    pages: [["de", "en"]] },
  { template: "banner.template.html", out: "banner.html",
    set: { __PAGE__: "A4 portrait", __SIZE__: "small" },
    pages: [["de", "de", "de"], ["en", "en", "en"]] },
  { template: "qr-cards.template.html", out: "qr-cards.html",
    pages: [Array(8).fill("card")] },
  { template: "menu-cards.template.html", out: "menu-cards.html", codes: ["__QR_MENU__"],
    pages: [Array(8).fill("card")] },
];

function layOut(html, sheet) {
  const found = {};
  html = html.replace(/<!-- (\w+) -->([\s\S]*?)<!-- \/\1 -->\s*/g, (m, name, body) => {
    found[name] = body.trim();
    return "";
  });
  const empty = /<div class="sheet">\s*<\/div>/;
  if (!empty.test(html)) throw new Error(sheet.template + " needs its blocks inside one sheet div");
  const pages = sheet.pages.map((page) => '<div class="sheet">\n' + page.map((b) => {
    if (!found[b]) throw new Error(sheet.template + " has no <!-- " + b + " --> block");
    return found[b] + "\n";
  }).join("") + "</div>\n").join("");
  return html.replace(empty, () => pages.trim());
}

(async () => {
  const tokens = [
    ["__CABIN__", font("cabin-600-latin.woff2")],
    ["__BITTER__", font("bitter-700-latin.woff2")],
    ["__GEIST6__", font("geist-600-latin.woff2")],
    ["__QR_REVIEW__", await qr(REVIEW)],
    ["__QR_FOLLOW__", await qr(FOLLOW)],
    ["__QR_MENU__", await qr(MENU)],
  ];
  for (const sheet of SHEETS) {
    let html = fs.readFileSync(path.join(ROOT, "print", sheet.template), "utf8");
    html = layOut(html, sheet);
    // Every sheet carries the codes it is meant to (both, unless it says),
    // and no token may be left behind.
    for (const must of sheet.codes || ["__QR_REVIEW__", "__QR_FOLLOW__"]) {
      if (!html.includes(must)) throw new Error(sheet.template + " has no " + must);
    }
    for (const [token, value] of [...Object.entries(sheet.set || {}), ...tokens]) {
      html = html.split(token).join(value);
    }
    const left = html.match(/__[A-Z0-9_]+__/);
    if (left) throw new Error(sheet.template + " still has " + left[0]);
    const out = path.join(ROOT, "print", sheet.out);
    fs.writeFileSync(out, html);
    console.log(`wrote ${out}  (${Math.floor(fs.statSync(out).size / 1024)} KB)`);
  }
})();
