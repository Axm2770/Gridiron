import { serializeCareer } from "./ratings.mjs";
import { faceSVG } from "./newgens.mjs";
import * as S from "./state.mjs";
import { applyRealRosters } from "./real-rosters.mjs";
import { pixelFace } from "../ui/pixel-face.mjs";
import { pixelIcon } from "../ui/pixel-icons.mjs";
import { officeCounts } from "./newsroom.mjs";
import { navChip } from "./notify-ui.mjs";
import { findClubs } from "./club-profile.mjs";
const paths = {
  home: "m3 10 9-7 9 7v10H3z M9 20v-7h6v7",
  play: "m8 5 11 7-11 7z",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  target: "M22 12A10 10 0 1 1 12 2 M16 12a4 4 0 1 1-4-4 M12 12l9-9 M16 3h5v5",
  calendar: "M4 5h16v16H4z M8 2v6 M16 2v6 M4 10h16",
  chart: "M3 3v18h18 M7 14l5-5 4 3 5-7",
  wallet: "M3 6h17v15H3z M3 6V3h14v3 M16 11h6v5h-6z",
  search: "M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  arrow: "M5 12h14 M13 6l6 6-6 6",
  chevron: "m9 5 7 7-7 7",
  medical: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
  building: "M4 21V3h16v18 M8 7h2 M14 7h2 M8 11h2 M14 11h2 M9 21v-6h6v6",
  briefcase: "M3 7h18v14H3z M8 7V3h8v4 M3 12h18 M10 12v3h4v-3",
  mic: "M9 4a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 10v2a7 7 0 0 0 14 0v-2 M12 19v3 M8 22h8",
  history: "M3 11a9 9 0 1 1 2 7 M3 4v7h7 M12 7v5l3 2",
  database:
    "M21 5c0 2-4 3-9 3S3 7 3 5s4-3 9-3 9 1 9 3z M3 5v14c0 2 4 3 9 3s9-1 9-3V5 M3 12c0 2 4 3 9 3s9-1 9-3",
  code: "m8 6-6 6 6 6 M16 6l6 6-6 6 M14 3l-4 18",
  check: "m5 12 4 4L19 6",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4",
  menu: "M3 6h18 M3 12h18 M3 18h18",
  close: "m6 6 12 12 M6 18 18 6",
  filter: "M3 5h18 M6 12h12 M9 19h6",
  ball: "M4 4c8-4 20 8 16 16C12 24 0 12 4 4z M8 8l8 8 M9 12l3-3 M12 15l3-3",
};
export const icon = (name, cls = "") =>
  `<svg class="ui-icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.target}"/></svg>`;
export const searchKey = (text) =>
  String(text)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const money = (n) => "$" + (n / S.MILLION).toFixed(1) + "M";
// The sidebar, ordered by how often each screen is used: [route, label, pixel glyph]. The top block
// has no heading; Settings sits apart at the bottom.
const TOP = [
  ["Overview", "Club overview", "home"],
  ["Inbox", "Inbox", "inbox"],
  ["Matchday", "Matchday", "play"],
  ["News", "News & social", "news"],
];
const groups = [
  [
    "Team",
    [
      ["Roster", "Squad", "squad"],
      ["Game plan", "Tactics", "tactics"],
      ["Medical", "Medical & training", "medical"],
      ["Development", "Player development", "growth"],
      ["Locker room", "Locker room", "locker"],
    ],
  ],
  [
    "Recruitment",
    [
      ["Market", "Transfers & free agency", "market"],
      ["Draft", "Draft room", "draft"],
      ["Scouting", "Scouting", "scout"],
    ],
  ],
  [
    "Front office",
    [
      ["Contracts", "Contracts & salary cap", "cap"],
      ["Staff", "Coaching staff", "staff"],
      ["Club", "Organization hub", "club"],
      ["Boardroom", "Boardroom", "board"],
      ["Career", "Coach career", "career"],
    ],
  ],
  [
    "League",
    [
      ["Calendar", "Schedule & calendar", "calendar"],
      ["League desk", "League snapshot", "league"],
      ["Statistics", "Statistics", "stats"],
      ["Analysis", "Data & analysis", "analysis"],
      ["Records", "Records & milestones", "records"],
    ],
  ],
];
const SETTINGS = ["Settings", "Settings", "settings"];
// Screens reachable from search and in-page links but not listed in the sidebar.
const secondary = [
  ["Conversations", "Conversations", "locker"],
  ["Career dossier", "Career dossier", "career"],
  ["Media room", "Media room", "news"],
  ["Hall of Fame", "Hall of Fame", "records"],
  ["Awards", "Awards watch", "records"],
  ["Transactions", "Transactions", "market"],
];
// Retired routes open the screen that absorbed them, on the matching tab.
export const ROUTE_ALIASES = {
  Schedule: ["Calendar", "Fixtures"],
  Archives: ["Records", "Champions"],
  "Hall of Fame": ["Records", "Hall of Fame"],
  Awards: ["Records", "Awards"],
  // Next Generation was folded into the Draft room; old inbox links and bookmarks land there.
  "Next generation": ["Draft"],
  // "Squad" is the sidebar label for the Roster route.
  Squad: ["Roster"],
  // The league-wide move log lives on the League snapshot.
  Transactions: ["League desk", "Transactions"],
  // BUG-032: inbox messages and news stories link to "League", "Transfers" and "Draft room", which
  // have no view (render threw). Aliases also fix the links already stored in saves.
  League: ["League desk"],
  Transfers: ["Market"],
  "Draft room": ["Draft"],
};
const helpControls = `<div class="page-context"><button class="icon-button" onclick="W.help()" aria-label="Help for this screen" title="Help & tutorials">?</button></div>`;
export const NAV_GROUPS = groups;
// Sidebar entries outside the groups (the top block and Settings).
export const NAV_TOP = [...TOP.map((r) => r[0]), SETTINGS[0]];
// Retired screens that now open something other than a route. "Careers & saves" became the career
// library (the header's Careers button), which has Load, Import and Export.
export const ROUTE_ACTIONS = {
  "Careers & saves": () => (window.Career?.open ? window.Career.open() : window.chooseClub?.()),
};
const legacy = new Set(["Game plan", "Schedule", "Media room", "Matchday"]);
// Page titles shown in the title bar (taglines were removed: the title bar is just the name).
const descriptions = {
  Overview: ["Club overview"],
  Roster: ["Squad"],
  Career: ["Coach profile"],
  Staff: ["Coaching staff"],
  Contracts: ["Contracts & salary cap"],
  Market: ["Transfers & free agency"],
  Scouting: ["Scouting"],
  Draft: ["Draft room"],
  Club: ["Organization hub"],
  Medical: ["Medical & training"],
  "Locker room": ["Locker room"],
  League: ["League office"],
  Archives: ["History & records"],
  Calendar: ["Schedule & calendar"],
  "League desk": ["League snapshot"],
  Records: ["Records & milestones"],
  Career: ["Coach career"],
  "Career dossier": ["Career dossier"],
  "Hall of Fame": ["Hall of Fame"],
  Conversations: ["Conversations"],
  Database: ["Data & saves"],
  Development: ["Player development"],
  Inbox: ["Inbox"],
  News: ["News & social"],
  Statistics: ["Statistics"],
  Analysis: ["Data & analysis"],
  Settings: ["Settings"],
  Debug: ["Developer console"],
};
const routeEntry = (route) =>
  [...TOP, SETTINGS, ...groups.flatMap((g) => g[1]), ...secondary].find(([r]) => r === route);
export const crumbLabel = (route) =>
  route === "Overview"
    ? "Club overview"
    : route === "Matchday"
      ? "Matchday"
      : routeEntry(route)?.[1] || descriptions[route]?.[0] || route;
const initials = (p) =>
  p.name
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0])
    .join("");
const portrait = (p, cls = "") =>
  `<span class="player-avatar ${cls}">${faceSVG(p)}${/^https:\/\//.test(p.headshot || "") ? `<img src="${esc(p.headshot)}" alt="${esc(p.name)}" loading="lazy" decoding="async" onerror="this.remove()">` : ""}</span>`;
const status = (p) =>
  p.holdout
    ? "Holdout"
    : p.injury
      ? "Injured"
      : {
          active: "Active",
          practice: "Practice squad",
          elevated: "Elevated",
          ir: "Injured reserve",
        }[p.status] || p.status;
const positionSide = (p) =>
  ["QB", "RB", "WR", "TE", "OL"].includes(p.pos)
    ? "Offense"
    : ["DL", "LB", "CB", "S"].includes(p.pos)
      ? "Defense"
      : "Special teams";
// Plain dialogs (an eyebrow and/or an h2 first, then copy and a .modal-actions row) get the pixel
// kit's frame: a header bar, a body and a sticky action bar (ui/dialogs.css gd-dlg-*). Dialogs with
// their own layout are left alone. Nodes are moved, not re-rendered, so handlers and inputs survive.
export const FRAMED_ROOTS = ["trim-preview", "staff-meeting", "career-small-modal", "save-search-modal", "hub-article-modal", "exp-ballots", "help-welcome"];
export function frameDialog(dialog) {
  const kids = [...(dialog?.children || [])];
  if (!kids.length) return false;
  let root = dialog;
  if (kids.length === 1 && FRAMED_ROOTS.some((c) => kids[0].classList.contains(c))) root = kids[0];
  const first = root.firstElementChild;
  if (!first) return false;
  const lead = first.matches(".eyebrow") ? (first.nextElementSibling?.matches("h2") ? 2 : 1) : first.matches("h2, .press-backdrop") ? 1 : 0;
  if (!lead || (root === dialog && dialog.querySelector(":scope > .gd-dlg-head"))) return false;
  const doc = dialog.ownerDocument,
    head = doc.createElement("div"),
    body = doc.createElement("div"),
    last = root.lastElementChild,
    foot = last?.matches(".modal-actions") && last !== first ? last : null;
  head.className = "gd-dlg-head";
  body.className = "gd-dlg-body";
  for (let i = 0; i < lead; i++) head.append(root.firstElementChild);
  while (root.firstChild && root.firstChild !== foot) body.append(root.firstChild);
  root.prepend(head, ...(body.childNodes.length ? [body] : []));
  if (foot) foot.classList.add("gd-dlg-foot");
  if (root !== dialog) root.classList.add("gd-dlg-root");
  dialog.classList.add("gd-dlg");
  return true;
}
export function installPresentation({
  views,
  getSection,
  setSection,
  isBusy,
  snapshot,
}) {
  let squadFilter = { query: "", unit: "All", status: "All", sort: "ovr" },
    commandQuery = "",
    openGroups = new Set(groups.map(([g]) => g)),
    // True while fitNavigation() opens/closes groups, so those toggles are not saved as preferences.
    fitting = false,
    // Visited screens for the Back button (route, tab).
    trail = [],
    returning = false;
  try {
    // Groups start open (the sidebar fits without scrolling); only groups the player folded are
    // remembered. The older "gridiron-nav-groups" list of open groups is ignored.
    let closed = JSON.parse(localStorage.getItem("gridiron-nav-closed")) || [];
    openGroups = new Set(groups.map(([g]) => g).filter((g) => !closed.includes(g)));
    document.body.dataset.density =
      localStorage.getItem("gridiron-density") || "comfortable";
  } catch {}
  const pristine =
    !state.franchise.databaseSource &&
    state.week === 0 &&
    !state.live &&
    !state.history.length &&
    !state.franchise.audit?.length;
  if (snapshot && pristine) applyRealRosters(state, snapshot);
  // Batch repeated render saves; flush synchronously when the page is left.
  let saveTimer = null,
    lastSaved = "",
    dirty = false;
  const flushSave = () => {
    if (!dirty) return;
    if (window.Career) {
      dirty = false;
      window.Career.autosave();
      return;
    }
    if (window.careerStore) return;
    try {
      const payload = serializeCareer(state);
      if (payload !== lastSaved) {
        localStorage.setItem("gridiron-v1", payload);
        lastSaved = payload;
      }
      dirty = false;
    } catch {
      let label = document.querySelector(".footer-status");
      if (label)
        label.innerHTML =
          '<span class="negative">Storage full · export your career in Data & saves</span>';
    }
  };
  save = function () {
    if (window.Career) {
      window.Career.autosave();
      return;
    }
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 220);
  };
  window.addEventListener("beforeunload", flushSave);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flushSave();
  });
  const previousStart = startCareer;
  startCareer = function (team) {
    if (isBusy()) {
      toast("Wait for the current simulation to finish.");
      return;
    }
    previousStart(team);
    if (snapshot) {
      state.live = null;
      applyRealRosters(state, snapshot);
    }
    F.tab("Overview");
    render();
  };
  const active = () =>
    view === "Franchise"
      ? getSection()
      : view === "Overview"
        ? "Overview"
        : view;
  // A sidebar entry: pixel glyph, label (ellipsis + tooltip when long) and an optional pixel chip.
  const badge = (route) => {
    if (route === "Matchday" && state.live) return '<b class="nav-chip live">LIVE</b>';
    if (route === "Medical") {
      let n = state.roster.filter((p) => p.injury).length;
      return n ? `<b class="nav-chip warn" title="${n} injured">${n}</b>` : "";
    }
    if (route === "Inbox") {
      // Same count as the header indicator and the inbox tiles: open urgent + important items.
      try {
        return navChip(state);
      } catch {
        return "";
      }
    }
    return "";
  };
  const link = (route, label, glyph) => {
    let on = active() === route;
    return `<button class="nav-item ${on ? "active" : ""}" ${on ? 'aria-current="page"' : ""} title="${esc(label)}" onclick="W.open('${route}')">${pixelIcon(glyph)}<span>${esc(label)}</span>${badge(route)}</button>`;
  };
  function syncMobileNavigation() {
    let closed =
      window.innerWidth <= 900 &&
      !document.body.classList.contains("nav-visible");
    let sidebar = document.querySelector("aside");
    sidebar.inert = closed;
    sidebar.setAttribute("aria-hidden", String(closed));
  }
  let fitTimer = null;
  window.addEventListener("resize", () => {
    syncMobileNavigation();
    clearTimeout(fitTimer);
    fitTimer = setTimeout(fitNavigation, 80);
  });
  document.addEventListener("click", (e) => {
    if (
      window.innerWidth <= 900 &&
      document.body.classList.contains("nav-visible") &&
      !e.target.closest("aside") &&
      !e.target.closest(".mobile-menu")
    ) {
      document.body.classList.remove("nav-visible");
      syncMobileNavigation();
    }
  });
  function navigation() {
    for (let [name, items] of groups)
      if (items.some(([route]) => active() === route)) openGroups.add(name);
    document.getElementById("nav").innerHTML =
      `<div class="nav-top">${TOP.map((r) => link(...r)).join("")}</div>` +
      groups
        .map(
          ([name, items]) =>
            `<details class="nav-group" data-group="${name}" ${openGroups.has(name) ? "open" : ""} ontoggle="W.group('${name}',this.open)"><summary><span class="nav-caret" aria-hidden="true"></span>${name}</summary>${items.map((r) => link(...r)).join("")}</details>`,
        )
        .join("") +
      `<div class="nav-settings-divider"></div>` +
      link(...SETTINGS);
    fitNavigation();
  }
  // The sidebar never scrolls on a desktop: shrink rows, icons and type (--nav-scale, down to 11px
  // labels) until every entry fits; if the smallest size still overflows, fold the groups that don't
  // hold the current screen into single header rows. The slide-in menu (under 900px) may scroll.
  // Pure sizing; the in-game Checks and the screenshot script read #nav scrollHeight/clientHeight.
  // At 2/3 scale rows are 20px, labels 11px (they never go smaller) and the 12×12 glyphs draw 1:1.
  const NAV_MIN = 0.667;
  let lastFit = { key: "", scale: 1 };
  function fitNavigation() {
    let aside = document.querySelector("aside"),
      nav = document.getElementById("nav");
    if (!aside || !nav) return;
    let mobile = window.innerWidth <= 900,
      over = () => nav.scrollHeight > nav.clientHeight + 1,
      key = `${window.innerWidth}x${window.innerHeight}:${[...openGroups].join()}:${active()}`;
    fitting = true;
    aside.classList.remove("nav-folded", "nav-tight");
    nav.querySelectorAll("details.nav-group[data-folded]").forEach((g) => {
      g.open = true;
      g.removeAttribute("data-folded");
    });
    let scale = mobile ? 1 : key === lastFit.key ? lastFit.scale : 1;
    aside.style.setProperty("--nav-scale", scale);
    if (!mobile) {
      if (key === lastFit.key && !over() && scale < 1) {
        // A cached size still fits; try one step larger in case the content shrank.
        aside.style.setProperty("--nav-scale", Math.min(1, scale + 0.04));
        if (over()) aside.style.setProperty("--nav-scale", scale);
        else scale = Math.min(1, scale + 0.04);
      }
      while (over() && scale > NAV_MIN) {
        scale = Math.max(NAV_MIN, +(scale - 0.02).toFixed(3));
        aside.style.setProperty("--nav-scale", scale);
      }
      // Next, drop the decorative wordmark (the club switcher still names the club).
      if (over()) aside.classList.add("nav-tight");
      if (over()) {
        aside.classList.add("nav-folded");
        // Fold one group at a time, from the bottom, skipping the one with the current screen.
        for (let g of [...nav.querySelectorAll("details.nav-group[open]")].reverse()) {
          if (!over()) break;
          if (g.querySelector(".nav-item.active")) continue;
          g.open = false;
          g.dataset.folded = "true";
        }
      }
      lastFit = { key, scale };
    }
    // details toggle events fire asynchronously; ignore them until they have run.
    setTimeout(() => (fitting = false), 0);
  }
  const previousModal = modal;
  modal = function (html) {
    const dialog = document.getElementById("modal");
    dialog.classList.remove("player-drawer", "command-dialog", "gd-dlg");
    previousModal(html);
    frameDialog(dialog);
  };
  const previousClose = closeModal;
  closeModal = function () {
    previousClose();
    document
      .getElementById("modal")
      .classList.remove("player-drawer", "command-dialog", "gd-dlg");
  };
  window.W = {
    open(route, tab) {
      document.body.classList.remove("nav-visible");
      if (ROUTE_ACTIONS[route]) return ROUTE_ACTIONS[route]();
      if (ROUTE_ALIASES[route]) [route, tab] = ROUTE_ALIASES[route];
      if (tab !== undefined) window.Nav?.setTab(route, tab);
      if (legacy.has(route)) {
        go(route);
      } else {
        setSection(route);
        go("Franchise");
      }
    },
    back() {
      if (trail.length < 2) return W.open("Overview");
      trail.pop();
      let [route, tab] = trail.at(-1);
      returning = true;
      W.open(route, tab ?? undefined);
    },
    group(name, opened) {
      if (fitting) return;
      opened ? openGroups.add(name) : openGroups.delete(name);
      try {
        localStorage.setItem(
          "gridiron-nav-closed",
          JSON.stringify(groups.map(([g]) => g).filter((g) => !openGroups.has(g))),
        );
      } catch {}
    },
    mobile() {
      document.body.classList.toggle("nav-visible");
      syncMobileNavigation();
    },
    density() {
      let value =
        document.body.dataset.density === "compact" ? "comfortable" : "compact";
      document.body.dataset.density = value;
      try {
        localStorage.setItem("gridiron-density", value);
      } catch {}
      toast(
        value === "compact"
          ? "Compact layout enabled"
          : "Comfortable layout enabled",
      );
    },
    command() {
      // Ctrl+K used to replace whatever dialog was open: it wiped a half-filled new-career wizard
      // and, on a first run, dismissed the career library that must stay up until a career exists.
      const open = document.getElementById("modal");
      if (
        open?.open &&
        open.classList.contains("career-modal") &&
        (open.classList.contains("wizard-modal") ||
          window.Career?.canDismiss?.() === false)
      )
        return;
      closeModal();
      commandQuery = "";
      modal(
        `<div class="command-search">${icon("search")}<input id="command-input" type="search" placeholder="Find a player, a screen or an action…" aria-label="Search players and screens" oninput="W.search(this.value)" onkeydown="W.searchKeys(event)"><kbd>ESC</kbd></div><div id="command-results" onkeydown="W.searchKeys(event)"></div><div class="command-hint">Search your entire league · <kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Enter</kbd> open</div>`,
      );
      document.getElementById("modal").classList.add("command-dialog");
      W.search("");
      document.getElementById("command-input").focus();
    },
    // Keyboard use of the search box: Enter opens the top result, the arrows walk the results.
    searchKeys(e) {
      const input = document.getElementById("command-input"),
        rows = [...document.querySelectorAll("#command-results .command-row")];
      if (!input || e.isComposing) return;
      const at = rows.indexOf(document.activeElement);
      if (e.key === "Enter" && e.target === input) {
        if (!rows.length) return;
        e.preventDefault();
        rows[0].click();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!rows.length) return;
        e.preventDefault();
        const next = e.key === "ArrowDown" ? at + 1 : at - 1;
        if (next < 0) input.focus();
        else rows[Math.min(next, rows.length - 1)].focus();
      } else if (at >= 0 && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Typing while a result is focused keeps searching.
        input.focus();
      }
    },
    search(value) {
      commandQuery = value.toLowerCase().trim();
      let routes = [
          ...TOP,
          SETTINGS,
          ...groups.flatMap((g) => g[1]),
          ...secondary,
        ].filter((r) =>
          (r[0] + " " + r[1]).toLowerCase().includes(commandQuery),
        ),
        // Punctuation or emoji alone normalizes to "", which every name "includes": no player rows.
        nameKey = searchKey(commandQuery),
        players =
          nameKey.length > 1
            ? Array.from({ length: 32 }, (_, team) =>
                S.roster(state, team).map((p) => ({ p, team })),
              )
                .flat()
                .filter(({ p }) => searchKey(p.name).includes(nameKey))
                .slice(0, 18)
            : [],
        // Clubs by city, nickname or abbreviation open the club profile (W.club).
        teams = window.W?.club ? findClubs(commandQuery, clubs) : [];
      // Actions run straight from search: type "trim", "sim", "tour" or "help".
      const actions = commandQuery
        ? [
            ["Continue to the next game or decision", "advance()", "play", "continue next advance"],
            ["Simulate to the next game", "F.holiday(1)", "calendar", "sim simulate week game"],
            ["Trim roster to 53", "Office.trimPreview()", "users", "trim cut roster 53 limit"],
            ["Assistant depth chart", "F.depth()", "users", "depth chart optimize starters lineup"],
            ["Open transactions log", "W.open('Transactions')", "database", "transactions moves signings trades log"],
            ["Careers & saves: load, import or export", "Career.open()", "briefcase", "careers saves save load switch import export backup library"],
            ["Help & tutorials", "W.help()", "search", "help tutorial tour guide glossary"],
            ["The Gridiron Guide: how the game works", "Guide.open()", "history", "guide handbook manual rules how learn"],
            ...(window.Guide?.chapters || []).map((c) => [`Guide: ${c.title}`, `Guide.open('${c.id}')`, "history", "guide handbook " + c.keywords]),
            ...(window.Tutorial?.tours || []).map((tour) => [`Tour: ${tour.title}`, `Tutorial.start('${tour.id}')`, "play", "tour tutorial " + tour.title]),
          ].filter(([label, , , words]) => (label + " " + words).toLowerCase().includes(commandQuery))
        : [];
      document.getElementById("command-results").innerHTML =
        (actions.length ? '<div class="result-label">ACTIONS</div>' : "") +
        actions
          .map(([label, code, glyph]) => `<button class="command-row" onclick="closeModal();${code}">${icon(glyph)}<span>${esc(label)}</span>${icon("arrow")}</button>`)
          .join("") +
        (routes.length ? '<div class="result-label">SCREENS</div>' : "") +
          routes
            .map(
              ([route, label, glyph]) =>
                `<button class="command-row" onclick="closeModal();W.open('${route}')">${pixelIcon(glyph, "ui-icon")}<span>${label}</span>${icon("arrow")}</button>`,
            )
            .join("") +
          (teams.length ? '<div class="result-label">CLUBS</div>' : "") +
          teams
            .map((t) => `<button class="command-row" onclick="closeModal();W.club(${t})"><span class="cp-crest" style="--sz:32px">${logo(t)}</span><span>${esc(cname(t))}<small>${clubs[t][3]} · ${state.teams[t].w}–${state.teams[t].l} · club profile</small></span>${icon("arrow")}</button>`)
            .join("") +
          (players.length ? '<div class="result-label">PLAYERS</div>' : "") +
          players
            .map(
              ({ p, team }) =>
                `<button class="command-row" onclick="W.player('${p.id}',${team})">${pixelFace(p, { size: 32, team })}<span>${esc(p.name)}<small>${clubs[team][0]} · ${p.realPosition || p.pos} · ${status(p)}</small></span><b>${p.ovr}</b></button>`,
            )
            .join("") ||
        '<div class="search-empty">No matching players, screens or actions. Try a surname, a screen or "help".</div>';
    },
    filter(key, value) {
      squadFilter[key] = value;
      updateSquadRows();
    },
    unit(unit) {
      squadFilter.unit = unit;
      document.querySelectorAll("[data-unit]").forEach((b) => {
        let on = b.dataset.unit === unit;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", String(on));
      });
      updateSquadRows();
    },
    player(id, team = state.team) {
      let p = S.roster(state, team).find((p) => p.id === id);
      if (!p) return;
      closeModal();
      let c = state.franchise.contracts[id],
        own = team === state.team,
        year = S.financeYear(state),
        summary = Object.values(p.stats || {}).reduce(
          (n, y) =>
            n + (y.passYards || 0) + (y.recYards || 0) + (y.rushYards || 0),
          0,
        );
      modal(
        `<div class="drawer-top"><span>PLAYER PROFILE</span><button class="icon-button" aria-label="Close player profile" onclick="closeModal()">${icon("close")}</button></div><div class="player-profile-hero">${portrait(p, "portrait-large")}<div class="player-number">#${esc(p.jersey || "—")}</div><span class="position-tag">${esc(p.realPosition || p.pos)}</span><h2>${esc(p.name)}</h2><p>${esc(cname(team))} · Age ${p.age}</p></div><div class="profile-metrics"><div><b>${p.ovr}</b><small>OVR · career rating</small></div><div><b>${p.pot}</b><small>Potential</small></div><div><b>${Math.round(p.fitness || 100)}%</b><small>Condition</small></div></div><div class="profile-body"><div class="profile-section"><h3>Player information</h3><div class="kv"><span>Roster</span><b>${status(p)}</b></div><div class="kv"><span>Role</span><b>${p.starter ? "Starter" : "Reserve"}</b></div><div class="kv"><span>College</span><b>${esc(p.college || "—")}</b></div><div class="kv"><span>Experience</span><b>${p.experience ?? Math.max(0, p.age - 22)} years</b></div><div class="kv"><span>Season cap charge</span><b>${money(S.capHit(c, year))}</b></div><div class="kv"><span>Career yards</span><b>${summary.toLocaleString()}</b></div></div>${own ? `<div class="profile-section"><h3>Squad actions</h3><div class="profile-actions"><button ${S.allowed(state, "coach") || S.allowed(state, "roster") || (state.franchise.role === "OC" && positionSide(p) === "Offense") || (state.franchise.role === "DC" && positionSide(p) === "Defense") ? "" : "disabled"} onclick="W.depth('${id}')">${p.starter ? "Move to reserve" : "Promote to starter"}</button><button class="secondary" onclick="closeModal();F.contract('${id}')">Contract details</button>${p.status === "practice" ? `<button class="secondary" onclick="W.move('${id}','elevated')">Elevate for next game</button><button class="secondary" onclick="F.action('protect','${id}');W.player('${id}')">${p.protected ? "Remove protection" : "Protect this week"}</button>` : p.status === "ir" ? `<button class="secondary" onclick="W.move('${id}','active')">Return to active roster</button>` : `<button class="secondary" onclick="W.move('${id}','practice')">Move to practice squad</button>`}${p.injury && p.status !== "ir" ? `<button class="secondary" onclick="W.move('${id}','ir')">Place on injured reserve</button>` : ""}<button class="secondary" onclick="closeModal();F.meeting('${id}')">Speak with player</button><button class="danger-link" onclick="closeModal();F.release('${id}')">Waive player</button></div></div>` : `<button onclick="closeModal();W.open('Market')">Open trade center ${icon("arrow")}</button>`}</div>`,
      );
      document.getElementById("modal").classList.add("player-drawer");
    },
    depth(id) {
      let p = state.roster.find((p) => p.id === id);
      if (!p) return;
      if (p.starter) {
        let replacement = S.active(state)
          .filter(
            (q) => q.pos === p.pos && !q.starter && !q.injury && !q.holdout,
          )
          .sort((a, b) => b.ovr - a.ovr)[0];
        if (!replacement) {
          toast("No healthy reserve at this position.");
          return;
        }
        toggleStarter(replacement.id);
      } else toggleStarter(id);
      W.player(id);
    },
    move(id, destination) {
      F.action("move", id, destination);
      W.player(id);
    },
    realCareer() {
      if (isBusy()) {
        toast("Wait for the current simulation to finish.");
        return;
      }
      closeModal();
      modal(
        `<div class="eyebrow">${snapshot?.season || 2026} NFL ROSTER SNAPSHOT</div><h2>Start your real-roster career</h2><p>Choose a franchise with real NFL players across all 32 teams. This starts a new career and replaces the current browser save.</p><div class="modal-actions"><button class="secondary" onclick="F.downloadSave()">Back up current career</button><button onclick="chooseClub()">Choose your franchise</button></div><button class="link" style="margin-top:18px" onclick="closeModal()">Keep current career</button>`,
      );
    },
    sources() {
      W.open("Settings");
    },
    help() {
      modal(
        `<div class="eyebrow">THE PLAYBOOK</div><h2>Run your franchise.</h2><p><b>Club overview</b> shows your next fixture, urgent decisions, cap position and preparation. The Continue button advances your next decision.</p><p><b>Squad</b> has instant search, unit/status filters and player profiles. Open a player to manage their role, contract or roster designation.</p><p><b>Matchday</b> lets you call each play, change formations, make substitutions and watch the 3D execution. Enable commentary and choose a voice in Voice settings.</p><p><b>Search</b> any player or screen with ⌘K / Ctrl+K. Data & saves contains database imports and a career backup export.</p><div class="modal-actions"><button class="secondary" onclick="closeModal();W.open('Staff')">Coaching staff</button><button onclick="closeModal()">Got it</button></div>`,
      );
    },
  };
  function header() {
    let current = active(),
      label =
        descriptions[current]?.[0] || crumbLabel(current);
    let group = groups.find(([, items]) => items.some(([r]) => r === current)),
      tab = window.Nav?.tabLabel(current),
      divider = `<span class="breadcrumb-divider">/</span>`;
    document.getElementById("breadcrumb").innerHTML =
      `<button class="mobile-menu icon-button" onclick="W.mobile()" aria-label="Toggle navigation">${icon("menu")}</button>${trail.length > 1 ? `<button class="breadcrumb-back" onclick="W.back()" aria-label="Back to ${esc(crumbLabel(trail.at(-2)[0]))}" title="Back (Alt+←)">← Back</button>` : ""}<nav class="breadcrumb-trail" aria-label="Breadcrumb"><button class="breadcrumb-club" onclick="W.open('Overview')">${esc(clubs[state.team][2])}</button>${group ? `${divider}<span class="breadcrumb-group">${esc(group[0])}</span>` : ""}${divider}${tab ? `<button class="breadcrumb-screen" onclick="W.open('${current}',null)">${esc(label)}</button>${divider}<b aria-current="page">${esc(tab)}</b>` : `<b aria-current="page">${esc(label)}</b>`}</nav>`;
    document.querySelector("header>div").innerHTML =
      `<button class="search-trigger" onclick="W.command()" aria-label="Search players and screens">${icon("search")}<span>Search anything</span><kbd>⌘ K</kbd></button><button class="icon-button density-toggle" onclick="W.open('Settings')" aria-label="Settings" title="Settings">${icon("filter")}</button><span class="calendar-chip">${icon("calendar")}${state.year} · ${phaseName()}</span>${state.live && view === "Matchday" ? `<span class="continue-button live-now" role="status">● Game in progress</span>` : `<button class="continue-button" onclick="advance()" ${isBusy() ? "disabled" : ""}>${state.live ? "Return to game" : state.interviewPending ? "Press conference" : state.phase === "offseason" ? "Offseason hub" : "Continue"}${icon("arrow")}</button>`}`;
    document.getElementById("club").innerHTML =
      `<button class="workspace-club" onclick="chooseClub()" title="Start a new career">${logo(state.team)}<span><b>${esc(clubs[state.team][2])}</b><small>${esc(clubs[state.team][3])} · ${state.year}</small></span><span class="club-chevron">⌄</span></button>`;
    document.querySelector(".career").innerHTML =
      `<span class="live-dot"></span> FOOTBALL OPERATIONS`;
    let footer = document.querySelector("footer");
    footer.innerHTML = `<span class="footer-wordmark">GRIDIRON DIRECTOR <i>•</i> ${state.year} SEASON</span><span class="footer-status"><i class="live-dot"></i> Saved on this device</span>`;
  }
  // Every data table in the workspace gets click-to-sort headers and, when long, a search box.
  // Tables with their own sorting (a th that already has aria-sort or a control) are left alone;
  // data-table-filtered tables keep their own search; data-no-sort opts out entirely.
  const SKIP_COLUMNS = new Set(["", "Actions", "Action", "Move / action", "Investigate", "Conversation", "Compare", "Report"]);
  // The first number in a cell, so "96 99 POT", "$1.2M", "74%" and "6′ 3″" sort numerically;
  // dashes and empty cells sort last.
  const cellNumber = (s) => {
    const m = s.replace(/[,$]/g, "").match(/^[^\dA-Za-z]*?(-?\d+(?:\.\d+)?)/);
    return m ? Number(m[1]) : NaN;
  };
  function enhanceTables() {
    for (let table of document.querySelectorAll("#app table")) {
      if (table.dataset.enhanced || table.dataset.noSort || !table.tHead?.rows[0] || !table.tBodies[0]) continue;
      table.dataset.enhanced = "true";
      let rows = [...table.tBodies[0].rows];
      const heads = [...table.tHead.rows[0].cells];
      if (heads.some((th) => th.hasAttribute("aria-sort") || th.onclick || th.getAttribute("onclick") || th.querySelector("button, select, input"))) continue;
      const host = table.closest(".f-panel, .gd-card, .panel, section") || table.parentElement;
      // A paginated table sorts and searches the whole list with its own controls; doing it to one page would mislead.
      const paginated = [...(host.parentElement || host).querySelectorAll("button")].some((b) => /^(Next|Previous)$/.test(b.textContent.trim()));
      const ownSearch = (host.parentElement || host).querySelector('input[type="search"]');
      if (rows.length > 12 && !paginated && !table.dataset.tableFiltered && !ownSearch) {
        let tools = document.createElement("div");
        tools.className = "table-tools";
        let label = host.querySelector("h2, h3")?.textContent?.trim() || "table";
        tools.innerHTML = `<div class="table-search">${icon("search")}<input type="search" placeholder="Search ${esc(label.toLowerCase())}…" aria-label="Search ${esc(label)}"></div><small>${rows.length} records</small>`;
        (table.closest(".scroll, .f-table") || table).before(tools);
        tools.querySelector("input").oninput = (e) => {
          let q = e.target.value.toLowerCase(),
            shown = 0;
          for (let row of rows) {
            row.hidden = !row.textContent.toLowerCase().includes(q);
            if (!row.hidden) shown++;
          }
          tools.querySelector("small").textContent = `${shown} of ${rows.length} records`;
        };
      }
      if (rows.length < 3 || paginated) continue;
      for (let [index, th] of heads.entries()) {
        if (SKIP_COLUMNS.has(th.textContent.trim())) continue;
        th.tabIndex = 0;
        th.classList.add("sortable");
        th.title = "Sort by " + th.textContent.trim();
        th.setAttribute("aria-sort", "none");
        let asc = false;
        const sort = () => {
          let body = table.tBodies[0];
          const value = (row) => (row.cells[index]?.innerText || row.cells[index]?.textContent || "").trim();
          const numeric = rows.filter((r) => Number.isFinite(cellNumber(value(r)))).length >= rows.length / 2;
          [...body.rows]
            .sort((x, y) => {
              let av = value(x), bv = value(y);
              if (numeric) {
                let an = cellNumber(av), bn = cellNumber(bv);
                if (!Number.isFinite(an)) return 1;
                if (!Number.isFinite(bn)) return -1;
                return asc ? an - bn : bn - an;
              }
              return asc ? av.localeCompare(bv) : bv.localeCompare(av);
            })
            .forEach((row) => body.append(row));
          heads.forEach((h) => h.hasAttribute("aria-sort") && h.setAttribute("aria-sort", "none"));
          th.setAttribute("aria-sort", asc ? "ascending" : "descending");
          asc = !asc;
        };
        // Numbers sort highest first on the first click; text sorts A–Z.
        th.onclick = () => {
          if (th.getAttribute("aria-sort") === "none") {
            const numeric = rows.filter((r) => Number.isFinite(cellNumber((r.cells[index]?.innerText || r.cells[index]?.textContent || "").trim()))).length >= rows.length / 2;
            asc = !numeric;
          }
          sort();
        };
        th.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            th.onclick();
          }
        };
      }
    }
  }
  function squadRows() {
    let players = state.roster.filter(
      (p) =>
        (!squadFilter.query ||
          searchKey(
            p.name +
              " " +
              p.pos +
              " " +
              (p.realPosition || "") +
              " " +
              p.jersey,
          ).includes(searchKey(squadFilter.query))) &&
        (squadFilter.unit === "All" || positionSide(p) === squadFilter.unit) &&
        (squadFilter.status === "All" || p.status === squadFilter.status),
    );
    players.sort((a, b) =>
      squadFilter.sort === "name"
        ? a.name.localeCompare(b.name)
        : squadFilter.sort === "age"
          ? a.age - b.age
          : squadFilter.sort === "cap"
            ? S.capHit(state.franchise.contracts[b.id], S.financeYear(state)) -
              S.capHit(state.franchise.contracts[a.id], S.financeYear(state))
            : b.ovr - a.ovr,
    );
    return (
      players
        .map(
          (p) =>
            `<tr><td><button class="player-link" onclick="W.player('${p.id}')">${portrait(p)}<span><b>${esc(p.name)}</b><small>#${esc(p.jersey || "—")} · ${esc(p.realPosition || p.pos)} · ${p.age} years</small></span></button></td><td><span class="position-tag">${p.pos}</span></td><td><span class="squad-role ${p.starter ? "starter" : ""}">${p.starter ? "Starter" : "Reserve"}</span></td><td><span class="ovr-pill ${p.ovr >= 90 ? "elite" : p.ovr >= 80 ? "good" : ""}">${p.ovr}</span><small>${p.pot} POT</small></td><td><div class="fitness"><span>${Math.round(p.fitness || 100)}%</span><i><b style="width:${Math.round(p.fitness || 100)}%"></b></i></div></td><td><span class="availability ${p.injury || p.holdout ? "unavailable" : ""}"><i></i>${status(p)}</span></td><td class="numeric">${money(S.capHit(state.franchise.contracts[p.id], S.financeYear(state)))}</td><td><button class="row-action" onclick="W.player('${p.id}')" aria-label="Manage ${esc(p.name)}">Manage ${icon("chevron")}</button></td></tr>`,
        )
        .join("") ||
      '<tr><td colspan="8" class="search-empty">No players match these filters.</td></tr>'
    );
  }
  function updateSquadRows() {
    let body = document.getElementById("squad-rows");
    if (body) body.innerHTML = squadRows();
    let count = document.getElementById("squad-count");
    if (count)
      count.textContent = `${document.querySelectorAll("#squad-rows tr .player-link").length} of ${state.roster.length} players`;
  }
  const previousRoster = views.Roster;
  views.Roster = () => {
    let a = state.roster.filter((p) => p.status === "active").length,
      ps = state.roster.filter((p) => p.status === "practice").length,
      ir = state.roster.filter((p) => p.status === "ir").length;
    return `<div class="squad-summary"><span><b>${a}</b> / 53 active</span><span><b>${ps}</b> / 16 practice squad</span><span><b>${ir}</b> injured reserve</span><div class="summary-actions"><button class="secondary small" onclick="F.depth()">${icon("target")} Optimize depth chart</button><details class="action-menu"><summary>Roster operations ⌄</summary><div><button onclick="Office.trimPreview()">Trim active roster to 53</button><button onclick="F.action('recruit')">Recruit reserves</button><button onclick="F.action('camp')">Invite camp roster to 90</button></div></details></div></div><section class="panel squad-panel"><div class="squad-toolbar"><div class="segmented">${["All", "Offense", "Defense", "Special teams"].map((v) => `<button class="${squadFilter.unit === v ? "active" : ""}" data-unit="${v}" aria-pressed="${squadFilter.unit === v}" onclick="W.unit('${v}')">${v === "All" ? "All players" : v}</button>`).join("")}</div><span id="squad-count">${state.roster.length} players</span></div><div class="squad-filters"><div class="table-search">${icon("search")}<input type="search" aria-label="Search squad" placeholder="Search player, position or number…" value="${esc(squadFilter.query)}" oninput="W.filter('query',this.value)"></div><select aria-label="Roster status filter" onchange="W.filter('status',this.value)">${[
      ["All", "All statuses"],
      ["active", "Active roster"],
      ["practice", "Practice squad"],
      ["ir", "Injured reserve"],
      ["elevated", "Elevated"],
    ]
      .map(
        ([v, l]) =>
          `<option value="${v}" ${squadFilter.status === v ? "selected" : ""}>${l}</option>`,
      )
      .join(
        "",
      )}</select><select aria-label="Sort squad" onchange="W.filter('sort',this.value)">${[
      ["ovr", "Best overall"],
      ["name", "Player name"],
      ["age", "Youngest first"],
      ["cap", "Highest cap charge"],
    ]
      .map(
        ([v, l]) =>
          `<option value="${v}" ${squadFilter.sort === v ? "selected" : ""}>${l}</option>`,
      )
      .join(
        "",
      )}</select></div><div class="scroll squad-table"><table data-table-filtered="true"><thead><tr>${["Player", "Pos", "Depth", "OVR", "Condition", "Availability", "Cap charge", ""].map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody id="squad-rows">${squadRows()}</tbody></table></div><div class="table-foot"><span>Squad registration & readiness</span><span>Click a player to view profile and actions ${icon("arrow")}</span></div></section>${state.franchise.waivers.length ? `<details class="secondary-roster"><summary>Waiver wire · ${state.franchise.waivers.length} available</summary>${previousRoster().split("Waiver wire")[1] ? previousRoster() : ""}</details>` : ""}`;
  };
  const originalOverview = views.Overview;
  views.Overview = () => {
    let f = state.franchise,
      club = f.clubs[state.team],
      cap = S.capLedger(state),
      g = game(),
      opp = opponent(),
      a = S.active(state),
      issues = S.gameEligibility(state),
      injuries = state.roster.filter((p) => p.injury),
      holdouts = state.roster.filter((p) => p.holdout),
      team = state.teams[state.team],
      record = `${team.w}<span>–</span>${team.l}`;
    let tasks = [];
    if (issues.length)
      tasks.push({
        title: "Your lineup needs attention",
        body: issues[0],
        route: "Roster",
        icon: "users",
        urgent: true,
      });
    if (injuries.length)
      tasks.push({
        title: `${injuries.length} players in the medical room`,
        body: "Review availability before your next game.",
        route: "Medical",
        icon: "medical",
      });
    if (holdouts.length)
      tasks.push({
        title: "A conversation is needed",
        body: holdouts
          .map((p) => p.name)
          .slice(0, 2)
          .join(", "),
        route: "Locker room",
        icon: "users",
        urgent: true,
      });
    if (state.interviewPending)
      tasks.push({
        title: "The press are waiting",
        body: "Attend your postgame press conference.",
        route: "Media room",
        icon: "mic",
      });
    if (!tasks.length)
      tasks.push({
        title: "Your team is ready",
        body: "Review your game plan and take the field.",
        route: "Game plan",
        icon: "check",
      });
    tasks.push({
      title: "Scout the next draft class",
      body: `${f.scoutPoints} scouting points available.`,
      route: "Scouting",
      icon: "target",
    });
    let fixture = g
      ? `<div class="fixture-teams"><div>${logo(state.team)}<b>${esc(clubs[state.team][2])}</b><small>${team.w}–${team.l}</small></div><span class="fixture-vs">VS</span><div>${logo(opp)}<b>${esc(clubs[opp][2])}</b><small>${state.teams[opp].w}–${state.teams[opp].l}</small></div></div><div class="fixture-bottom"><span>${icon("building")}${esc(cname(g.a))} · ${g.a === state.team ? "Home" : "Away"}</span><button onclick="advance()">${state.live ? "Return to match" : "Go to matchday"} ${icon("arrow")}</button></div>`
      : `<div class="no-fixture"><h2>${state.phase === "offseason" ? "Build your next contender." : "The season continues."}</h2><p>${state.phase === "offseason" ? "The market, the draft, the next chapter." : "Follow the postseason and prepare your franchise."}</p><button onclick="advance()">${state.phase === "offseason" ? "Open offseason" : "Advance calendar"} ${icon("arrow")}</button></div>`;
    const metric = (glyph, label, value, note, accent = "") =>
      `<div class="dash-metric"><div class="metric-heading">${icon(glyph)}${label}</div><b class="${accent}">${value}</b><small>${note}</small></div>`;
    let leaders = state.roster
        .filter((p) => p.status === "active")
        .sort((a, b) => b.ovr - a.ovr)
        .slice(0, 5),
      upcoming = state.schedule
        .slice(state.week, state.week + 5)
        .map((week, i) => ({
          week: state.week + i + 1,
          g: week.find((g) => g.a === state.team || g.b === state.team),
        }))
        .slice(0, 3);
    return `${isBusy() ? `<div class="simulation-progress"><span id="holiday-progress">Simulating the next round…</span><button class="secondary small" onclick="F.stopHoliday()">Stop after this week</button></div>` : ""}${!f.rosterSnapshot && snapshot ? `<div class="roster-upgrade"><span>${icon("users")}<b>Real NFL rosters are ready.</b> Start a new career with the ${snapshot.season} player database.</span><button class="small" onclick="W.realCareer()">Choose franchise ${icon("arrow")}</button></div>` : ""}<div class="dashboard-metrics">${metric("chart", "Season record", record, `${clubs[state.team][3]} · ${state.year}`)}${metric("wallet", "Salary cap room", money(cap.room), `${money(cap.used)} committed`, cap.room < 0 ? "warning" : "lime")}${metric("users", "Match-ready players", `${a.filter((p) => !p.injury && !p.holdout).length}<span> / ${a.length}</span>`, `${injuries.length} injured · ${holdouts.length} holdouts`)}${metric("target", "Team morale", `${Math.round(state.morale)}<span>%</span>`, state.morale >= 70 ? "Ready to compete" : "Needs your attention")}</div><div class="dashboard-main"><div class="dashboard-left"><section class="fixture-card"><div class="fixture-heading"><span class="eyebrow">${state.live ? "MATCH IN PROGRESS" : "NEXT FIXTURE"}</span><span class="fixture-round">${phaseName()}<i class="live-dot"></i></span></div>${fixture}<div class="pitch-decoration" aria-hidden="true"></div></section><section class="panel news-panel"><div class="panel-head"><h2>Inside the franchise</h2><button class="link" onclick="W.open('Media room')">Media room ${icon("arrow")}</button></div>${
      f.events
        .slice(0, 3)
        .map(
          (e, i) =>
            `<article class="dashboard-news"><div class="news-glyph">${icon(["users", "chart", "target"][i])}</div><div><span class="news-type">${esc(e.kind)} · Week ${e.week + 1}</span><h3>${esc(e.title)}</h3><p>${esc(e.body)}</p></div></article>`,
        )
        .join("") ||
      `<article class="dashboard-news"><div class="news-glyph">${icon("ball")}</div><div><span class="news-type">YOUR NEXT CHAPTER</span><h3>The headset is yours.</h3><p>Build your squad, establish your identity and take it to Sunday.</p></div></article>`
    }</section></div><div class="dashboard-right"><section class="panel decision-panel"><div class="panel-head"><h2>Your priorities</h2><span class="count-badge">${Math.min(tasks.length, 4)}</span></div>${tasks
      .slice(0, 4)
      .map(
        (t) =>
          `<button class="priority-row" onclick="W.open('${t.route}')"><span class="priority-icon ${t.urgent ? "warning" : ""}">${icon(t.icon)}</span><span><b>${t.title}</b><small>${esc(t.body)}</small></span>${icon("chevron")}</button>`,
      )
      .join(
        "",
      )}</section><section class="panel upcoming-panel"><div class="panel-head"><h2>Coming up</h2><button class="link" onclick="W.open('Schedule')">Schedule ${icon("arrow")}</button></div>${upcoming.map(({ week, g }) => (g ? `<div class="upcoming-row"><span class="week-badge">WK<b>${week}</b></span>${logo(g.a === state.team ? g.b : g.a)}<span><b>${clubs[g.a === state.team ? g.b : g.a][2]}</b><small>${g.a === state.team ? "Home" : "Away"}</small></span><span class="upcoming-tag">${week === state.week + 1 ? "NEXT" : "—"}</span></div>` : `<div class="upcoming-row"><span class="week-badge">WK<b>${week}</b></span><span>Bye week<small>Rest and preparation</small></span></div>`)).join("") || '<p class="pad subtitle">The offseason schedule is open.</p>'}</section></div></div><div class="dashboard-bottom"><section class="panel key-players"><div class="panel-head"><h2>Squad leaders</h2><button class="link" onclick="W.open('Roster')">View squad ${icon("arrow")}</button></div><div class="leaders-grid">${leaders.map((p) => `<button class="leader-card" onclick="W.player('${p.id}')">${portrait(p)}<span class="ovr-pill ${p.ovr >= 90 ? "elite" : "good"}">${p.ovr}</span><b>${esc(p.name)}</b><small>${esc(p.realPosition || p.pos)} · ${p.age} years</small></button>`).join("")}</div></section><section class="panel preparation-panel"><div class="panel-head"><h2>Weekly preparation</h2>${icon("target")}</div><div class="pad"><div class="preparation-value"><b>${f.preparation.familiarity}<span>%</span></b><span>Scheme familiarity</span></div><div class="meter"><i style="width:${f.preparation.familiarity}%"></i></div><div class="kv"><span>Practice intensity</span><b>${f.preparation.intensity}%</b></div><button class="secondary small" onclick="W.open('Medical')">Adjust preparation ${icon("arrow")}</button></div></section></div><details class="delegation-details"><summary>${icon("play")} Assistant delegation & simulation <span>⌄</span></summary><div><p class="subtitle">Your coordinators use the same execution engine. Set directives, then delegate a game or a period.</p><div class="delegation-grid">${Object.entries(
      f.directives,
    )
      .map(
        ([key, value]) =>
          `<label class="f-check"><input type="checkbox" ${value ? "checked" : ""} onchange="F.action('directive','${key}',this.checked)">${{ protectQB: "Protect the quarterback", feedRB: "Feed the starting running back", rookies: "Young players in late blowouts", halftime: "Speed up when trailing at halftime" }[key]}</label>`,
      )
      .join(
        "",
      )}</div><div class="f-actions"><button onclick="F.holiday(1)" ${isBusy() ? "disabled" : ""}>Sim next game</button><button class="secondary" onclick="F.holiday(4)" ${isBusy() ? "disabled" : ""}>Sim 4 weeks</button><button class="secondary" onclick="F.holiday(25)" ${isBusy() ? "disabled" : ""}>Sim to offseason</button></div><p class="subtitle">Stops at the offseason or when roster compliance needs your attention.</p></div></details>`;
  };
  const originalRender = render;
  render = function () {
    if (view === "Overview") {
      setSection("Overview");
      view = "Franchise";
    }
    originalRender();
    document.body.classList.add("workspace-ready");
    let section = active(),
      tabNow = window.Nav?.tabLabel(section) ?? null,
      last = trail.at(-1);
    if (!last || last[0] !== section) {
      // Returning from Back replays an entry already on the trail.
      if (!returning) trail.push([section, tabNow]);
      trail = trail.slice(-40);
    } else last[1] = tabNow;
    returning = false;
    // CSS hooks (e.g. the viewport UI scale skips Matchday).
    document.body.dataset.route = section;
    navigation();
    header();
    // Compact title bar: the page name on the left, help (and any real per-screen action) on the right.
    // The breadcrumb already names club / section / page, so no eyebrow, tagline or jump links here.
    let title = document.querySelector("#app>.title-row");
    if (title) title.classList.add("gd-titlebar");
    if (view === "Franchise" && title) {
      let [name] = descriptions[section] || [section];
      title.innerHTML = `<h1>${name}</h1>${helpControls}`;
      document.querySelector(".f-tabs")?.remove();
    }
    if (title && view !== "Franchise") {
      let names = {
        Matchday: "Matchday",
        "Game plan": "Tactics",
        Schedule: "Schedule",
        "Media room": "Media room",
        "Head coach": "Head coach",
      };
      if (names[view]) title.querySelector("h1").textContent = names[view];
      // Older screens (Matchday, Tactics, Media room) render their own title row: keep the h1 and
      // any real actions, drop the season eyebrow, tagline and decorative status tag.
      title
        .querySelectorAll(".eyebrow, .subtitle, :scope > .tag")
        .forEach((n) => n.remove());
      if (!title.querySelector("[onclick=\"W.help()\"]"))
        title.insertAdjacentHTML("beforeend", helpControls);
    }
    syncMobileNavigation();
    enhanceTables();
  };
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      W.command();
    }
    if (e.key === "Escape") document.body.classList.remove("nav-visible");
    if (
      e.altKey &&
      e.key === "ArrowLeft" &&
      !document.getElementById("modal")?.open &&
      !e.target.closest?.("input,textarea,select")
    ) {
      e.preventDefault();
      W.back();
    }
  });
  // The mouse "back" side button follows the in-app trail.
  document.addEventListener("mouseup", (e) => {
    if (e.button === 3 && !document.getElementById("modal")?.open) {
      e.preventDefault();
      W.back();
    }
  });
  showHelp = () => W.help();
  showLicensing = () => W.sources();
  if (view === "Overview") F.tab("Overview");
  else render();
}
