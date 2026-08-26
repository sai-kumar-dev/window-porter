(() => {
  "use strict";

  const FORMAT = "windowporter";
  const FORMAT_VERSION = 1;
  const MAX_TABS = 5000;
  const GROUP_NONE = -1;

  const TRACKING_KEYS = new Set([
    "gclid", "dclid", "fbclid", "msclkid", "mc_cid", "mc_eid",
    "igshid", "yclid", "_hsenc", "_hsmi"
  ]);

  const SENSITIVE_KEYS = new Set([
    "access_token", "id_token", "auth_token", "oauth_token",
    "token", "sso_token", "ticket"
  ]);

  const GROUP_COLORS = new Set([
    "grey", "blue", "red", "yellow", "green",
    "pink", "purple", "cyan", "orange"
  ]);

  function localTimestamp(date = new Date()) {
    const p = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`;
  }

  function cleanFilenamePart(value) {
    const cleaned = String(value || "")
      .trim()
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[.\-\s]+|[.\-\s]+$/g, "");
    return (cleaned || "Window").slice(0, 100);
  }

  function buildBaseName(name, date = new Date()) {
    return `${cleanFilenamePart(name)}__${localTimestamp(date)}`;
  }

  function sanitizeUrl(rawUrl) {
    if (typeof rawUrl !== "string" || !rawUrl) return rawUrl;
    try {
      const url = new URL(rawUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") return rawUrl;

      const keys = Array.from(url.searchParams.keys());
      for (const key of keys) {
        const lower = key.toLowerCase();
        if (lower.startsWith("utm_") || TRACKING_KEYS.has(lower) || SENSITIVE_KEYS.has(lower)) {
          url.searchParams.delete(key);
        }
      }

      if (url.hash && url.hash.includes("=")) {
        const rawHash = url.hash.slice(1);
        const hashParams = new URLSearchParams(rawHash);
        let changed = false;
        for (const key of Array.from(hashParams.keys())) {
          const lower = key.toLowerCase();
          if (lower.startsWith("utm_") || TRACKING_KEYS.has(lower) || SENSITIVE_KEYS.has(lower)) {
            hashParams.delete(key);
            changed = true;
          }
        }
        if (changed) {
          const rebuilt = hashParams.toString();
          url.hash = rebuilt ? `#${rebuilt}` : "";
        }
      }

      return url.toString();
    } catch {
      return rawUrl;
    }
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function normalizeColor(color) {
    return GROUP_COLORS.has(color) ? color : "grey";
  }

  function countSession(session) {
    let tabs = 0;
    let groups = 0;
    let pinned = 0;
    for (const win of session.windows || []) {
      tabs += Array.isArray(win.tabs) ? win.tabs.length : 0;
      groups += Array.isArray(win.groups) ? win.groups.length : 0;
      pinned += Array.isArray(win.tabs) ? win.tabs.filter((t) => t.pinned).length : 0;
    }
    return { windows: (session.windows || []).length, tabs, groups, pinned };
  }

  function validateSession(input) {
    const errors = [];
    const warnings = [];

    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { ok: false, errors: ["Session must be a JSON object."], warnings };
    }

    if (input.format !== FORMAT) {
      errors.push(`Unsupported format "${input.format ?? "missing"}".`);
    }

    if (input.formatVersion !== FORMAT_VERSION) {
      errors.push(`Unsupported formatVersion "${input.formatVersion ?? "missing"}"; this build supports version ${FORMAT_VERSION}.`);
    }

    if (!Array.isArray(input.windows) || input.windows.length === 0) {
      errors.push("Session must contain at least one window.");
    }

    let tabCount = 0;

    if (Array.isArray(input.windows)) {
      input.windows.forEach((win, wi) => {
        if (!win || typeof win !== "object") {
          errors.push(`Window ${wi + 1} is invalid.`);
          return;
        }

        if (!Array.isArray(win.tabs) || win.tabs.length === 0) {
          errors.push(`Window ${wi + 1} must contain at least one tab.`);
          return;
        }

        const groupIds = new Set();
        if (Array.isArray(win.groups)) {
          for (const group of win.groups) {
            if (!group || typeof group !== "object" || typeof group.id !== "string" || !group.id) {
              errors.push(`Window ${wi + 1} contains an invalid group.`);
              continue;
            }
            if (groupIds.has(group.id)) {
              errors.push(`Window ${wi + 1} has duplicate group id "${group.id}".`);
            }
            groupIds.add(group.id);
          }
        }

        const positions = new Set();
        let activeCount = 0;
        win.tabs.forEach((tab, ti) => {
          tabCount += 1;
          if (!tab || typeof tab !== "object") {
            errors.push(`Window ${wi + 1}, tab ${ti + 1} is invalid.`);
            return;
          }
          if (typeof tab.url !== "string" || tab.url.trim() === "") {
            errors.push(`Window ${wi + 1}, tab ${ti + 1} has no URL.`);
          }
          if (typeof tab.url === "string" && tab.url.length > 131072) {
            errors.push(`Window ${wi + 1}, tab ${ti + 1} URL is unreasonably large.`);
          }
          if (!Number.isInteger(tab.position) || tab.position < 0) {
            errors.push(`Window ${wi + 1}, tab ${ti + 1} has an invalid position.`);
          } else if (positions.has(tab.position)) {
            errors.push(`Window ${wi + 1} has duplicate tab position ${tab.position}.`);
          } else {
            positions.add(tab.position);
          }
          if (tab.active) activeCount += 1;
          if (tab.group !== null && tab.group !== undefined && !groupIds.has(tab.group)) {
            warnings.push(`Window ${wi + 1}, tab ${ti + 1} references missing group "${tab.group}" and will be restored ungrouped.`);
          }
          if (tab.pinned && tab.group) {
            warnings.push(`Window ${wi + 1}, tab ${ti + 1} is both pinned and grouped; target browsers may ungroup or unpin it.`);
          }
        });
        if (activeCount === 0) {
          warnings.push(`Window ${wi + 1} has no active tab marker; the browser will choose an active tab.`);
        } else if (activeCount > 1) {
          warnings.push(`Window ${wi + 1} has multiple active tab markers; the last successfully activated tab may win.`);
        }
      });
    }

    if (tabCount > MAX_TABS) {
      errors.push(`Session contains ${tabCount} tabs; the safety limit is ${MAX_TABS}.`);
    }

    return { ok: errors.length === 0, errors, warnings, counts: countSession(input) };
  }

  function sessionFromTxt(text, name = "Imported URLs", generator = {}) {
    const lines = String(text || "").split(/\r?\n/).map(line => line.trim());
    
    let isV2 = false;
    if (lines[0] === "# Window Porter URL List v2") {
      isV2 = true;
    }

    const windows = [];
    let currentWindow = null;
    let urlCount = 0;

    for (const line of lines) {
      if (!line) continue;
      
      if (/^# wp-window:[1-9]\d*$/.test(line) && isV2) {
        if (currentWindow && currentWindow.length > 0) windows.push(currentWindow);
        currentWindow = [];
        continue;
      }
      
      if (line.startsWith("#")) continue;

      if (!currentWindow) currentWindow = [];
      currentWindow.push(line);
      urlCount++;
    }
    
    if (currentWindow && currentWindow.length > 0) {
      windows.push(currentWindow);
    }

    if (urlCount === 0) {
      throw new Error("The TXT file contains no URLs.");
    }
    if (urlCount > MAX_TABS) {
      throw new Error(`The TXT file contains ${urlCount} URLs; the safety limit is ${MAX_TABS}.`);
    }

    const windowsObjs = windows.map((winUrls, wi) => ({
      ordinal: wi,
      state: "normal",
      focused: wi === 0,
      incognito: false,
      bounds: null,
      groups: [],
      tabs: winUrls.map((url, i) => ({
        position: i,
        url,
        title: url,
        pinned: false,
        active: i === 0,
        muted: false,
        group: null
      }))
    }));

    return {
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      createdAt: new Date().toISOString(),
      name,
      scope: windowsObjs.length > 1 ? "all-windows" : "current-window",
      generator: Object.assign({
        name: "Window Porter",
        version: "unknown",
        source: "txt-import"
      }, generator),
      windows: windowsObjs
    };
  }

  
  function classifyUrl(url) {
    if (!url) return { class: "BLANK", key: "" };
    
    try {
      const u = new URL(url);
      const isNewTab = (u.protocol === "chrome:" && (u.hostname === "newtab" || u.pathname.includes("newtab"))) ||
                       (u.protocol === "edge:" && (u.hostname === "newtab" || u.pathname.includes("newtab"))) ||
                       (u.protocol === "about:" && (u.pathname === "newtab" || u.pathname.includes("newtab"))) ||
                       (u.protocol === "brave:" && (u.hostname === "newtab" || u.pathname.includes("newtab")));
      if (isNewTab) return { class: "NEW_TAB", key: "newtab" };
      if (u.protocol === "about:" && u.pathname === "blank") return { class: "BLANK", key: "blank" };

      if (['javascript:', 'data:', 'blob:'].includes(u.protocol) || !['http:', 'https:'].includes(u.protocol)) {
        return { class: "RESTRICTED", key: url };
      }
      return { class: "NORMAL", key: url };
    } catch (e) {
      return { class: "RESTRICTED", key: url };
    }
  }

  function windowSimilarity(savedWindow, liveWindow) {
    const savedKeys = (savedWindow.tabs || []).map(t => classifyUrl(t.url));
    const liveKeys = (liveWindow.tabs || []).map(t => classifyUrl(t.url));
    
    const liveCounts = {};
    for (const k of liveKeys) {
       const id = k.class + "||" + k.key;
       liveCounts[id] = (liveCounts[id] || 0) + 1;
    }
    
    let matchedWeight = 0;
    let savedWeight = 0;
    
    for (const k of savedKeys) {
      const id = k.class + "||" + k.key;
      let w = 1.0;
      if (k.class === "NEW_TAB" || k.class === "BLANK") w = 0.5;
      savedWeight += w;
      if (liveCounts[id] > 0) {
        liveCounts[id]--;
        matchedWeight += w;
      }
    }
    
    let liveWeight = 0;
    for (const k of liveKeys) {
      let w = 1.0;
      if (k.class === "NEW_TAB" || k.class === "BLANK") w = 0.5;
      liveWeight += w;
    }
    
    if (savedWeight === 0 && liveWeight === 0) return 1.0;
    if (savedWeight === 0 || liveWeight === 0) return 0.0;
    
    const onlySavedNewTab = savedKeys.length > 0 && savedKeys.every(k => k.class === "NEW_TAB");
    const onlyLiveNewTab = liveKeys.length > 0 && liveKeys.every(k => k.class === "NEW_TAB");
    if (onlySavedNewTab && onlyLiveNewTab) return 1.0;
    
    const savedCoverage = matchedWeight / savedWeight;
    const liveCoverage = matchedWeight / liveWeight;
    
    return 0.75 * savedCoverage + 0.25 * liveCoverage;
  }

  function buildRestorePlan(savedWindows, liveWindows, mode, duplicatePolicy, currentLiveWindowId) {
    const plan = {
      generatedAt: Date.now(),
      mode,
      duplicatePolicy,
      currentWindowId: currentLiveWindowId,
      windows: [],
      needsReplan: false
    };
    
    // Compute signature of target live windows (specifically current window)
    const targetWins = liveWindows; 
    let signatureStr = "";
    for (const w of targetWins) {
       signatureStr += w.id + ":";
       for (const t of w.tabs || []) {
          signatureStr += t.id + "," + t.url + ";";
       }
       signatureStr += "|";
    }
    plan.liveSignature = signatureStr;
    
    // Only currentLiveWindowId is eligible for automatic assignment
    const currentLiveIndex = liveWindows.findIndex(w => w.id === currentLiveWindowId);
    
    const assignedSaved = new Set();
    const mapping = new Map(); // savedIndex -> liveIndex
    const ambiguousSaved = new Set();
    
    let bestScore = -1;
    let bestS = -1;
    if (mode !== "new-window" && currentLiveIndex !== -1) {
      
      
      for (let s = 0; s < savedWindows.length; s++) {
        const score = windowSimilarity(savedWindows[s], liveWindows[currentLiveIndex]);
        if (score > bestScore) {
          bestScore = score;
          bestS = s;
        }
      }
      
      if (bestScore > 0.35) {
        let ambiguous = false;
        let ambiguousList = [bestS];
        for (let s = 0; s < savedWindows.length; s++) {
          if (s !== bestS) {
            const score = windowSimilarity(savedWindows[s], liveWindows[currentLiveIndex]);
            if (Math.abs(score - bestScore) < 0.08) {
              ambiguous = true;
              ambiguousList.push(s);
            }
          }
        }
        
        if (ambiguous) {
          for (const s of ambiguousList) ambiguousSaved.add(s);
        } else {
          mapping.set(bestS, currentLiveIndex);
          assignedSaved.add(bestS);
        }
      }
    }
    
    for (let swi = 0; swi < savedWindows.length; swi++) {
      const savedWin = savedWindows[swi];
      let targetId = "new";
      let targetType = "new";
      let lowConfidence = false;
      let ambiguous = false;
      let targetLabel = "New Window";
      
      if (mode !== "new-window" && currentLiveIndex !== -1) {
        if (mapping.has(swi)) {
           targetId = currentLiveWindowId;
           targetType = "existing";
           targetLabel = "Current Window";
        } else {
           if (ambiguousSaved.has(swi)) {
              ambiguous = true;
           } else if (!mapping.size && swi === bestS) {
              lowConfidence = true;
           } else if (!mapping.size && bestS === -1 && swi === 0) {
              lowConfidence = true;
           }
        }
      }
      
      let created = 0;
      let reused = 0;
      let skipped = 0;
      const tabActions = [];
      const liveCounts = {};
      
      let targetWin = targetId !== "new" ? liveWindows.find(w => w.id === targetId) : null;
      
      if (targetWin) {
        for (const t of targetWin.tabs || []) {
          const id = classifyUrl(t.url).class + "||" + classifyUrl(t.url).key;
          if (!liveCounts[id]) liveCounts[id] = [];
          liveCounts[id].push(t);
        }
      }
      
      for (const st of savedWin.tabs || []) {
        const id = classifyUrl(st.url).class + "||" + classifyUrl(st.url).key;
        if (targetWin && liveCounts[id] && liveCounts[id].length > 0 && duplicatePolicy !== "create-all") {
          const matchTab = liveCounts[id].shift();
          if (duplicatePolicy === "reuse") {
            reused++;
            tabActions.push({ action: "reuse", savedTab: st, liveTabId: matchTab.id });
          } else if (duplicatePolicy === "skip") {
            skipped++;
            tabActions.push({ action: "skip", savedTab: st, liveTabId: matchTab.id });
          }
        } else {
          created++;
          tabActions.push({ action: "create", savedTab: st });
        }
      }
      
      let score = 0;
      if (targetWin) {
        score = windowSimilarity(savedWin, targetWin);
      }
      
      plan.windows.push({
        savedWindowOrdinal: savedWin.ordinal,
        targetId,
        targetType,
        targetLabel,
        score,
        lowConfidence,
        ambiguous,
        created,
        reused,
        skipped,
        tabActions
      });
    }
    
    return plan;
  }
function parseImportedFile(filename, text, generator = {}) {
    const lower = String(filename || "").toLowerCase();
    if (lower.endsWith(".txt")) {
      return sessionFromTxt(text, cleanFilenamePart(filename.replace(/\.txt$/i, "")), generator);
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new Error(`Invalid JSON: ${error.message}`);
    }
    const validation = validateSession(parsed);
    if (!validation.ok) {
      throw new Error(validation.errors.join(" "));
    }
    return parsed;
  }

  function toTxt(session) {
    const lines = ["# Window Porter URL List v2"];
    (session.windows || []).forEach((win, i) => {
      lines.push("");
      lines.push(`# wp-window:${i + 1}`);
      for (const tab of win.tabs || []) {
        if (tab.url) lines.push(tab.url);
      }
    });
    return lines.join("\n") + "\n";
  }

  function toHtml(session) {
    const name = escapeHtml(session.name || "Window Porter Session");
    const created = escapeHtml(session.createdAt || "");
    const blocks = [];

    (session.windows || []).forEach((win, wi) => {
      const groupMap = new Map((win.groups || []).map((g) => [g.id, g]));
      const tabRows = (win.tabs || []).map((tab) => {
        const group = tab.group ? groupMap.get(tab.group) : null;
        const groupText = group ? escapeHtml(group.title || group.id) : "Ungrouped";
        const title = escapeHtml(tab.title || tab.url);
        const href = escapeHtml(tab.url);
        const flags = [
          tab.pinned ? "Pinned" : "",
          tab.active ? "Active" : "",
          tab.muted ? "Muted" : ""
        ].filter(Boolean).join(" · ");

        return `<li>
          <a href="${href}" rel="noreferrer">${title}</a>
          <div class="meta">${groupText}${flags ? ` · ${escapeHtml(flags)}` : ""}</div>
          <code>${href}</code>
        </li>`;
      }).join("\n");

      blocks.push(`<section>
        <h2>Window ${wi + 1}</h2>
        <p>${(win.tabs || []).length} tabs · ${(win.groups || []).length} groups</p>
        <ol>${tabRows}</ol>
      </section>`);
    });

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name}</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
  body { max-width: 980px; margin: 40px auto; padding: 0 22px; line-height: 1.45; }
  header { margin-bottom: 32px; }
  h1 { margin-bottom: 6px; }
  section { margin: 28px 0; }
  li { margin: 14px 0 20px; }
  a { font-weight: 650; overflow-wrap: anywhere; }
  code { display: block; margin-top: 4px; opacity: .72; overflow-wrap: anywhere; white-space: normal; }
  .meta { font-size: .9rem; opacity: .75; margin-top: 3px; }
</style>
</head>
<body>
<header>
  <h1>${name}</h1>
  <div>Created ${created} · Window Porter WPS v${FORMAT_VERSION}</div>
</header>
${blocks.join("\n")}
</body>
</html>`;
  }


  function tabRef(windowIndex, position) {
    return `w${windowIndex}:t${position}`;
  }

  function subsetSession(session, selectedRefs) {
    const validation = validateSession(session);
    if (!validation.ok) throw new Error(validation.errors.join(" "));

    const selected = selectedRefs ? new Set(selectedRefs.map(String)) : null;
    const result = JSON.parse(JSON.stringify(session));
    const windows = [];

    (session.windows || []).forEach((win, wi) => {
      const chosenTabs = (win.tabs || []).filter((tab) => !selected || selected.has(tabRef(wi, tab.position)));
      if (!chosenTabs.length) return;

      const usedGroups = new Set(chosenTabs.map((tab) => tab.group).filter(Boolean));
      const copiedGroups = (win.groups || [])
        .filter((group) => usedGroups.has(group.id))
        .map((group) => ({ ...group }));

      const copiedTabs = chosenTabs.map((tab, index) => ({ ...tab, position: index }));
      if (!copiedTabs.some((tab) => tab.active)) copiedTabs[0].active = true;
      let seenActive = false;
      for (const tab of copiedTabs) {
        if (tab.active && !seenActive) seenActive = true;
        else if (tab.active) tab.active = false;
      }

      for (const group of copiedGroups) {
        const members = copiedTabs.filter((tab) => tab.group === group.id);
        group.firstPosition = members.length ? Math.min(...members.map((tab) => tab.position)) : 0;
      }

      windows.push({ ...win, ordinal: windows.length, groups: copiedGroups, tabs: copiedTabs });
    });

    if (!windows.length) throw new Error("Select at least one tab.");
    result.windows = windows;
    result.selection = selected ? { mode: "custom", tabCount: countSession(result).tabs } : { mode: "all" };
    return result;
  }

  function sessionMeta(session) {
    const counts = countSession(session);
    return {
      ...counts,
      name: session.name || "Window Porter Session",
      createdAt: session.createdAt || "",
      sourcePlatform: session.generator && (session.generator.platform || session.generator.source) || "unknown",
      sourceVersion: session.generator && session.generator.version || "unknown",
      formatVersion: session.formatVersion
    };
  }

  globalThis.WP_CORE = {
    FORMAT,
    FORMAT_VERSION,
    MAX_TABS,
    GROUP_NONE,
    GROUP_COLORS,
    localTimestamp,
    cleanFilenamePart,
    buildBaseName,
    sanitizeUrl,
    escapeHtml,
    normalizeColor,
    countSession,
    validateSession,
    sessionFromTxt,
    parseImportedFile,
    toTxt,
    toHtml,
    classifyUrl,
    windowSimilarity,
    buildRestorePlan,
    tabRef,
    subsetSession,
    sessionMeta
  };
})();
