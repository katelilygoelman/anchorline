# Prospect Tracker for Outlook

An Outlook add-in (works in new Outlook, Outlook on the web, and classic Outlook) that:

- Lists the people you email most, ranked by how often and how recently you've emailed each other.
- Lets you tier each person as **New, Silver, Gold or Platinum**, and filter or sort by tier.
- Shows when you last emailed them and when they last emailed you.
- Flags people who've gone quiet too long for their tier (Platinum 14 days, Gold 30, Silver 60, New 90; change in `src/config.js`).
- Sets follow-ups as real Outlook calendar reminders (a 15-minute "Follow up: Name" entry, shown as free, with a pop-up reminder), so they fire even when the panel is closed.

Tiers and follow-ups are stored in your mailbox's add-in settings, so they follow you across devices with no server or database.

## The full CRM

`crm/` is a web CRM that works alongside the add-in, with no IT install: a sortable prospect table (tier, stage, deal value, last call, follow-up), a map of prospects, a call log whose calls show in the table, and buttons that open a new Outlook email or Outlook calendar follow-up for any contact. It is hosted at https://claude.ai/artifact/SXAx3MiNBJfFWbcR6bZvWE and saves to your Claude account.

To move contacts from the add-in into the CRM: click **Copy for CRM** in the panel, then in the CRM open **Account & import**, paste, and press **Import**. The panel's **Open CRM** link (set by `crmUrl` in `src/config.js`) opens it. The CRM also imports Outlook's contact CSV export.

## Files

- `manifest.xml` tells Outlook where the add-in lives and adds a **Prospect Tracker** button to the ribbon.
- `src/taskpane.html`, `taskpane.css`, `taskpane.js` are the side panel.
- `src/config.js` holds your settings (client ID, thresholds, how far back to scan).
- `assets/` holds the icons.

## Try it without setup

Open `src/taskpane.html` through any local web server. With no client ID set it runs in demo mode with sample contacts.

## Set it up for real

### 1. Host the files

The add-in is static files served over HTTPS. The simplest free option is GitHub Pages: push this folder to a repo, turn on Pages, and note the URL (for example `https://yourname.github.io/prospect-tracker`).

Then in `manifest.xml`, replace every `https://localhost:3000` with that URL.

### 2. Register the app (so it can read your mail and calendar)

1. Go to the Microsoft Entra admin center, **App registrations**, **New registration** (https://entra.microsoft.com).
2. Name: Prospect Tracker. Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**.
3. Redirect URI: platform **Single-page application (SPA)**, value `brk-multihub://<your-host>` (for example `brk-multihub://yourname.github.io`). Add a second SPA redirect of your full task pane URL, e.g. `https://yourname.github.io/prospect-tracker/src/taskpane.html`, as a fallback for older Outlook builds.
4. **API permissions**, Microsoft Graph, delegated: `User.Read`, `Mail.ReadBasic`, `Calendars.ReadWrite`. (On a work account your IT admin may need to grant consent.)
5. Copy the **Application (client) ID** into `clientId` in `src/config.js`, and push.

`Mail.ReadBasic` only reads who sent what and when, never message bodies.

### 3. Install it in Outlook

- **New Outlook / Outlook on the web:** go to https://aka.ms/olksideload, choose **My add-ins**, **Add a custom add-in**, **Add from file**, and pick `manifest.xml`.
- **Classic Outlook:** **Get Add-ins**, **My add-ins**, **Add a custom add-in**, **Add from file**.

Open any email and click **Prospect Tracker** in the ribbon. The first time, it asks you to sign in and approve access.

## How ranking works

Only people you've sent at least one email to (in the last year) are included, which filters out newsletters. Score = (emails sent × 3 + emails received) × a recency factor that halves roughly every 3 months. The top 75 show under **All**; tier tabs and search show everyone. Click **Hide** to remove someone (like a colleague) from the list.

The mailbox scan is cached for 6 hours; **Refresh** rescans.
