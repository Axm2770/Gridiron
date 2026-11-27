// Notification surfaces (view code for notify.mjs): the header indicator, the sidebar chip, the
// single urgent strip and contextual nudges on relevant screens, the inbox's "Needs attention"
// list, the Club overview desk rows and the Settings → News & workflow panel. Nothing here is
// modal: urgent items stay in the header and the inbox until they are resolved; the strip and
// nudges can be dismissed for the session. Styles: ui/design-system.css "Notifications".
import { attention, screenItems, PREF_CATEGORIES, TIER_INFO, ensurePreferences } from "./notify.mjs";
import { notice } from "../ui/notice.mjs";
import { issueFixes } from "./blockers.mjs";
import { icon } from "./presentation.mjs";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ROUTE_LABELS = { Contracts: "Open Contracts", Market: "Open Market", "Game plan": "Open depth chart", Medical: "Open Medical", Draft: "Open Draft room", "League desk": "Open League desk", Boardroom: "Open Boardroom", Roster: "Open Squad", Staff: "Open Staff", Inbox: "Open Inbox", "Locker room": "Open Locker room", Development: "Open Development" };
// Screens that carry their own full treatment of these items.
const QUIET_SCREENS = new Set(["Inbox", "Calendar", "Settings"]);
const dismissed = new Set();

// One action per item: open the message, hold the press conference, or open the screen that fixes it.
export function itemAction(s, i) {
  if (i.source === "offer") return { label: "Review offers", onclick: "W.open('Market');Ops.sub('market','offers')" };
  if (i.kind === "message") {
    if (i.source === "interview" && s.interviewPending) return { label: "Go to press conference", onclick: "advance()" };
    return { label: i.task ? "Respond" : "Read", onclick: `W.open('Inbox');Office.select('${i.messageId}')` };
  }
  return { label: ROUTE_LABELS[i.route] || `Open ${i.route}`, onclick: `W.open('${i.route}')` };
}
const fixesFor = (s, i) => (i.source === "compliance" && i.issue ? issueFixes(s, i.issue) : []);

export function headerIndicator(s) {
  const a = attention(s),
    n = a.urgent + a.important,
    label = n ? `Inbox: ${a.urgent} urgent, ${a.important} important` : "Inbox: nothing needs you";
  return `<button class="office-inbox-trigger gd-bell ${a.urgent ? "has-urgent" : a.important ? "has-important" : ""}" aria-label="${esc(label)}" title="${esc(label)}" onclick="W.open('Inbox')" data-urgent="${a.urgent}" data-important="${a.important}">${icon("bell")}${n ? `<b>${n > 99 ? "99+" : n}</b>` : ""}</button>`;
}
export function navChip(s) {
  const a = attention(s),
    n = a.urgent + a.important;
  return n ? `<b class="nav-chip ${a.urgent ? "live" : "warn"}" title="${a.urgent} urgent · ${a.important} important" data-count="${n}">${n}</b>` : "";
}

// The strip (urgent, one line for all of them) and up to two nudges (important) for this screen.
export function screenNotices(s, route) {
  if (!route || QUIET_SCREENS.has(route) || (s.live && route === "Matchday")) return "";
  const prefs = ensurePreferences(s.franchise.office || {}),
    items = screenItems(s, route).filter((i) => !dismissed.has(i.id)),
    urgent = items.filter((i) => i.tier === "urgent"),
    nudges = prefs.nudges ? items.filter((i) => i.tier === "important").slice(0, 2) : [];
  let html = "";
  if (urgent.length) {
    const lead = urgent[0],
      more = urgent.length - 1,
      ids = urgent.map((i) => i.id).join(",");
    html += notice({
      tone: "bad",
      cls: "gd-urgent-strip",
      role: "alert",
      title: lead.title,
      detail: [lead.detail, more ? `${more} more urgent item${more === 1 ? "" : "s"} in your inbox.` : ""].filter(Boolean).join(" "),
      fixes: fixesFor(s, lead),
      actions: [{ ...itemAction(s, lead), primary: !fixesFor(s, lead).length }, ...(more ? [{ label: "See all", onclick: "W.open('Inbox')" }] : []), { label: "Hide", title: "Hide until something new comes up. It stays in your inbox and the header until resolved.", onclick: `Notify.dismiss('${ids}')` }],
    });
  }
  for (const i of nudges)
    html += notice({ tone: "info", cls: "gd-nudge", title: i.title, detail: i.detail, fixes: fixesFor(s, i), actions: [itemAction(s, i), { label: "Hide", onclick: `Notify.dismiss('${i.id}')` }] });
  return html ? `<div class="gd-notify-host" data-route="${esc(route)}">${html}</div>` : "";
}

// Inbox: live alerts (not mail) that need the user, above the message list.
export function inboxAlerts(s) {
  const items = attention(s).items.filter((i) => i.kind === "alert");
  if (!items.length) return "";
  return `<section class="gd-attention" aria-label="Needs attention"><p class="gd-notices-label">Needs attention now</p>${items
    .map((i) => notice({ tone: i.tier === "urgent" ? "bad" : "warn", cls: `gd-attention-item gd-tier-${i.tier}`, title: `${TIER_INFO[i.tier].label}: ${i.title}`, detail: i.detail, fixes: fixesFor(s, i), actions: [itemAction(s, i)] }))
    .join("")}</section>`;
}

// Club overview desk: the important and urgent alerts as compact rows.
export function deskAlerts(s, limit = 3) {
  const items = attention(s).items.filter((i) => i.kind === "alert" && !i.own.includes("Overview")) // compliance and dilemmas have their own cards there.slice(0, limit);
  return items.length
    ? `<div class="gd-desk-alerts">${items
        .map((i) => {
          const a = itemAction(s, i);
          return `<button class="gd-desk-alert gd-tier-${i.tier}" onclick="${esc(a.onclick)}"><i aria-hidden="true">${i.tier === "urgent" ? "!" : "›"}</i><span><b>${esc(i.title)}</b><small>${esc(i.detail)}</small></span></button>`;
        })
        .join("")}</div>`
    : "";
}

// Settings → News & workflow. BUG-031: replaces the urgent-pause opt-out the calendar ignored.
export function settingsNotifications(s) {
  const p = ensurePreferences(s.franchise.office),
    toggle = (key, title, note, on, extra = "") => `<label class="settings-row"><span><b>${esc(title)}</b><small>${esc(note)}</small></span><input type="checkbox" aria-label="${esc(title)}" ${on ? "checked" : ""} onchange="${extra || `Office.preference('${key}',this.checked)`}"></label>`;
  return `<div class="settings-note gd-notify-note"><b>Urgent items always reach you.</b> Decisions due now, the press conference, cap or roster problems that stop the next game, new injuries to starters and offers that expire this round are never muted, and urgent decisions always pause a calendar holiday. These settings only change how Important and General information reaches your inbox; the News page keeps every story.</div>${toggle("quiet", "Quiet mode", "Show only Urgent and Important items in the inbox. General reports are filed out of sight; switch this off to see them again.", p.quiet)}${toggle("nudges", "Contextual reminders", "On Contracts, Market, Matchday, Medical and the Draft room, show the important items that concern that screen.", p.nudges)}<h3 class="settings-subhead">Inbox categories</h3><p class="settings-note">Turning a category off mutes its information messages. Decisions and urgent items in it still arrive.</p>${PREF_CATEGORIES.map(([k, title, note]) => toggle(k, title, note, p.categories[k] !== false, `Office.notifyCategory('${k}',this.checked)`)).join("")}`;
}

export function installNotifyUI(g = globalThis) {
  g.Notify = {
    dismiss(ids) {
      for (const id of String(ids).split(",")) if (id) dismissed.add(id);
      if (typeof g.render === "function") g.render();
    },
    reset() {
      dismissed.clear();
    },
  };
}
