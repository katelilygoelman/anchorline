// Settings you fill in once. See README.md, "Register the app".
window.PT_CONFIG = {
  // Application (client) ID from your Microsoft Entra app registration.
  // Leave as-is to run the panel in demo mode with sample contacts.
  clientId: "YOUR-CLIENT-ID",

  // "common" works for both work/school and personal Outlook.com accounts.
  authority: "https://login.microsoftonline.com/common",

  // The full CRM (table, map, call log). "Open Anchorline" in the panel opens this link.
  crmUrl: "https://katelilygoelman.github.io/prospect-crm/",

  // How far back to scan mail, and how many messages to read at most per folder.
  lookbackDays: 365,
  maxMessagesPerFolder: 1500,

  // How many contacts to show.
  topN: 75,

  // Days of silence before a contact is flagged as overdue, per tier.
  staleDays: { platinum: 14, gold: 30, silver: 60, new: 90 },

  // Addresses containing any of these are ignored (automated senders).
  ignorePatterns: ["noreply", "no-reply", "donotreply", "do-not-reply", "notifications@", "mailer-daemon", "postmaster@", "calendar-notification"]
};
