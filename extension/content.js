/*
 * Improved Attendance – content script for attendance.42lyon.fr
 *
 * Reads the "done / to do" hours that the /me page shows above its progress
 * bar, then adds a panel under it: hours left, hours needed per day to reach
 * the monthly goal, current pace, and a list of the remaining days of the
 * month that you can switch on or off ("I'm coming that day" or not).
 *
 * The site is a SvelteKit single-page app, so the page is re-rendered without
 * reloads: a MutationObserver re-checks the page and redraws the panel when
 * the numbers or the displayed month change.
 */
(() => {
  "use strict";

  const api = globalThis.browser ?? globalThis.chrome;

  const PANEL_ID = "ia-panel";
  const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
  const HEAVY_DAY_MIN = 10 * 60; // above this, the per-day target is shown as a warning

  const DEFAULT_SETTINGS = { weekdays: [1, 2, 3, 4, 5], includeToday: true };

  let settings = { ...DEFAULT_SETTINGS };
  let overrides = {}; // { "YYYY-MM-DD": true | false } days switched by hand
  let settingsOpen = false;
  let lastSignature = "";

  /* ---------- translations (follows the site's language: fr or en) ---------- */

  const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;

  const I18N = {
    fr: {
      days: ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"],
      today: "Auj.",
      title: "Objectif",
      settings: "Réglages",
      close: "Fermer",
      done: "Fait",
      goal: "Objectif",
      left: "Reste",
      perDay: "Par jour",
      leftToday: "Reste aujourd'hui",
      todayProgress: (done, quota) => `${done} faites sur ${quota}`,
      reached: "Atteint",
      percentDone: (p) => `${p} % fait`,
      monthOver: "mois terminé",
      plannedDays: (n) => `${plural(n, "jour")} de présence ${n > 1 ? "prévus" : "prévu"}`,
      noPlannedDays: "aucun jour prévu : coche des jours ci-dessous",
      pace: (v) => `rythme actuel ${v}/jour`,
      projection: (v) => `projection fin de mois ${v}`,
      holiday: "férié",
      off: "off",
      dayTitle: (holiday, on) =>
        `${holiday ? `${holiday} (férié) — ` : ""}${on ? "Je viens" : "Je ne viens pas"} — clic pour changer`,
      remainingDays: "Jours restants · clique sur un jour pour dire si tu viens",
      reset: "Réinitialiser",
      usualDays: "Jours où je viens d'habitude",
      includeToday: "Compter aujourd'hui dans les jours restants",
      holidays: {
        newYear: "Jour de l'an", easterMonday: "Lundi de Pâques", labour: "Fête du Travail",
        victory: "Victoire 1945", ascension: "Ascension", whitMonday: "Lundi de Pentecôte",
        bastille: "Fête nationale", assumption: "Assomption", allSaints: "Toussaint",
        armistice: "Armistice", christmas: "Noël",
      },
    },
    en: {
      days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      today: "Today",
      title: "Goal",
      settings: "Settings",
      close: "Close",
      done: "Done",
      goal: "Goal",
      left: "Left",
      perDay: "Per day",
      leftToday: "Left today",
      todayProgress: (done, quota) => `${done} done of ${quota}`,
      reached: "Reached",
      percentDone: (p) => `${p}% done`,
      monthOver: "month over",
      plannedDays: (n) => `${plural(n, "presence day")} planned`,
      noPlannedDays: "no day planned: tick some days below",
      pace: (v) => `current pace ${v}/day`,
      projection: (v) => `end-of-month projection ${v}`,
      holiday: "holiday",
      off: "off",
      dayTitle: (holiday, on) =>
        `${holiday ? `${holiday} (public holiday) — ` : ""}${on ? "I'm coming" : "Not coming"} — click to change`,
      remainingDays: "Remaining days · click a day to say whether you're coming",
      reset: "Reset",
      usualDays: "Days I usually come",
      includeToday: "Count today as a remaining day",
      holidays: {
        newYear: "New Year's Day", easterMonday: "Easter Monday", labour: "Labour Day",
        victory: "Victory in Europe Day", ascension: "Ascension Day", whitMonday: "Whit Monday",
        bastille: "Bastille Day", assumption: "Assumption Day", allSaints: "All Saints' Day",
        armistice: "Armistice Day", christmas: "Christmas Day",
      },
    },
  };

  let lang = "fr";
  let t = I18N.fr;

  /** The site serves English at /… and French at /fr/…, and sets <html lang>. */
  function detectLang() {
    const path = location.pathname;
    if (/^\/fr(\/|$)/.test(path)) return "fr";
    if (/^\/en(\/|$)/.test(path)) return "en";
    return (document.documentElement.lang || "").toLowerCase().startsWith("fr") ? "fr" : "en";
  }

  /* ---------- helpers ---------- */

  const pad = (n) => String(n).padStart(2, "0");
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  /** "123:45" -> minutes, anything else -> null */
  function parseHM(text) {
    const m = /^(\d+):(\d{2})$/.exec((text ?? "").trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }

  /** minutes -> "7h05" */
  function fmt(minutes) {
    const m = Math.max(0, Math.round(minutes));
    return `${Math.floor(m / 60)}h${pad(m % 60)}`;
  }

  /** French public holidays of a year, as a Map "YYYY-MM-DD" -> key in t.holidays. */
  const holidayCache = new Map();
  function frenchHolidays(year) {
    if (holidayCache.has(year)) return holidayCache.get(year);
    // Easter Sunday (anonymous Gregorian algorithm)
    const a = year % 19, b = Math.floor(year / 100), c = year % 100;
    const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    const easter = new Date(year, month, day);
    const plus = (n) => new Date(year, easter.getMonth(), easter.getDate() + n);
    const list = [
      [new Date(year, 0, 1), "newYear"],
      [plus(1), "easterMonday"],
      [new Date(year, 4, 1), "labour"],
      [new Date(year, 4, 8), "victory"],
      [plus(39), "ascension"],
      [plus(50), "whitMonday"],
      [new Date(year, 6, 14), "bastille"],
      [new Date(year, 7, 15), "assumption"],
      [new Date(year, 10, 1), "allSaints"],
      [new Date(year, 10, 11), "armistice"],
      [new Date(year, 11, 25), "christmas"],
    ];
    const map = new Map(list.map(([date, name]) => [dateKey(date), name]));
    holidayCache.set(year, map);
    return map;
  }

  /** Whether a day counts as a presence day when not switched by hand. */
  function isDefaultOn(d) {
    return settings.weekdays.includes(d.getDay()) && !frenchHolidays(d.getFullYear()).has(dateKey(d));
  }

  const monthLabel = (d) =>
    new Intl.DateTimeFormat(lang, { month: "long", year: "numeric" }).format(d);

  /* ---------- reading the page ---------- */

  /**
   * Each progress block on /me looks like:
   *   <div>
   *     <div> … <div class="… rounded-full … tabular-nums"><span>DONE</span><span>/</span><span>TODO</span></div> … </div>
   *     <div aria-label="user progress"> … </div>
   *   </div>
   * Returns the block with the biggest goal (the site does the same to pick its reference).
   */
  function readProgress() {
    let best = null;
    for (const bar of document.querySelectorAll('[aria-label="user progress"]')) {
      const root = bar.parentElement;
      const pill = root?.querySelector("div.rounded-full.tabular-nums");
      const spans = pill ? pill.querySelectorAll(":scope > span") : [];
      if (spans.length < 3) continue;
      const done = parseHM(spans[0].textContent);
      const todo = parseHM(spans[spans.length - 1].textContent);
      if (done == null || todo == null) continue;
      if (!best || todo > best.todo) best = { root, done, todo };
    }
    return best;
  }

  /**
   * Today's row in the site's timeline. Its header looks like:
   *   <span class="text-sm font-semibold">17</span> <span …>jeudi</span> … <div class="… ml-auto …">
   *     [<span …bg-yellow…>+ 01:20</span>]  <span …>06:20</span>
   *   </div>
   * The last HH:MM is the day's total (saved + session in progress); "+ HH:MM" is the
   * unsaved part of the current session. The site's "done" counts saved time only.
   * Returns { saved, total } in minutes, or null when the row can't be found.
   */
  function readTodayHours() {
    const today = new Date();
    const dayNumber = String(today.getDate());
    const weekdays = ["fr", "en"].map((l) => today.toLocaleDateString(l, { weekday: "long" }).toLowerCase());
    for (const num of document.querySelectorAll("span.text-sm.font-semibold")) {
      if (num.closest(`#${PANEL_ID}`) || num.textContent.trim() !== dayNumber) continue;
      const weekday = num.nextElementSibling?.textContent.trim().toLowerCase();
      if (!weekdays.includes(weekday)) continue;
      const header = num.parentElement?.parentElement;
      const box = header?.querySelector(":scope > div.ml-auto");
      let total = 0;
      let unsaved = 0;
      for (const span of box ? box.querySelectorAll("span") : []) {
        const text = span.textContent.trim();
        const plus = /^\+\s*(\d+:\d{2})$/.exec(text);
        if (plus) unsaved = parseHM(plus[1]);
        else if (parseHM(text) != null) total = parseHM(text);
      }
      return { saved: Math.max(0, total - unsaved), total };
    }
    return null;
  }

  /**
   * The month shown on /me can be changed by the user. Look for a text node
   * reading exactly like "décembre 2026" / "December 2026" (±12 months).
   * Falls back to the current month.
   */
  function detectMonth() {
    const now = new Date();
    const labels = new Map();
    for (let off = -12; off <= 12; off++) {
      const d = new Date(now.getFullYear(), now.getMonth() + off, 1);
      for (const locale of ["fr", "en"]) {
        const label = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" })
          .format(d)
          .toLowerCase();
        labels.set(label, d);
      }
    }
    const scope = document.querySelector("main") ?? document.body;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        node.parentElement?.closest(`#${PANEL_ID}`) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    for (let node; (node = walker.nextNode()); ) {
      const text = node.textContent.trim().toLowerCase();
      if (text.length && text.length < 25 && labels.has(text)) return labels.get(text);
    }
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }

  /* ---------- computing ---------- */

  function compute(month, done, todo, todayHours) {
    const now = new Date();
    const today = startOfDay(now);
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const lastDay = new Date(year, monthIndex + 1, 0).getDate();

    const days = [];
    for (let i = 1; i <= lastDay; i++) {
      const d = new Date(year, monthIndex, i);
      const key = dateKey(d);
      const isToday = d.getTime() === today.getTime();
      const isPast = d < today || (isToday && !settings.includeToday);
      const on = key in overrides ? overrides[key] : isDefaultOn(d);
      const holidayKey = frenchHolidays(year).get(key);
      const holiday = holidayKey ? t.holidays[holidayKey] : null;
      days.push({ d, key, isToday, isPast, on, holiday, overridden: key in overrides });
    }

    const state =
      year < today.getFullYear() || (year === today.getFullYear() && monthIndex < today.getMonth())
        ? "past"
        : year > today.getFullYear() || monthIndex > today.getMonth()
          ? "future"
          : "present";

    // Today's hours, only meaningful for the current month.
    const knownToday = state === "present" && todayHours != null;
    const todaySaved = knownToday ? Math.min(todayHours.saved, done) : 0;
    const todayDone = knownToday ? todayHours.total : 0; // saved + session in progress
    const base = done - todaySaved; // saved before today
    const leftFromToday = Math.max(0, todo - base); // what was left this morning

    const remaining = Math.max(0, todo - done);
    const upcoming = days.filter((x) => !x.isPast);
    const planned = upcoming.filter((x) => x.on);
    const todayPlanned = planned.some((x) => x.isToday);
    const futurePlanned = planned.filter((x) => !x.isToday);

    // Today's quota is fixed for the day: what was left this morning split over
    // the planned days, today included. Hours done today count toward it, and
    // the next days share whatever is still missing after today.
    let quotaToday = null;
    let todayLeft = null;
    let perDay = null;
    if (todayPlanned) {
      quotaToday = leftFromToday / planned.length;
      todayLeft = Math.max(0, quotaToday - todayDone);
      const afterToday = Math.max(0, leftFromToday - Math.max(todayDone, quotaToday));
      perDay = futurePlanned.length ? afterToday / futurePlanned.length : quotaToday;
    } else if (futurePlanned.length) {
      perDay = Math.max(0, leftFromToday - todayDone) / futurePlanned.length;
    }

    // Pace: average over presence days before today (today's hours are known
    // separately). If today's row wasn't found, "done" includes today's hours,
    // so today counts as an elapsed day instead.
    let pace = null;
    let projection = null;
    if (state !== "present" || knownToday) {
      const before = days.filter((x) => x.d < today && x.on).length;
      pace = before ? base / before : null;
      if (pace != null) {
        projection = base + (todayPlanned ? Math.max(todayDone, pace) : todayDone) + pace * futurePlanned.length;
      }
    } else {
      const elapsed = days.filter((x) => x.d <= today && x.on).length;
      pace = elapsed ? done / elapsed : null;
      if (pace != null) projection = pace * (elapsed + futurePlanned.length);
    }

    return {
      days, remaining, upcoming, planned, perDay, pace, projection, state,
      todayPlanned, quotaToday, todayLeft, todayDone, knownToday,
    };
  }

  /* ---------- rendering ---------- */

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "dataset") Object.assign(node.dataset, v);
      else node.setAttribute(k, v === true ? "" : v);
    }
    for (const child of children.flat()) {
      if (child == null || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function stat(label, value, extraClass = "", sub = null) {
    return el("div", { class: `ia-stat ${extraClass}` },
      el("span", { class: "ia-stat-label" }, label),
      el("span", { class: "ia-stat-value" }, value),
      sub ? el("span", { class: "ia-stat-sub" }, sub) : null,
    );
  }

  function buildPanel(month, done, todo, todayHours) {
    const r = compute(month, done, todo, todayHours);
    const percent = todo ? Math.min(100, (done / todo) * 100) : 100;

    let perDayValue = "—";
    let perDayClass = "ia-accent";
    if (r.remaining === 0) {
      perDayValue = t.reached;
      perDayClass = "ia-good";
    } else if (r.perDay != null) {
      perDayValue = fmt(r.perDay);
      if (r.perDay > HEAVY_DAY_MIN) perDayClass = "ia-warn";
    }

    const panel = el("section", { id: PANEL_ID, "aria-label": "Improved Attendance" },
      el("header", { class: "ia-head" },
        el("div", { class: "ia-title" },
          el("strong", {}, t.title),
          el("span", { class: "ia-muted" }, ` · ${monthLabel(month)}`),
        ),
        el("button", {
          type: "button",
          class: "ia-btn",
          dataset: { action: "toggle-settings" },
          "aria-expanded": String(settingsOpen),
        }, settingsOpen ? t.close : t.settings),
      ),
      el("div", { class: "ia-stats" },
        stat(t.done, fmt(done)),
        stat(t.goal, fmt(todo)),
        stat(t.left, fmt(r.remaining)),
        r.todayPlanned && r.remaining > 0
          ? stat(
            t.leftToday,
            r.todayLeft > 0 ? fmt(r.todayLeft) : "✓",
            r.todayLeft > 0 ? "" : "ia-good",
            r.knownToday ? t.todayProgress(fmt(r.todayDone), fmt(r.quotaToday)) : null,
          )
          : null,
        stat(t.perDay, perDayValue, perDayClass),
      ),
      el("p", { class: "ia-summary" }, summaryText(r, percent)),
      settingsOpen ? buildSettings() : null,
      r.upcoming.length ? buildDays(r) : null,
    );
    return panel;
  }

  function summaryText(r, percent) {
    const parts = [t.percentDone(new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(percent))];
    if (r.state === "past") {
      parts.push(t.monthOver);
    } else if (r.remaining > 0) {
      if (r.planned.length) {
        parts.push(t.plannedDays(r.planned.length));
      } else {
        parts.push(t.noPlannedDays);
      }
    }
    if (r.pace != null) {
      parts.push(t.pace(fmt(r.pace)));
      if (r.state !== "past" && r.remaining > 0) parts.push(t.projection(fmt(r.projection)));
    }
    return parts.join(" · ");
  }

  function buildDays(r) {
    const list = el("div", { class: "ia-days", role: "list" });
    for (const day of r.upcoming) {
      let target;
      if (!day.on) target = day.holiday ? t.holiday : t.off;
      else if (r.remaining === 0) target = "✓";
      else if (day.isToday) target = r.todayLeft > 0 ? fmt(r.todayLeft) : "✓";
      else target = r.perDay != null ? fmt(r.perDay) : "✓";
      list.append(
        el("button", {
          type: "button",
          role: "listitem",
          class: ["ia-day", day.on ? "is-on" : "is-off", day.isToday ? "is-today" : "", day.holiday ? "is-holiday" : "", day.overridden ? "is-manual" : ""].join(" "),
          dataset: { action: "toggle-day", key: day.key, on: String(day.on) },
          title: t.dayTitle(day.holiday, day.on),
          "aria-pressed": String(day.on),
        },
          el("span", { class: "ia-day-name" }, day.isToday ? t.today : t.days[day.d.getDay()]),
          el("span", { class: "ia-day-num" }, day.d.getDate()),
          el("span", { class: "ia-day-target" }, target),
        ),
      );
    }
    return el("div", { class: "ia-days-wrap" },
      el("div", { class: "ia-days-head" },
        el("span", { class: "ia-muted" }, t.remainingDays),
        Object.keys(overrides).length
          ? el("button", { type: "button", class: "ia-link", dataset: { action: "reset-days" } }, t.reset)
          : null,
      ),
      list,
    );
  }

  function buildSettings() {
    const weekdays = el("div", { class: "ia-weekdays" },
      WEEK_ORDER.map((wd) =>
        el("label", { class: "ia-check" },
          el("input", {
            type: "checkbox",
            dataset: { action: "weekday", day: String(wd) },
            checked: settings.weekdays.includes(wd),
          }),
          t.days[wd],
        ),
      ),
    );
    return el("div", { class: "ia-settings" },
      el("div", { class: "ia-settings-row" },
        el("span", { class: "ia-muted" }, t.usualDays),
        weekdays,
      ),
      el("label", { class: "ia-check" },
        el("input", { type: "checkbox", dataset: { action: "include-today" }, checked: settings.includeToday }),
        t.includeToday,
      ),
    );
  }

  /* ---------- events ---------- */

  async function save() {
    await api.storage.local.set({ settings, overrides });
  }

  function onPanelEvent(event) {
    const target = event.target.closest("[data-action]");
    if (!target || !target.closest(`#${PANEL_ID}`)) return;
    const { action } = target.dataset;

    if (event.type === "click") {
      if (action === "toggle-settings") {
        settingsOpen = !settingsOpen;
      } else if (action === "toggle-day") {
        const key = target.dataset.key;
        const wasOn = target.dataset.on === "true";
        if (!wasOn === isDefaultOn(new Date(`${key}T12:00:00`))) delete overrides[key];
        else overrides[key] = !wasOn;
        save();
      } else if (action === "reset-days") {
        overrides = {};
        save();
      } else {
        return;
      }
    } else if (event.type === "change") {
      if (action === "weekday") {
        const wd = Number(target.dataset.day);
        settings.weekdays = target.checked
          ? [...new Set([...settings.weekdays, wd])]
          : settings.weekdays.filter((x) => x !== wd);
      } else if (action === "include-today") {
        settings.includeToday = target.checked;
      } else {
        return;
      }
      save();
    }
    lastSignature = "";
    update();
  }

  /* ---------- main loop ---------- */

  function pruneOverrides() {
    // Forget manual choices for days before the current month.
    const cutoff = dateKey(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    let changed = false;
    for (const key of Object.keys(overrides)) {
      if (key < cutoff) {
        delete overrides[key];
        changed = true;
      }
    }
    if (changed) save();
  }

  function update() {
    const progress = readProgress();
    const existing = document.getElementById(PANEL_ID);

    if (!progress) {
      existing?.remove();
      lastSignature = "";
      return;
    }

    lang = detectLang();
    t = I18N[lang];
    const month = detectMonth();
    const todayHours = readTodayHours();
    const signature = JSON.stringify([
      lang, progress.done, progress.todo, dateKey(month), dateKey(new Date()), todayHours,
      settings, overrides, settingsOpen,
    ]);
    const inPlace = existing && progress.root.nextElementSibling === existing;
    if (inPlace && signature === lastSignature) return;

    const panel = buildPanel(month, progress.done, progress.todo, todayHours);
    if (existing) existing.remove();
    progress.root.after(panel);
    lastSignature = signature;
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      update();
    }, 150);
  }

  async function init() {
    const stored = await api.storage.local.get(["settings", "overrides"]);
    settings = { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) };
    overrides = stored.overrides ?? {};
    pruneOverrides();

    document.addEventListener("click", onPanelEvent);
    document.addEventListener("change", onPanelEvent);

    // Keep several open tabs in sync.
    api.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.settings) settings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue ?? {}) };
      if (changes.overrides) overrides = changes.overrides.newValue ?? {};
      lastSignature = "";
      schedule();
    });

    new MutationObserver(schedule).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    setInterval(schedule, 60_000); // day change at midnight
    update();
  }

  init();
})();
