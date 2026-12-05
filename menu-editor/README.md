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

Merge first: the Worker loads `Editor.html` and starts `menu.yml` from main.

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

   Generate it and keep it for step 9.
3. If the organisation asks for approval of the token, approve it under
   Organisation settings → Personal access tokens → Pending requests.

**Cloudflare**, in the account that holds oberrieden.pub:

4. Open **Zero Trust**. Pick a team name, for example `bigben`, which makes
   the team domain `bigben.cloudflareaccess.com`. Choose the **Free** plan.

**Google Cloud**, signed in as the pub's Google account
(console.cloud.google.com):

5. Create a project called `Big Ben Menu sign-in`. In it, open **Google Auth
   Platform** (the OAuth consent screen):
   - App name `Big Ben Menu`, the pub's address as support and contact email,
     Audience **External**.
   - Audience → **Publish app**, so it is "In production". With only name and
     email asked for, Google needs no verification, and sign-ins do not run
     out after 7 days as they do in "Testing".
6. Clients → Create client → **Web application**, named `Cloudflare Access`:
   - Authorised JavaScript origins: `https://bigben.cloudflareaccess.com`
   - Authorised redirect URIs: `https://bigben.cloudflareaccess.com/cdn-cgi/access/callback`

   (with your team name). Copy the client ID and the client secret now: Google
   shows the secret only once.
7. IAM & Admin → IAM → Grant access: Dan's Google address, role **Owner**. Then
   Google's warnings about this project (see "Over the years") reach him too.

**Cloudflare again:**

8. Zero Trust → Integrations → Identity providers → Add → **Google**. Paste
   the client ID and secret, save, and press **Test**: it should show your
   Google name and address.
9. Zero Trust → Access → Applications → Add an application → **Self-hosted**:
   - Name `Big Ben Menu`, session duration **1 month**
   - Public hostname: `edit.oberrieden.pub`
   - Login methods: **Google only** (switch off One-time PIN), and turn on
     instant authentication so it goes straight to Google
   - Policy: name `Editors`, action **Allow**, Include → **Emails**: the
     landlord's, the backup's and Dan's Google addresses

   Save, then copy the application's **Application Audience (AUD) Tag**.
10. Workers & Pages → Create → Worker → start from "Hello world", name it
    `bigben-menu`, Deploy. Then **Edit code**, replace everything with this
    folder's `worker.js`, and Deploy.
11. The Worker's Settings → Variables and Secrets → Add:
    - `GITHUB_TOKEN`, type **Secret**: the key from step 2
    - `ACCESS_TEAM`, type Text: `bigben.cloudflareaccess.com`
    - `ACCESS_AUD`, type Text: the tag from step 9
12. The Worker's Settings → Domains & Routes:
    - Add → Custom domain → `edit.oberrieden.pub`
    - workers.dev → **Disable**, and Preview URLs → **Disable** if offered.
      They are second addresses for the same Worker that Access does not
      cover. The Worker would refuse them anyway (no Access token), but there
      is no reason to leave them open.
13. Open `https://edit.oberrieden.pub/api/check`, sign in with Google. It
    should say `"All good"` with your address and the number of menu
    sections. Anything else names what is wrong.
14. Optional: Settings → Observability → turn on **Workers Logs**, so the
    Worker's log shows who saved and when.

**Each editor's phone:**

15. Open `edit.oberrieden.pub`, sign in with Google, and add it to the home
    screen as **Big Ben Menu**.

## Who can edit

Zero Trust → Access → Applications → Big Ben Menu → Policies → **Editors**:
add or remove Google addresses and save. It applies straight away. To throw
someone out at once, also revoke their session (Zero Trust → My Team → Users →
the person → Revoke session). Nothing else holds a list of editors.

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
| "the website refused the publishing key" | The GitHub key was revoked or deleted | Make a new key (steps 2 and 3), put it in the Worker's `GITHUB_TOKEN` secret |
| "The website refused this menu" | The workflow's checks failed | See the failed "Update the menu" run in the repository's Actions tab |
| "changed somewhere else" | The menu changed since the page was opened | Reload the page and make the change again |
| "The editing page is not set up yet" | A variable or the secret is missing in the Worker | Step 11 |
| "The editing page and this Worker do not match" | `Editor.html` on main lost its `data-api=""` | Put it back |

## Trying it without Cloudflare

Serve the repository folder (`tk serve C:\Work\Repo\bigben-pub --port 4191`)
and open `/menu-editor/Editor.html`. It runs in preview mode on the site's
own `menu.json`, says so at the top, and saves nothing.
