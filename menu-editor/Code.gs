/**
 * Big Ben Menu: the landlord's menu editing page, as a Google Apps Script
 * web app. menu-editor/README.md has the setup and the reasons.
 *
 * Deployed as "Execute as: Me" and "Who has access: Only myself", in the
 * pub's Google account. Google itself then does the sign-in: only that
 * account can open the page at all, so this code has no login of its own.
 *
 * It reads the menu straight from the site's repository and publishes by
 * starting the "Update the menu" workflow with the whole menu, which checks
 * it, commits it and deploys the site. There is no copy of the menu kept
 * here, so the two can never disagree.
 *
 * Script properties (Project Settings > Script properties):
 *   GITHUB_TOKEN  fine-grained key, this repository only, Actions: write
 *   EDITORS       optional: comma-separated Google addresses allowed to save.
 *                 Only needed if the page is ever opened to other accounts.
 */
const REPO = "oberrieden-pub/bigben";
const MENU_PATH = "src/data/menu.json";
const WORKFLOW = "menu.yml";
const MAX_BYTES = 60000; // as scripts/menu-apply.mjs; GitHub's limit for a workflow's inputs is 65,535

function doGet() {
  return HtmlService.createHtmlOutputFromFile("Editor")
    .setTitle("Big Ben Menu")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

/** For the setup: run once from the editor to grant the permissions and
 *  check the key. The log says what, if anything, is wrong. */
function checkSetup() {
  const res = gh_("get", `/repos/${REPO}/actions/workflows/${WORKFLOW}`);
  const code = res.getResponseCode();
  if (code === 200) {
    const menu = loadMenu().menu;
    Logger.log("All good: the key works and the menu has %s sections.", menu.sections.length);
  } else {
    Logger.log("GitHub answered %s: %s", code, res.getContentText().slice(0, 300));
  }
}

/** The menu as it is on the site now. */
function loadMenu() {
  checkEditor_();
  const res = gh_("get", `/repos/${REPO}/contents/${MENU_PATH}?ref=main`);
  const code = res.getResponseCode();
  if (code === 401 || code === 403 || code === 404) {
    throw new Error("Could not read the menu: the website refused the publishing key (" + code + "). Please tell Dan.");
  }
  if (code !== 200) {
    throw new Error("Could not read the menu from the website (" + code + "). Try again in a minute.");
  }
  const meta = JSON.parse(res.getContentText());
  const text = Utilities.newBlob(Utilities.base64Decode(meta.content.replace(/\s/g, ""))).getDataAsString("UTF-8");
  return { menu: JSON.parse(text), version: meta.sha };
}

/** Starts publishing. Returns the time it was sent, for publishStatus.
 *  `version` is what loadMenu returned: if the menu has changed on the site
 *  since (another phone, or a change made in the repository), this refuses
 *  rather than silently overwriting it. */
function saveMenu(menu, version) {
  checkEditor_();
  const now = gh_("get", `/repos/${REPO}/contents/${MENU_PATH}?ref=main`);
  if (now.getResponseCode() !== 200) {
    throw new Error("Not published: could not check the menu on the website (" + now.getResponseCode() + "). Your changes are still on this page. Try again in a minute.");
  }
  if (JSON.parse(now.getContentText()).sha !== version) {
    throw new Error("The menu was changed somewhere else since you opened this page. Note your changes, then reload the page and make them again.");
  }
  const json = JSON.stringify(menu);
  // Counted in bytes, as the workflow's checker counts it: ä and é are two.
  if (Utilities.newBlob(json).getBytes().length > MAX_BYTES) throw new Error("The menu is too long to publish. Remove a few items.");
  const sent = new Date(Date.now() - 5000).toISOString(); // a little slack for clock drift
  const res = gh_("post", `/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,
    { ref: "main", inputs: { menu: json } });
  const code = res.getResponseCode();
  if (code === 401 || code === 403 || code === 404) {
    throw new Error("Not published: the website refused the publishing key. Your changes are still on this page. Please tell Dan.");
  }
  if (code !== 204 && code !== 200) {
    throw new Error("Not published: the website answered " + code + ". Your changes are still on this page. Try again in a minute.");
  }
  return sent;
}

/** How the publish started at `since` is going: waiting, running, done or refused. */
function publishStatus(since) {
  checkEditor_();
  const q = "event=workflow_dispatch&per_page=1&created=" + encodeURIComponent(">=" + since);
  const res = gh_("get", `/repos/${REPO}/actions/workflows/${WORKFLOW}/runs?${q}`);
  if (res.getResponseCode() !== 200) return "waiting";
  const run = (JSON.parse(res.getContentText()).workflow_runs || [])[0];
  if (!run) return "waiting";
  if (run.status !== "completed") return "running";
  return run.conclusion === "success" ? "done" : "refused";
}

function checkEditor_() {
  const list = (prop_("EDITORS") || "").toLowerCase().split(/[\s,;]+/).filter(Boolean);
  if (list.length === 0) return; // "Only myself" deployment: Google has checked already
  const me = (Session.getActiveUser().getEmail() || "").toLowerCase();
  if (!list.includes(me)) throw new Error("This Google account is not allowed to edit the menu.");
}

function prop_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function gh_(method, path, body) {
  const token = prop_("GITHUB_TOKEN");
  if (!token) throw new Error("Publishing is not set up yet: the GitHub key is missing. Please tell Dan.");
  const options = {
    method: method,
    muteHttpExceptions: true,
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  };
  if (body) {
    options.contentType = "application/json";
    options.payload = JSON.stringify(body);
  }
  return UrlFetchApp.fetch("https://api.github.com" + path, options);
}
