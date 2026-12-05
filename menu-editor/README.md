# Big Ben Menu: the landlord's menu editing page

A small page the landlord opens on his phone, signs in to with Google,
changes the menu on, and presses **Save and publish**. About two minutes later
`oberrieden.pub/menu` shows the new menu. The table QR cards
(`print/menu-cards.pdf`) point at that page, so they never need reprinting.

He does nothing else, ever. Everything below is a one-off setup.

## How it works

    phone ──> Google Apps Script page ──> GitHub "Update the menu" workflow
              (Code.gs + Editor.html,      (.github/workflows/menu.yml)
               in the pub's Google           checks the menu, commits it to
               account)                      src/data/menu.json as the Actions
                                             bot, starts the Pages deploy

- **Sign-in is Google's.** The page is deployed for "Only myself" in the
  pub's Google account, so Google lets nobody else open it. There is no login
  code of our own.
- **The menu lives in the site only**, in `src/data/menu.json`. The page reads
  it from GitHub when it opens and sends the whole menu back when he saves.
  There is no second copy to drift. Every save is a commit, so any change can
  be seen and undone in the repository's history.
- **His name and email never reach the public repository.** The commit is
  made by the workflow as `github-actions[bot]`.
- **Guests' phones only ever load oberrieden.pub.** Google and GitHub are
  involved only while the menu is being edited.
- **A bad menu cannot go live.** The page checks it before sending, and
  `scripts/menu-apply.mjs` checks it again in the workflow, with the same
  rules the menu page needs to build. Anything refused leaves the live menu as
  it was, and the page tells him so in plain words.
- **Two phones at once:** if the menu changed since the page was opened, Save
  refuses and asks him to reload, rather than overwriting the other change.

## The key, and what it can do

The page publishes with a fine-grained GitHub key limited to this one
repository and to **Actions: read and write**, nothing else. It cannot edit
files or read anything private; the most it can do is start, cancel or switch
off the site's workflows. If it ever leaked, someone could use that to change
the text on the menu page (through the same checks as him), but not a word of
the rest of the site. Revoke it in GitHub and make a new one if that ever happens.

It is set to **never expire**, because the landlord will not renew anything,
and with that little power an expiry date adds a failure without adding much
safety. It lives in the script's properties in the pub's Google account, not
in the repository.

## Setup (once, about 20 minutes)

The workflow must be on `main` before step 8 works.

**GitHub**, as an owner of the `oberrieden-pub` organisation:

1. Organisation settings → Personal access tokens: allow fine-grained tokens
   with no expiry (by default the organisation caps them at 366 days).
2. Signed in as the pub's GitHub account: Settings → Developer settings →
   Personal access tokens → Fine-grained tokens → Generate new token.
   - Name: `Big Ben Menu editor`
   - Resource owner: `oberrieden-pub`
   - Expiration: No expiration
   - Repository access: Only select repositories → `bigben`
   - Repository permissions: **Actions: Read and write**. Nothing else.
   Generate it and copy it.
3. If the organisation asks for approval of the token, approve it under
   Organisation settings → Personal access tokens → Pending requests.

**Google**, signed in as the pub's Google account:

4. Go to script.google.com → New project. Rename it `Big Ben Menu`.
5. Replace everything in `Code.gs` with this folder's `Code.gs`.
6. Add a file: **+** → HTML, name it `Editor` (Google adds `.html`), and
   replace its contents with this folder's `Editor.html`.
7. Project settings (the gear) → Script properties → Add script property:
   `GITHUB_TOKEN` = the key from step 2. Save.
8. Back in the editor, pick `checkSetup` in the function list and press Run.
   Google asks for permission the first time; because it is your own script,
   it warns that it is unverified: Advanced → Go to Big Ben Menu → Allow.
   The log should say "All good".
9. Deploy → New deployment → type **Web app**.
   - Execute as: **Me**
   - Who has access: **Only myself**
   Deploy, and copy the web app address.

**His phone:**

10. In the phone's browser, signed in to the pub's Google account, open the
    address and add it to the home screen as **Big Ben Menu**.

## Changing the editor later

Paste the new `Code.gs` or `Editor.html`, then Deploy → Manage deployments →
edit (pencil) → Version: **New version** → Deploy. The address stays the same,
so his home-screen icon keeps working. A new deployment would get a new
address.

## When something goes wrong

| He sees | Cause | Fix |
|---|---|---|
| Google says it cannot open the file | The browser is signed in to several Google accounts | Open it in a browser (or private window) signed in to the pub's account only |
| "the website refused the publishing key" | The key was revoked or deleted | Make a new key (steps 2 and 3), paste it into `GITHUB_TOKEN` |
| "The website refused this menu" | The workflow's checks failed | See the failed "Update the menu" run in the repository's Actions tab |
| "changed somewhere else" | The menu changed since the page was opened | Reload the page and make the change again |

## Trying it without Google

Serve the repository folder (`tk serve C:\Work\Repo\bigben-pub --port 4191`)
and open `/menu-editor/Editor.html`. It runs in preview mode on the site's
own `menu.json`, says so at the top, and saves nothing.
