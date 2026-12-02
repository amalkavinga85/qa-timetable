# BSc (Hons) Computer Science · Group A: Time Table

A private timetable site for GitHub Pages. Visitors see only a sign-in screen. The timetable is
stored **encrypted** in `vault.json`, and only people with an account can unlock it. Accounts are
managed in the **Admin portal** at the bottom of the page.

| File | What it is |
|---|---|
| `index.html` | The site (built from `src/index.template.html` + `src/vault.mjs`). Contains no timetable data |
| `vault.json` | The encrypted timetable and accounts. Safe to publish: nothing in it is readable |
| `privacy.html` | Privacy notice, linked from the sign-in screen and the footer |
| `fonts/` | Self-hosted fonts and their SIL Open Font Licences (no requests to Google) |
| `src/index.template.html` | Edit this to change the design, then run `node scripts/build-page.mjs` |
| `src/vault.mjs` | The encryption code, shared by the site and the setup script |
| `scripts/init-vault.mjs` | One-time setup: creates `vault.json` with the first admin account |
| `scripts/refresh-from-portal.js` | Run on the TermTime Schedule page to download a fresh `timetable.json` |
| `scripts/transform.mjs` | Same transform logic as the refresh script, for reuse in Node |
| `.github/workflows/pages.yml` | Builds and deploys the site; refuses to deploy if a readable `timetable.json` is in the repo |
| `.gitignore` | Keeps `timetable.json` and `.ics` files out of the repository |

## Publish on GitHub Pages

1. Create a **new** GitHub repository and upload everything in this folder (keep `.github` and `.gitignore`).
   Use a fresh repository if an older version ever had a readable `timetable.json` in it: old commits stay
   public in the history.
2. In the repository go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Push to `main`. The site appears at `https://<your-username>.github.io/<repo-name>/`.
4. Sign in with your admin account and open the **Admin portal** at the bottom of the page.

## Admin portal

- **Create user:** enter a username. A random, easy-to-type password is suggested (you can type your own).
  Choose *Student* (view only) or *Admin* (can also manage users and update the timetable).
- **View passwords:** the eye icon shows a password; *Show passwords* reveals them all.
  *Share login* copies the site link, username and password, ready to paste to the student.
- **Block / Unblock:** a blocked user is signed out everywhere, including devices where they chose
  "Keep me signed in", and can't sign in again until unblocked.
- **New password / Delete:** reset someone's password, or remove the account completely.
- **Publish:** changes are not live until you publish. The pending list shows what will change, and
  *Discard* throws the changes away.

### Publishing

**One-click (recommended):** in *Publishing settings*, enter the repository owner, name and branch,
and a GitHub **fine-grained personal access token** that can only access this repository with
**Contents: Read and write** permission. The token is stored encrypted in your browser only.
*Publish* then commits the new `vault.json` and the site redeploys in about a minute.

**Manual:** *Download vault.json instead*, then upload it to the repository, replacing the old file.

## Assessments & deadlines

Assessments show as **light-red cards** on their day, with a red dot on their week in the week strip, a
"Next assessment" line under the next-class banner, a *Show deadlines & exams* filter, and *Add to calendar*
(with a 2-day reminder). They're stored inside the encrypted `vault.json`, so only signed-in users see them.

Manage them in the Admin portal under **Assessments & deadlines** (add or remove, then Publish). They're
entered by hand, and loading new TermTime data keeps them. Exams without a confirmed time show "Time TBC";
add the start time when it's announced by removing the entry and adding it again with a time.
You can also add several at once with **Import from file (.json)**: a list of entries with `moduleCode`,
`title`, `kind` (`Deadline` or `Exam`), `date` (YYYY-MM-DD) and optional `due`/`start` (HH:MM), `durationMins`,
`location` and `detail`. Entries with the same `id` are replaced, not duplicated. Keep such files off GitHub:
they're readable.

## Reminders

Everyone signed in gets a **Reminders** button in the header:
- **Next-class alerts:** an alert before each class (5/10/15/30/60 minutes, default 15) and when it starts.
  Online classes include a Join button.
- **Deadline & exam reminders:** 7 days, 2 days and 1 day before, and on the day. Several due at once are
  grouped into one alert.
- **Pop-up notifications** (optional): system notifications while the site is open, even in a background tab.
- **Add everything to my calendar:** a `.ics` file of all classes and assessments with reminders built in.
  This is the way to get reminders when the site is closed. Download it again after the timetable changes.

Alerts only follow the modules ticked in Filters. Each reminder is shown once per device; which ones have
been shown is remembered in the browser (`tt.reminders`). Nothing is sent to a server.

Because the site is static and the data is encrypted, it can't send emails or push notifications to a
closed browser. That would need a server holding a decryption key and students' contact details.

## Updating the timetable

1. Sign in to TermTime and open your Schedule page.
2. Run the update script: the **⟳ Get timetable** bookmark, or paste `scripts/refresh-from-portal.js`
   into the browser console (F12). A `timetable.json` downloads.
3. On the site, click **Update timetable** (admins only) and drop the file in. You'll see a preview and
   what changed (added / changed / removed).
4. Press **Publish** in the Admin portal. The data is encrypted before it leaves your browser.

**Week numbers:** week 1 is the Monday–Sunday week of the first class. **Break weeks (no classes and no
assessments) are not counted**: they show as "Break" in the week strip, and the next week carries on the count
(e.g. 5, Break, 6). Weeks with only assessments are counted. The site works this out from the dates every time
data loads, so the numbering stays correct after every update. TermTime's own number is kept in the data as
`termWeek` (not shown on the site). Links: `#week=7` for a numbered week, `#break=2026-11-16` for a break.

**Never upload the downloaded `timetable.json` to GitHub.** It's readable. Delete it once it's published.

## How the protection works

- The timetable is encrypted with AES-256-GCM using a random data key.
- Each account holds its own copy of that data key, locked with a key derived from its username and
  password (PBKDF2-SHA256, 310,000 rounds, unique salt). Usernames are stored only as hashes.
- Admin accounts also unlock an admin key, which is how the portal can show passwords.
- **Blocking, deleting or resetting a password replaces the data key**, so anything a removed user
  saved in their browser stops working.

**Limits to be aware of:**
- Someone who already had access could have saved or screenshotted the timetable before being blocked.
  Blocking stops future access only.
- Passwords are viewable by admins by design, so don't let students choose passwords they use elsewhere.
  The suggested random passwords avoid this.
- Security depends on password strength. Prefer the generated passwords.

## Starting over / recovering admin access

If every admin password is lost, the vault can't be opened. Create a new one from a `timetable.json`:

```
node scripts/init-vault.mjs path/to/timetable.json
```

It asks for a new admin username and password. This replaces `vault.json` and removes all existing
accounts, so you'll need to recreate them.

## Privacy (UK GDPR / PECR)

- **No cookies, analytics or tracking**, and nothing loads from other sites. Fonts are self-hosted.
- **Privacy notice:** `privacy.html` explains what's held, why, how long, and people's rights.
  If you want to, add a contact email in its "Who runs this site" section.
- **Data minimisation:** other students' IDs and lecturer names are never included. The update script
  drops them and keeps only a "different lecturer this week" flag. The page also strips names from any
  older file you load.
- **Device storage:** login (`tt.session`, strictly necessary), filters (`tt.filters`, which users can
  switch off with *Remember my filters*), and admin publishing settings (`tt.github`). Users can clear it
  all from the sign-in screen, the footer (*Sign out & forget this device*) or the privacy page.
- **Retention:** blocked accounts are deleted after 30 days, and all student accounts 30 days after the
  last class. The Admin portal shows a reminder with a one-click delete when either is due.
- **Passwords:** admins can view them (by design). Revealed passwords hide again after 30 seconds.
  Use the generated passwords so nobody reuses a personal one.
- Engageli join links stay in the encrypted data, so only signed-in users can see them.
