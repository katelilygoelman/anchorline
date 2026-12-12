# Setting up Anchorline

The app is static files hosted on GitHub Pages. Accounts and encrypted sync use a Supabase project that you own. Without Supabase it still works in "this computer only" mode.

## 1. Turn on GitHub Pages

1. Repository **Settings → General**: change **Repository name** to `anchorline` if it isn't already. Then **Danger zone → Change visibility → Public**. (Pages on a private repository needs a paid GitHub plan. The code holds no secrets.)
2. **Settings → Pages**: Source **Deploy from a branch**, branch **main**, folder **/ (root)**, **Save**.
3. After a minute the app is at https://katelilygoelman.github.io/anchorline/

## 2. Create the backend (Supabase)

1. Sign up at https://supabase.com and create a new project (free plan, any region). Save the database password it shows somewhere safe; the app doesn't need it.
2. **SQL Editor → New query**, paste all of `supabase-setup.sql`, press **Run**. That creates two tables, a private `docs` storage bucket for uploaded files, and the rules that keep each account to its own rows and files.
3. **Authentication → URL Configuration**: set **Site URL** to `https://katelilygoelman.github.io/anchorline/` and add the same address under **Redirect URLs**.
4. **Project Settings → API**: copy the **Project URL** and the **anon public** key (newer projects call it the **publishable** key).
5. Put both into `config.js` (or send them to Claude to do it) and commit.

### Being the owner

- **Authentication → Users** lists everyone who signed up, and you can delete accounts there. You can't see anyone's CRM contents: they're encrypted in the browser with each person's own password.
- To keep the app just for you, sign up first, then turn off **Authentication → Sign In / Providers → Allow new users to sign up**.
- Supabase pauses free projects after a week with no use. Open the app now and then, or restore the project from the dashboard if it pauses.

## How the encryption works

- Your password never leaves the browser. Supabase receives a separate login secret derived from it (PBKDF2-SHA-256, 200,000 rounds, salted with your email).
- A random 256-bit data key encrypts every prospect, call, document and setting with AES-GCM before upload. Uploaded files are encrypted the same way before they go to storage.
- That data key is stored only in wrapped form: once wrapped with a key derived from your password (PBKDF2, 600,000 rounds, random salt), and once with a key derived from your recovery code.
- Forgot password: the email link proves who you are, and the recovery code unwraps your data key so it can be re-wrapped with a new password. Without the password or the recovery code, nobody can read the data. That includes you as the owner and Supabase.
- "Keep me signed in on this computer" stores the data key in this browser's IndexedDB as a non-exportable key. Signing out removes it.

## Outlook add-in

The add-in is in `outlook-addin/`. Its manifest already points at the GitHub Pages address. See `outlook-addin/README.md` for the Microsoft setup, which may need IT approval at work. The CRM itself doesn't need the add-in: its Email and Follow-up buttons open Outlook on the web directly.

## How big it can get

The app has no built-in cap on prospects, calls or documents. Each record is stored separately, so the list can keep growing. The table shows 200 rows at a time with a **Show more** button, so it stays fast with tens of thousands of prospects. The limits that do exist come from where the data lives:

- **Supabase free plan:** 500 MB database (roughly hundreds of thousands of prospects and calls), 1 GB of uploaded documents, 50 MB per file, 50,000 users a month. The project pauses after a week with no use.
- **Supabase Pro ($25/month):** 8 GB database, 100 GB of documents, no pausing. You can upgrade from the Supabase dashboard at any time, with no changes to the app.
- **This computer only:** data is kept in the browser's IndexedDB, which can usually use a large share of free disk space.
- The app checks for files up to 50 MB. To allow bigger files on Pro, raise `MAXFILE` in `index.html` and the `docs` bucket limit in `supabase-setup.sql`.
