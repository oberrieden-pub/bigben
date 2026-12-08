# Big Ben Menu: the menu editing page

A small page at **edit.oberrieden.pub**. The landlord opens it on his phone,
signs in with Google, changes the menu, and presses **Save and publish**.
About two minutes later `oberrieden.pub/menu` shows the new menu. The table QR
cards (`print/menu-cards.pdf`) point at that page, so they never need
reprinting.

He does nothing else, ever. Everything below is a one-off setup, plus the
short list of things that can go wrong over the years.

## How it works

    phone ──> Cloudflare Access ──> Worker ──────────> GitHub "Update the menu"
              (Google sign-in,      (worker.js:         workflow (menu.yml):
               the list of          serves Editor.html  checks the menu, commits
               editors)             from main, reads    src/data/menu.json as the
                                    and sends the menu) Actions bot, deploys

- **Sign-in is Google's, the gate is Cloudflare's.** Cloudflare Access stands
  in front of edit.oberrieden.pub and lets in only the Google addresses on
  its "Editors" list. There is no login code of our own. The Worker still
  checks Access's signed token on every request, so nothing reaches the menu
  without passing Access.
- **The list of editors is in one place**, the Access policy (see "Who can
  edit" below). Currently: the landlord, a backup, and Dan.
- **The menu lives in the site only**, in `src/data/menu.json`. The page reads
  it when it opens and sends the whole menu back when he saves. Every save is
  a commit, so any change can be seen and undone in the repository's history.
- **No editor's name or address reaches the public repository.** The commit
  is made as `github-actions[bot]`. The Worker's own logs record who saved.
- **Guests' phones only ever load oberrieden.pub.** Cloudflare, Google and
  GitHub's API are involved only while the menu is being edited.
- **A bad menu cannot go live.** The page checks it before sending, and
  `scripts/menu-apply.mjs` checks it again in the workflow, with the same
  rules the menu page needs to build. Anything refused leaves the live menu as
  it was, and the page says so in plain words.
- **Two phones at once:** if the menu changed since the page was opened, Save
  refuses and asks for a reload, rather than overwriting the other change.
- **A sign-in that runs out mid-edit** keeps the unsaved changes on the phone;
  after signing in again they come back.

The Worker serves `Editor.html` **from the main branch** on every visit. So a
change to the page goes live when it is merged, with nothing to paste. Only a
change to `worker.js` needs pasting into Cloudflare.

## Costs

None beyond the domain. The Google sign-in client costs nothing and needs no
billing account. The Worker runs on Cloudflare's free plan (100,000 requests a
day; this uses a few dozen a month; going over gives an error page, not a
bill), and Access on the Zero Trust free plan. GitHub Actions is free for a
public repository.

## The keys, and what they can do

**The GitHub key** is fine-grained, limited to this one repository and to
**Actions: read and write**, nothing else. It cannot edit files or read
anything private; the most it can do is start, cancel or switch off the
site's workflows. If it ever leaked, someone could use that to change the
text on the menu page (through the same checks as everyone else), but not a
word of the rest of the site. Revoke it and make a new one if that happens.
It is set to **never expire**, because nobody will remember to renew it, and
with that little power an expiry date adds a failure without adding much
safety. It is stored as a secret in the Worker, not in the repository.

**The Google sign-in client** only lets Cloudflare ask Google "who is this?"
(name and email). It gives no access to anyone's Google account, so Google
needs no review of it. Its secret does not expire.

## Setup (once, about 40 minutes)

The clicks below follow Cloudflare's own documentation as of December 2026,
and the Zero Trust screens as seen in the pub's account on 8 December 2026.
Cloudflare renames menus every so often; if a label differs, the thing to look
for is given in brackets.

The order matters a little: everything on Cloudflare can be built first, and
the two keys that must come from the pub's own Google and GitHub accounts go
in at the end. Until they do, the address is already protected, it just does
not work yet.

### A. Cloudflare: the gate (Zero Trust)

Signed in at dash.cloudflare.com, in the account that holds oberrieden.pub.
In the left-hand menu, under **Protect & connect**, open **Zero Trust**. Its
menu opens underneath: Overview, Insights & Logs, Team & Resources, Access
controls, ... Integrations, Settings.

1. **Team name.** The **Overview** page shows it on the right under *Account
   details*, with the plan (*Zero Trust Free*). Cloudflare may have made one
   up (two words and a number). It appears in the address bar for a moment
   at every sign-in, so give it a proper one: **Settings** (bottom of the
   Zero Trust menu) → team name → **Edit**, for example `bigben`. The *team
   domain* is then `bigben.cloudflareaccess.com`; it is used in steps 5, 8
   and 11. Write it down.

   If Zero Trust has never been opened on the account, Cloudflare first asks
   for a team name and a plan. Choose **Zero Trust Free**. Cloudflare asks
   for payment details even for the free plan and does not charge them; it
   is the pub's card, so that is the landlord's call.

2. **The list of editors** (a policy). **Access controls** → **Policies** →
   **Add a policy**:
   - Policy name: `Editors`
   - Action: **Allow**
   - Session duration: **1 month**
   - Rules → Include → selector **Emails** → the landlord's, the backup's and
     Dan's Google addresses, one per line.
   - **Save**.

3. **The protected address** (an application). **Access controls** →
   **Applications** → **Create new application** → **Self-hosted and
   private**. One long page, top to bottom:
   - *Destinations* → Public hostnames: Subdomain `edit`, Domain
     `oberrieden.pub`, Path empty.
   - *Access policies* → **Add existing policy** → `Editors`. (Or **Create
     new policy** here, with the settings of step 2.)
   - *Authentication*: leave **Accept all available identity providers** on
     for now; step 9 changes it.
   - *Preview* should read: All authenticated users → Editors →
     edit.oberrieden.pub.
   - *Details*: Name `Big Ben Menu`, Session Duration **1 month**.
   - **Create**.

4. **The application's tag.** **Access controls** → **Applications** →
   `Big Ben Menu` → **Edit** → the **Additional settings** tab at the top: copy
   the **Application Audience (AUD) Tag**, a long string of letters and
   numbers. It is used in step 11.

### B. Google: the sign-in (the pub's Google account)

At console.cloud.google.com, **signed in as the pub's Google account**, not
your own. Google also renames things; the wording on screen wins.

5. Project picker at the top → **New project** → name `Big Ben Menu
   sign-in` → **Create**. Make sure the new project is selected at the top.
   Then menu → **APIs & Services** → **Credentials** → **Configure consent
   screen** → **Get started**:
   - App name `Big Ben Menu`; User support email: the pub's address.
   - Audience: **External**.
   - Contact information: the pub's address. Agree, **Continue**, **Create**.
   - Then **Audience** (left menu) → **Publish app** → Confirm, so it says
     *In production*. With only name and email asked for, Google needs no
     verification, and sign-ins do not run out after 7 days as they do in
     *Testing*.
6. **Clients** (left menu; or *Create OAuth client* on the overview) →
   **Create client**:
   - Application type **Web application**, name `Cloudflare Access`.
   - Authorised JavaScript origins → **Add URI** →
     `https://bigben.cloudflareaccess.com` (your team domain from step 1).
   - Authorised redirect URIs → **Add URI** →
     `https://bigben.cloudflareaccess.com/cdn-cgi/access/callback`
   - **Create**. Copy the **Client ID** and the **Client secret** now: Google
     shows the secret only once.
7. **IAM & Admin** → **IAM** → **Grant access**: Dan's Google address, role
   **Owner**, so Google's warnings about this project (see "Over the years")
   reach him too.

### C. Cloudflare again: Google as the way in

8. Zero Trust → **Integrations** → **Identity providers** → **Add new
   identity provider** → **Google**:
   - Name `Google`; **App ID**: the Client ID from step 6; **Client Secret**:
     the secret from step 6. Leave PKCE as it is. **Save**.
   - Back in the list, **Test** next to Google: a Google sign-in opens and
     then shows your name and address. If it says the redirect URI does not
     match, the team domain in step 6 is wrong.
9. Zero Trust → **Access controls** → **Applications** → `Big Ben Menu` →
   **Edit** → *Authentication*: switch off **Accept all available identity
   providers**, choose **Google** under *Choose available identity providers
   for this application* (not *One-time PIN*), switch on **Apply instant
   authentication** so it goes straight to Google, and **Save**.

### D. Cloudflare: the Worker (the page itself)

Merge first: the Worker loads `Editor.html` and starts `menu.yml` from main.

10. Back to the main Cloudflare menu → **Workers & Pages** (under *Build* or
    *Compute*) → **Create application** → **Start with Hello World!** (a
    template, not a Git repository) → name it `bigben-menu` → **Deploy**.
    Then **Edit code** (top right of the Worker's page): select everything
    in the editor, delete it, paste the whole of this folder's `worker.js`,
    and press **Deploy**. (On GitHub, the file's **Copy raw file** button
    copies it.) The Worker's page has tabs: Overview, Metrics, Deployments,
    Observability, Issues, Domains, Access, Settings.
11. The Worker's **Settings** tab → *Variables and secrets* → **Add
    variable**:
    - Type **Text**, name `ACCESS_TEAM`, value `bigben.cloudflareaccess.com`
      (your team domain, no https://)
    - **Add variable**: name `ACCESS_AUD`, value the tag from step 4. Text
      or Secret both work; the tag is not secret.
    - **Deploy**.

    A yellow box saying to update the Wrangler configuration can be closed:
    it is for deploying from the command line, which this setup does not.
12. The Worker's **Domains** tab (between *Issues* and *Access*):
    - *Custom Domains and Routes* → **Add Domain** (not *Add Route*) →
      `edit.oberrieden.pub` → confirm. It appears in the table as a custom
      domain in the oberrieden.pub zone; Cloudflare makes the DNS record
      itself, and the address may take a minute or two to answer.
    - *Worker URL*: switch **off** the **Production** line
      (`bigben-menu.<account>.workers.dev`) and the **Preview** line if it
      is on. They are second addresses for the same Worker that Access does
      not cover ("Anyone with this URL can visit"). The Worker refuses them
      anyway (no Access token), but there is no reason to leave them open.
      Switching them off is simpler than the *Enable Access* link beside them.
13. The Worker's **Settings** tab → *Observability* → **Logs** on (it may
    already be), so the log shows who saved and when.

At this point `https://edit.oberrieden.pub/api/check` asks for a sign-in
(an emailed code until step 9, Google after) and
then shows `"The editing page is not set up yet. Please tell Dan."`: the
GitHub key is still missing, so that is expected. If it says "Hello World!",
step 10's paste did not deploy.

### E. GitHub: the publishing key (the pub's GitHub account)

As an owner of the `oberrieden-pub` organisation:

14. Organisation **Settings** → **Personal access tokens** → **Settings**:
    allow fine-grained tokens, and set the maximum lifetime to allow **no
    expiry** (by default it caps them at 366 days).
15. **Signed in as the pub's GitHub account**: profile picture → **Settings**
    → **Developer settings** → **Personal access tokens** → **Fine-grained
    tokens** → **Generate new token**:
    - Name `Big Ben Menu editor`; Resource owner `oberrieden-pub`;
      Expiration **No expiration**.
    - Repository access: **Only select repositories** → `bigben`.
    - Permissions → Repository permissions → **Actions: Read and write**.
      Nothing else.
    - **Generate token** and copy it.
16. If the organisation asks for approval: Organisation **Settings** →
    **Personal access tokens** → **Pending requests** → approve.
17. Cloudflare → the Worker → **Settings** → **Variables and Secrets** →
    **Add** → type **Secret**, name `GITHUB_TOKEN`, value the token →
    **Deploy**.

### F. Check, and the phones

18. Open `https://edit.oberrieden.pub/api/check` and sign in with Google. It
    should say `"All good"` with your address and the number of menu
    sections. Anything else names what is wrong.
19. On each editor's phone: open `edit.oberrieden.pub`, sign in with Google,
    and add it to the home screen as **Big Ben Menu**.

## Who can edit

Zero Trust → **Access controls** → **Policies** → `Editors` → add or remove a
Google address → **Save**. It applies straight away. To throw someone out at
once as well: Zero Trust → **Team & Resources** → **Users** → tick the person
→ **Action** → **Revoke**. Revoking alone does not stop them signing in again;
taking them off the Editors list does. Nothing else holds a list of editors.

## Over the years

- **Google deletes a sign-in client that has not been used for six months.**
  Every sign-in counts as use, and with a one-month session the landlord's
  normal editing keeps it alive. If the menu goes untouched for half a year,
  Google emails the project's owners 30 days before deleting it, and it can
  be restored for 30 days after. Signing in once every few months, or acting
  on that email, is all it takes.
- **The GitHub key** never expires; it only stops if someone revokes it.
- **Cloudflare** needs nothing recurring.

## Changing the editor later

- `Editor.html`: merge to main. The next time anyone opens the page, it is
  the new one.
- `worker.js`: the Worker → Edit code → paste → Deploy. The address and
  settings stay as they are.
- Keep `data-api=""` on `Editor.html`'s `<html>` tag: the Worker switches it
  to the live API, and refuses to serve a page without it.

## When something goes wrong

| They see | Cause | Fix |
|---|---|---|
| Cloudflare says the account has no access | The Google address is not on the Editors list | Add it (see "Who can edit"), or sign in with the right Google account |
| Google: "deleted_client" or "invalid_client" | The Google sign-in client was deleted after six months unused, or its secret changed | Restore it in Google Cloud (within 30 days), or make a new client (step 6) and paste it into Cloudflare (step 8) |
| "Your sign-in has run out" | The one-month session ended while the page was open | Reload and sign in; the unsaved changes come back |
| "the website refused the publishing key" | The GitHub key was revoked or deleted | Make a new key (steps 15 and 16), put it in the Worker's `GITHUB_TOKEN` secret (step 17) |
| "The website refused this menu" | The workflow's checks failed | See the failed "Update the menu" run in the repository's Actions tab |
| "changed somewhere else" | The menu changed since the page was opened | Reload the page and make the change again |
| "The editing page is not set up yet" | A variable or the secret is missing in the Worker | Steps 11 and 17 |
| "The editing page and this Worker do not match" | `Editor.html` on main lost its `data-api=""` | Put it back |

## Trying it without Cloudflare

Serve the repository folder (`tk serve C:\Work\Repo\bigben-pub --port 4191`)
and open `/menu-editor/Editor.html`. It runs in preview mode on the site's
own `menu.json`, says so at the top, and saves nothing.
