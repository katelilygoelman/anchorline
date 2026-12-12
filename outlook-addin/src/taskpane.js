/* Prospect Tracker: Outlook task pane add-in.
 * Reads who you email via Microsoft Graph, lets you tier them, and creates
 * Outlook calendar reminders for follow-ups. */
(function () {
  "use strict";

  const CFG = window.PT_CONFIG;
  const GRAPH = "https://graph.microsoft.com/v1.0";
  const SCOPES = ["User.Read", "Mail.ReadBasic", "Calendars.ReadWrite"];
  const TIER_ORDER = { platinum: 0, gold: 1, silver: 2, new: 3, "": 4 };
  const TIER_LABEL = { platinum: "Platinum", gold: "Gold", silver: "Silver", new: "New", "": "Untiered" };
  const DEMO = !CFG.clientId || CFG.clientId === "YOUR-CLIENT-ID";
  const DAY = 86400000;

  const state = { contacts: [], data: { c: {}, hidden: [] }, tab: "all", query: "", sort: "score", me: "" };
  const $ = (id) => document.getElementById(id);

  /* ---------- storage: tiers + follow-ups roam with the mailbox ---------- */
  // Shape: { c: { "email": { t: tier, f: ISO follow-up, n: note, e: eventId } }, hidden: [email] }
  const store = {
    inOffice: () => !!(window.Office && Office.context && Office.context.roamingSettings),
    load() {
      try {
        const raw = this.inOffice() ? Office.context.roamingSettings.get("pt") : localStorage.getItem("pt");
        const v = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (v && v.c) return { c: v.c, hidden: v.hidden || [] };
      } catch (e) { /* fall through */ }
      return { c: {}, hidden: [] };
    },
    save(data) {
      // Drop empty records to stay well under the 32 KB roaming-settings limit.
      for (const k of Object.keys(data.c)) { const r = data.c[k]; if (!r.t && !r.f) delete data.c[k]; }
      if (this.inOffice()) {
        Office.context.roamingSettings.set("pt", data);
        return new Promise((res) => Office.context.roamingSettings.saveAsync((r) => {
          if (r.status !== Office.AsyncResultStatus.Succeeded) banner("Couldn't save: " + r.error.message);
          res();
        }));
      }
      try { localStorage.setItem("pt", JSON.stringify(data)); } catch (e) { /* ignore */ }
      return Promise.resolve();
    }
  };

  /* ---------- auth ---------- */
  let msalApp = null;
  async function getToken() {
    if (!msalApp) {
      const conf = { auth: { clientId: CFG.clientId, authority: CFG.authority }, cache: { cacheLocation: "localStorage" } };
      const naa = window.Office && Office.context && Office.context.requirements &&
        Office.context.requirements.isSetSupported("NestedAppAuth", "1.1");
      msalApp = naa ? await msal.createNestablePublicClientApplication(conf)
                    : await msal.createStandardPublicClientApplication(Object.assign(conf, { auth: Object.assign(conf.auth, { redirectUri: location.origin + location.pathname }) }));
    }
    const req = { scopes: SCOPES };
    try {
      const account = msalApp.getActiveAccount() || msalApp.getAllAccounts()[0];
      return (await msalApp.acquireTokenSilent(account ? Object.assign({ account }, req) : req)).accessToken;
    } catch (e) {
      const r = await msalApp.acquireTokenPopup(req);
      msalApp.setActiveAccount(r.account);
      return r.accessToken;
    }
  }

  async function graph(path, opts = {}) {
    const token = await getToken();
    const res = await fetch(path.startsWith("http") ? path : GRAPH + path, Object.assign({}, opts, {
      headers: Object.assign({ Authorization: "Bearer " + token, "Content-Type": "application/json" }, opts.headers || {})
    }));
    if (res.status === 204) return null;
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body.error && body.error.message) || res.statusText);
    return body;
  }

  async function pageAll(path, max, onPage) {
    let url = path, n = 0;
    while (url && n < max) {
      const page = await graph(url, { headers: { Prefer: 'outlook.body-content-type="text"' } });
      onPage(page.value || []);
      n += (page.value || []).length;
      url = page["@odata.nextLink"];
      status(`Scanning mail… ${n} messages`);
    }
  }

  /* ---------- build contact list from mail ---------- */
  const ignored = (addr) => !addr || CFG.ignorePatterns.some((p) => addr.includes(p));

  async function scanMailbox() {
    const me = await graph("/me?$select=mail,userPrincipalName");
    state.me = (me.mail || me.userPrincipalName || "").toLowerCase();
    if (window.Office && Office.context && Office.context.mailbox) {
      state.me = state.me || Office.context.mailbox.userProfile.emailAddress.toLowerCase();
    }
    const since = new Date(Date.now() - CFG.lookbackDays * DAY).toISOString();
    const map = new Map();
    const get = (addr, name) => {
      addr = addr.toLowerCase();
      if (!map.has(addr)) map.set(addr, { email: addr, name: name || addr, sent: 0, recv: 0, lastSent: null, lastRecv: null });
      const c = map.get(addr);
      if (name && c.name === addr) c.name = name;
      return c;
    };

    await pageAll(`/me/mailFolders/sentitems/messages?$select=toRecipients,ccRecipients,sentDateTime&$filter=sentDateTime ge ${since}&$orderby=sentDateTime desc&$top=100`,
      CFG.maxMessagesPerFolder, (msgs) => {
        for (const m of msgs) {
          for (const r of [...(m.toRecipients || []), ...(m.ccRecipients || [])]) {
            const a = (r.emailAddress.address || "").toLowerCase();
            if (ignored(a) || a === state.me) continue;
            const c = get(a, r.emailAddress.name);
            c.sent++;
            if (!c.lastSent || m.sentDateTime > c.lastSent) c.lastSent = m.sentDateTime;
          }
        }
      });

    await pageAll(`/me/messages?$select=from,receivedDateTime,isDraft&$filter=receivedDateTime ge ${since}&$orderby=receivedDateTime desc&$top=100`,
      CFG.maxMessagesPerFolder, (msgs) => {
        for (const m of msgs) {
          if (m.isDraft || !m.from) continue;
          const a = (m.from.emailAddress.address || "").toLowerCase();
          if (ignored(a) || a === state.me || !map.has(a)) continue; // only people you've emailed
          const c = get(a, m.from.emailAddress.name);
          c.recv++;
          if (!c.lastRecv || m.receivedDateTime > c.lastRecv) c.lastRecv = m.receivedDateTime;
        }
      });

    return [...map.values()];
  }

  function score(c) {
    const last = lastContact(c);
    const ageDays = last ? (Date.now() - new Date(last)) / DAY : 365;
    return (c.sent * 3 + c.recv) * Math.exp(-ageDays / 120);
  }
  function lastContact(c) {
    return [c.lastSent, c.lastRecv].filter(Boolean).sort().pop() || null;
  }

  /* ---------- demo data ---------- */
  function demoContacts() {
    const ago = (d) => new Date(Date.now() - d * DAY).toISOString();
    return [
      ["Priya Raman", "priya@northwindtraders.com", 42, 38, 2, 1],
      ["Marcus Lee", "marcus.lee@contoso.com", 30, 22, 9, 12],
      ["Elena Torres", "etorres@fabrikam.com", 25, 19, 21, 20],
      ["Sam Whitfield", "sam@adventure-works.com", 18, 6, 45, 50],
      ["Grace Okafor", "grace.okafor@litware.com", 14, 11, 4, 3],
      ["Tom Becker", "tbecker@tailspintoys.com", 9, 2, 70, 80],
      ["Aiko Sato", "aiko@wingtiptoys.com", 6, 5, 15, 14],
      ["Daniel Kim", "dkim@proseware.com", 4, 0, 33, null]
    ].map(([name, email, sent, recv, ls, lr]) => ({ name, email, sent, recv, lastSent: ago(ls), lastRecv: lr == null ? null : ago(lr) }));
  }

  /* ---------- follow-ups as Outlook calendar reminders ---------- */
  async function saveFollowUp(c, whenLocal, note) {
    const rec = state.data.c[c.email] || (state.data.c[c.email] = {});
    const start = new Date(whenLocal);
    if (!DEMO) {
      if (rec.e) await graph(`/me/events/${rec.e}`, { method: "DELETE" }).catch(() => {});
      const ev = await graph("/me/events", {
        method: "POST",
        body: JSON.stringify({
          subject: `Follow up: ${c.name}`,
          body: { contentType: "text", content: `Follow up with ${c.name} <${c.email}>${note ? "\n\n" + note : ""}\n\n(Set from Prospect Tracker)` },
          start: { dateTime: start.toISOString().replace("Z", ""), timeZone: "UTC" },
          end: { dateTime: new Date(start.getTime() + 15 * 60000).toISOString().replace("Z", ""), timeZone: "UTC" },
          showAs: "free", isReminderOn: true, reminderMinutesBeforeStart: 0,
          categories: ["Prospect follow-up"]
        })
      });
      rec.e = ev.id;
    }
    rec.f = start.toISOString();
    rec.n = note || undefined;
    await store.save(state.data);
  }

  async function clearFollowUp(c) {
    const rec = state.data.c[c.email];
    if (!rec) return;
    if (!DEMO && rec.e) await graph(`/me/events/${rec.e}`, { method: "DELETE" }).catch(() => {});
    delete rec.f; delete rec.n; delete rec.e;
    await store.save(state.data);
  }

  /* ---------- rendering ---------- */
  const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : "numeric" }) : "never";
  const daysSince = (iso) => iso ? Math.floor((Date.now() - new Date(iso)) / DAY) : Infinity;
  const ago = (iso) => { const d = daysSince(iso); return d === Infinity ? "never" : d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
  const tierOf = (c) => (state.data.c[c.email] || {}).t || "";
  const isOverdue = (c) => { const t = tierOf(c); return !!t && daysSince(lastContact(c)) > CFG.staleDays[t]; };
  const followUpDue = (c) => { const f = (state.data.c[c.email] || {}).f; return f && new Date(f) <= new Date(); };

  function visible() {
    const q = state.query.toLowerCase();
    let list = state.contacts.filter((c) => !state.data.hidden.includes(c.email));
    if (state.tab === "overdue") list = list.filter((c) => isOverdue(c) || followUpDue(c));
    else if (state.tab !== "all") list = list.filter((c) => tierOf(c) === state.tab);
    if (q) list = list.filter((c) => c.name.toLowerCase().includes(q) || c.email.includes(q));
    const by = {
      score: (a, b) => b._score - a._score,
      recent: (a, b) => (lastContact(b) || "").localeCompare(lastContact(a) || ""),
      oldest: (a, b) => (lastContact(a) || "").localeCompare(lastContact(b) || ""),
      tier: (a, b) => TIER_ORDER[tierOf(a)] - TIER_ORDER[tierOf(b)] || b._score - a._score,
      followup: (a, b) => ((state.data.c[a.email] || {}).f || "9").localeCompare((state.data.c[b.email] || {}).f || "9")
    }[state.sort];
    list.sort(by);
    return state.tab === "all" && !q ? list.slice(0, CFG.topN) : list;
  }

  function render() {
    const list = $("list"), tpl = $("row-tpl");
    list.innerHTML = "";
    const rows = visible();
    const overdueCount = state.contacts.filter((c) => !state.data.hidden.includes(c.email) && (isOverdue(c) || followUpDue(c))).length;
    document.querySelector('[data-tier="overdue"]').textContent = overdueCount ? `Overdue (${overdueCount})` : "Overdue";
    status(rows.length ? "" : "No contacts here yet.");

    for (const c of rows) {
      const li = tpl.content.firstElementChild.cloneNode(true);
      const rec = state.data.c[c.email] || {};
      const t = tierOf(c);
      li.dataset.tier = t;
      li.querySelector(".name").textContent = c.name;
      li.querySelector(".email").textContent = c.email;
      const sel = li.querySelector(".tier-select");
      sel.value = t;
      sel.onchange = async () => {
        (state.data.c[c.email] = state.data.c[c.email] || {}).t = sel.value || undefined;
        await store.save(state.data); render();
      };

      const last = li.querySelector(".last");
      last.textContent = `Last contact ${ago(lastContact(c))} · you ${fmtDate(c.lastSent)}, them ${fmtDate(c.lastRecv)}`;
      if (isOverdue(c)) { last.classList.add("overdue"); last.title = `Over ${CFG.staleDays[t]} days for ${TIER_LABEL[t]}`; }
      li.querySelector(".counts").textContent = `${c.sent}↑ ${c.recv}↓`;
      li.querySelector(".counts").title = `${c.sent} emails sent, ${c.recv} received`;

      const fl = li.querySelector(".followup-line");
      if (rec.f) {
        fl.textContent = `Follow up ${new Date(rec.f).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}${rec.n ? " · " + rec.n : ""}`;
        if (followUpDue(c)) fl.classList.add("due");
      }

      const form = li.querySelector(".followup-form");
      const when = li.querySelector(".fu-when"), noteIn = li.querySelector(".fu-note");
      li.querySelector(".btn-followup").textContent = rec.f ? "Edit follow-up" : "Set follow-up";
      li.querySelector(".btn-followup").onclick = () => {
        form.hidden = !form.hidden;
        when.value = toLocalInput(rec.f ? new Date(rec.f) : nextMorning(7));
        noteIn.value = rec.n || "";
      };
      form.querySelectorAll(".quick button").forEach((b) => b.onclick = () => { when.value = toLocalInput(nextMorning(+b.dataset.days)); });
      li.querySelector(".fu-cancel").onclick = () => { form.hidden = true; };
      li.querySelector(".fu-clear").onclick = () => run(() => clearFollowUp(c));
      form.onsubmit = (e) => { e.preventDefault(); run(() => saveFollowUp(c, when.value, noteIn.value.trim())); };
      li.querySelector(".btn-hide").onclick = async () => { state.data.hidden.push(c.email); await store.save(state.data); render(); };

      list.appendChild(li);
    }
  }

  function nextMorning(days) { const d = new Date(Date.now() + days * DAY); d.setHours(9, 0, 0, 0); return d; }
  function toLocalInput(d) { const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
  function status(t) { $("status").textContent = t; $("status").hidden = !t; }
  function banner(t) { $("banner").textContent = t; $("banner").hidden = !t; }
  async function run(fn) { try { await fn(); } catch (e) { banner("Something went wrong: " + e.message); } render(); }

  /* ---------- hand-off to the CRM: copy contacts as JSON for its Import box ---------- */
  async function copyForCrm() {
    const contacts = state.contacts.filter((c) => !state.data.hidden.includes(c.email)).map((c) => {
      const r = state.data.c[c.email] || {};
      return { name: c.name, email: c.email, tier: r.t || "", followUp: r.f || "", note: r.n || "", lastSent: c.lastSent, lastRecv: c.lastRecv };
    });
    const text = JSON.stringify({ source: "prospect-tracker", contacts });
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy"); ta.remove();
      if (!ok) throw new Error("Outlook blocked the clipboard.");
    }
    banner(`Copied ${contacts.length} contacts. In Anchorline, open Account & data, paste, and press Import.`);
  }

  /* ---------- load ---------- */
  async function load(force) {
    banner(DEMO ? "Demo mode: showing sample contacts. Add your app's client ID in config.js to use your real mailbox." : "");
    status("Loading…");
    try {
      let contacts = null;
      if (!DEMO && !force) {
        try {
          const cached = JSON.parse(localStorage.getItem("pt-scan") || "null");
          if (cached && Date.now() - cached.at < 6 * 3600000) contacts = cached.contacts;
        } catch (e) { /* ignore */ }
      }
      if (!contacts) {
        contacts = DEMO ? demoContacts() : await scanMailbox();
        if (!DEMO) try { localStorage.setItem("pt-scan", JSON.stringify({ at: Date.now(), contacts })); } catch (e) { /* ignore */ }
      }
      contacts.forEach((c) => { c._score = score(c); });
      state.contacts = contacts.filter((c) => c.sent > 0);
      render();
    } catch (e) {
      status("");
      banner("Couldn't read your mailbox: " + e.message);
    }
  }

  function wire() {
    $("tabs").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.tab = b.dataset.tier;
      document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("active", x === b));
      render();
    });
    $("search").oninput = (e) => { state.query = e.target.value; render(); };
    $("sort").onchange = (e) => { state.sort = e.target.value; render(); };
    $("refresh").onclick = () => load(true);
    $("openCrm").href = CFG.crmUrl || "#";
    $("copyCrm").onclick = () => run(copyForCrm);
  }

  function start() { state.data = store.load(); wire(); load(false); }
  if (window.Office && Office.onReady) Office.onReady(start); else document.addEventListener("DOMContentLoaded", start);
})();
