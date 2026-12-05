/* Writes dist/menu-demo.html after a build: oberrieden.pub/menu-demo, the
 * landlord's editing page in demo mode, to show him the layout before the
 * real one (edit.oberrieden.pub, menu-editor/README.md) is set up.
 *
 * It is menu-editor/Editor.html itself, not a copy kept by hand, so the demo
 * is always the page he will get. Left as it is in the repository, the page
 * runs in preview mode (its data-api is empty): it says "Demo only" at the
 * top, sends nothing anywhere, and keeps a "save" in memory. The one thing
 * added here is the current menu, inlined as <script id="preview-menu">,
 * because the site does not publish src/data/menu.json on its own.
 *
 * The page carries noindex, so the sitemap skips it and search engines leave
 * it alone. Nothing links to it. To take the demo down, remove this script
 * from "postbuild" in package.json and push.
 */
import { readFile, writeFile } from "node:fs/promises";

const editor = await readFile(new URL("../menu-editor/Editor.html", import.meta.url), "utf8");
const menu = JSON.parse(await readFile(new URL("../src/data/menu.json", import.meta.url), "utf8"));

if (!editor.includes('data-api=""')) throw new Error("menu-demo: Editor.html has lost data-api=\"\"; the demo would not be in preview mode");
if (editor.split("</head>").length !== 2) throw new Error("menu-demo: expected one </head> in Editor.html");

// "<" escaped, so no text in the menu can close the script element early.
const data = JSON.stringify(menu).replace(/</g, "\\u003c");
const html = editor
  // Notes for whoever maintains the page are not for visitors (check-html).
  .replace(/<!--[\s\S]*?-->\s*/g, "")
  .replace("</head>", `<script type="application/json" id="preview-menu">${data}</script>\n</head>`);

await writeFile(new URL("../dist/menu-demo.html", import.meta.url), html, "utf8");
console.log("menu-demo: dist/menu-demo.html written");
