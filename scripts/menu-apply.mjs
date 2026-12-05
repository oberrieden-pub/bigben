/**
 * Checks a menu sent by the editing page and writes it to src/data/menu.json.
 *
 * Run by .github/workflows/menu.yml with the menu in the MENU environment
 * variable (never interpolated into the shell, so its text cannot run as a
 * command). Exits non-zero, writing nothing, if the menu is malformed: the
 * live menu then stays as it was.
 *
 * The rules match what src/pages/menu/index.astro needs to build. Anything
 * this lets through must build, or a later, unrelated push would fail on a
 * bad menu sitting in main. So the checks here are the stricter of the two.
 *
 * Only the known fields are kept, every string is trimmed and made one line,
 * and lengths are capped, so whatever reaches the page is plain, short text.
 *
 * Locally:  MENU="$(cat some-menu.json)" node scripts/menu-apply.mjs
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../src/data/menu.json", import.meta.url));
const LIMITS = { bytes: 60000, sections: 30, items: 300, title: 60, name: 80, note: 200, price: 20 };

function fail(msg) {
  console.error("Menu refused: " + msg);
  process.exit(1);
}

// One line, no control characters, single spaces, trimmed.
function clean(v, max, what) {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") fail(`${what} is not text`);
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (s.length > max) fail(`${what} is longer than ${max} characters`);
  return s;
}

function text(v, max, what, required) {
  if (v !== undefined && (typeof v !== "object" || v === null || Array.isArray(v))) fail(`${what} is malformed`);
  const de = clean(v?.de, max, what + " (German)");
  const en = clean(v?.en, max, what + " (English)");
  if (required && !de) fail(`${what} has no German`);
  return { de, en };
}

const raw = process.env.MENU;
if (!raw) fail("no menu was sent");
if (Buffer.byteLength(raw) > LIMITS.bytes) fail("it is too long");

let menu;
try {
  menu = JSON.parse(raw);
} catch {
  fail("it is not valid JSON");
}
if (!menu || !Array.isArray(menu.sections)) fail("it has no list of sections");
if (menu.sections.length === 0) fail("it has no sections");
if (menu.sections.length > LIMITS.sections) fail(`it has more than ${LIMITS.sections} sections`);

let count = 0, shown = 0;
const sections = menu.sections.map((s, i) => {
  if (!s || typeof s !== "object") fail(`section ${i + 1} is malformed`);
  const title = text(s.title, LIMITS.title, `section ${i + 1} title`, true);
  if (!Array.isArray(s.items)) fail(`"${title.de}" has no list of items`);
  const items = s.items.map((it, j) => {
    if (!it || typeof it !== "object") fail(`"${title.de}" item ${j + 1} is malformed`);
    const where = `"${title.de}" item ${j + 1}`;
    const item = {
      name: text(it.name, LIMITS.name, where + " name", true),
      note: text(it.note, LIMITS.note, where + " note", false),
      price: clean(it.price, LIMITS.price, where + " price"),
      available: it.available === undefined ? true : it.available,
    };
    if (typeof item.available !== "boolean") fail(`${where}: "available" is not true or false`);
    count++;
    if (item.available) shown++;
    return item;
  });
  return { title, items };
});
if (count > LIMITS.items) fail(`it has more than ${LIMITS.items} items`);
if (shown === 0) fail("every item is switched off, so the menu would be empty");

writeFileSync(OUT, JSON.stringify({ sections }, null, 2) + "\n");
console.log(`Menu written: ${sections.length} sections, ${count} items, ${shown} shown.`);
