/**
 * Checks a menu sent by the editing page and writes it to src/data/menu.json.
 *
 * Run by .github/workflows/menu.yml with the menu in the MENU environment
 * variable (never interpolated into the shell, so its text cannot run as a
 * command). Exits non-zero, writing nothing, if the menu is malformed: the
 * live menu then stays as it was.
 *
 * The rules match what src/components/MenuPage.astro needs to build. Anything
 * this lets through must build, or a later, unrelated push would fail on a
 * bad menu sitting in main. So the checks here are the stricter of the two.
 *
 * Only the known fields are kept, every string is trimmed and made one line,
 * and lengths are capped, so whatever reaches the page is plain, short text.
 *
 * Locally:  MENU="$(cat some-menu.json)" node scripts/menu-apply.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../src/data/menu.json", import.meta.url));
// The section icons the page can draw (and the editor offers).
const ICONS = new Set(
  JSON.parse(readFileSync(new URL("../src/data/menu-icons.json", import.meta.url), "utf8")).icons.map((i) => i.name),
);
// lines: items and their types together; options: types per item.
const LIMITS = { bytes: 60000, sections: 30, lines: 300, options: 20, title: 60, name: 80, note: 200, price: 20 };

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
  // One language is enough: each menu page falls back to the other.
  if (required && !de && !en) fail(`${what} has neither German nor English`);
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
  // The icon chosen in the editor, if any; without one the page picks it
  // from the title. Written only when set.
  const icon = s.icon === undefined || s.icon === "" ? "" : s.icon;
  if (icon && (typeof icon !== "string" || !ICONS.has(icon))) fail(`"${title.de || title.en}" has an icon the website does not know`);
  if (!Array.isArray(s.items)) fail(`"${title.de || title.en}" has no list of items`);
  const items = s.items.map((it, j) => {
    if (!it || typeof it !== "object") fail(`"${title.de || title.en}" item ${j + 1} is malformed`);
    const where = `"${title.de || title.en}" item ${j + 1}`;
    const item = {
      name: text(it.name, LIMITS.name, where + " name", true),
      note: text(it.note, LIMITS.note, where + " note", false),
      price: clean(it.price, LIMITS.price, where + " price"),
      available: it.available === undefined ? true : it.available,
    };
    if (typeof item.available !== "boolean") fail(`${where}: "available" is not true or false`);

    // Types of one item (the kinds of pie), each with its own name, price
    // and switch. Written only when there are some, so plain items keep
    // the plain layout.
    let options = [];
    if (it.options !== undefined) {
      if (!Array.isArray(it.options)) fail(`${where}: "options" is not a list`);
      if (it.options.length > LIMITS.options) fail(`${where} has more than ${LIMITS.options} types`);
      options = it.options.map((o, k) => {
        const w = `${where} type ${k + 1}`;
        if (!o || typeof o !== "object" || Array.isArray(o)) fail(`${w} is malformed`);
        const opt = {
          name: text(o.name, LIMITS.name, w + " name", true),
          price: clean(o.price, LIMITS.price, w + " price"),
          available: o.available === undefined ? true : o.available,
        };
        if (typeof opt.available !== "boolean") fail(`${w}: "available" is not true or false`);
        return opt;
      });
    }
    if (options.length) item.options = options;

    count += 1 + options.length;
    // An item whose types are all switched off is not shown either.
    if (item.available && (options.length === 0 || options.some((o) => o.available))) shown++;
    return item;
  });
  return icon ? { title, icon, items } : { title, items };
});
if (count > LIMITS.lines) fail(`it has more than ${LIMITS.lines} items and types`);
if (shown === 0) fail("every item is switched off, so the menu would be empty");

writeFileSync(OUT, JSON.stringify({ sections }, null, 2) + "\n");
console.log(`Menu written: ${sections.length} sections, ${count} items and types, ${shown} items shown.`);
