import { clampTrack, exportAdversaries, exportBackup, exportTemplate, makeCreatureName, makeId, normalizeAdversary, parseAdversaryImport, parseTemplateImport, resizeCreatures, toAdversaryExport, validateBackup } from "./core.mjs";
import { initializeLocalization, t } from "./localization.js";
import OBR, { buildLine, buildShape, isImage } from "@owlbear-rodeo/sdk";

const $ = (selector) => document.querySelector(selector);
const isLocalTest = window.self === window.top;
const state = { library: [], templates: [], encounter: null, fear: 0, expandedAdversaries: new Set(), expandedTrackerFeatures: new Set(), roomId: "local-test", gm: isLocalTest, ready: isLocalTest, fearUnsubscribe: null };
const LIBRARY_KEY = "dha-adversaries-library-v1";
const ADVERSARY_SORT_KEY = "dha-adversaries-sort-v1";
const DEFAULT_ADVERSARY_SORT = "newest-first";
const ADVERSARY_SORTS = new Set(["newest-first", "newest-last", "name-asc", "name-desc", "difficulty-asc", "difficulty-desc"]);
const TEMPLATES_KEY = "dha-adversaries-templates-v1";
const roomKey = (roomId) => `dha-adversaries-running-v1:${encodeURIComponent(roomId)}`;
const fearKey = (roomId) => `dha-adversaries-fear-v1:${encodeURIComponent(roomId)}`;
const FEAR_ROOM_METADATA_KEY = "org.daggerheart-adversary-manager/fear";
const fearPipSymbol = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path d="M16 2.5c-6.8 0-12 5.4-12 12.2 0 5.6 3 11.1 7.2 14.1 1.3.9 3.1.9 4.8.9s3.5 0 4.8-.9C25 25.8 28 20.3 28 14.7 28 7.9 22.8 2.5 16 2.5Z"/><path d="M6.8 12.7c2-3 5.5-3.7 8-.9-.3 3.4-2.4 5.4-5.2 4.9-2.2-.4-3.6-2.1-2.8-4Zm18.4 0c-2-3-5.5-3.7-8-.9.3 3.4 2.4 5.4 5.2 4.9 2.2-.4 3.6-2.1 2.8-4Z" fill="var(--fear-bg, #24232b)"/><ellipse cx="16" cy="23" rx="2.2" ry="3.4" fill="var(--fear-bg, #24232b)"/></svg>';
let currentStatus = null;
const status = (message, error = false, translation = null) => {
  currentStatus = translation ? { ...translation, error } : null;
  const element = $("#status");
  if (!element) return;
  element.textContent = message;
  element.style.color = error ? "#e58e8e" : "";
};
const localized = (key, values) => t(key, values);
const setLocalizedStatus = (key, values = {}, error = false) => status(translateStatus(key, values), error, { key, values });
const localizedErrorKey = (error) => ({
  INVALID_IMPORT_JSON: "importInvalidJson",
  INVALID_BACKUP_JSON: "backupInvalidJson",
  IMPORT_INVALID_JSON: "importInvalidJson",
  IMPORT_NO_ADVERSARIES: "importNoAdversaries",
  IMPORT_BACKUP_USE_BACKUP_IMPORT: "importBackupUseBackupImport",
  IMPORT_MISSING_LIST: "importMissingList",
  TEMPLATE_IMPORT_INVALID_JSON: "templateInvalidJson",
  TEMPLATE_INVALID_JSON: "templateInvalidJson",
  TEMPLATE_INVALID_FORMAT: "templateInvalidFormat",
  TEMPLATE_ADVERSARY_NOT_FOUND: "templateNotFound",
  TEMPLATE_IMPORT_FAILED: "templateImportFailed",
  BACKUP_INVALID_JSON: "backupInvalidJson",
  BACKUP_INVALID_FORMAT: "backupInvalidFormat",
}[error?.code] ?? "unexpected");
const translateStatus = (key, values = {}) => {
  const localizedValues = { ...values };
  if (localizedValues.errorKey) localizedValues.error = localized(`errors.${localizedValues.errorKey}`);
  if (localizedValues.errorCode) {
    const error = localized(`errors.${localizedErrorKey({ code: localizedValues.errorCode })}`);
    localizedValues.error = localizedValues.room
      ? localized("errors.backupRoomInvalid", { room: localizedValues.room, error })
      : error;
  }
  return localized(key, localizedValues);
};
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const display = (value) => escapeHtml(value || "—");
const weaponRangeKey = (value) => ({ "Melee": "melee", "Very Close": "veryClose", "Close": "close", "Far": "far", "Very Far": "veryFar" })[value] ?? value;
const weaponRangeValue = (key) => ({ melee: "Melee", veryClose: "Very Close", close: "Close", far: "Far", veryFar: "Very Far" })[key] ?? key;
const adversaryRoles = ["Standard", "Leader", "Minion", "Ranged", "Skulk", "Social", "Solo", "Support", "Bruiser", "Horde"];
const roleLabel = (role) => { const key = `role.${role.toLowerCase()}`; const translated = localized(key); return translated === key ? role : translated; };
const DICE_PLUS_READY = "dice-plus/isReady";
const DICE_PLUS_ROLL = "dice-plus/roll-request";
const DICE_PLUS_SOURCE = "daggerheart-adversary-manager";
const HP_OVERLAY_KEY = "org.daggerheart-adversary-manager/hp-overlay";
const HP_BAR_COLORS = [{ ratio: 0, color: "#c00c0c" }, { ratio: 0.6, color: "#f3d369" }, { ratio: 0.9, color: "#0cc00c" }];
let dicePlusReady = false;
let dicePlusPlayer = null;
const pendingDicePlusRolls = new Map();
const experienceRollModes = new Map();

function loadLocal() {
  try { state.library = JSON.parse(localStorage.getItem(LIBRARY_KEY) || "[]"); } catch { state.library = []; }
  const savedSort = localStorage.getItem(ADVERSARY_SORT_KEY);
  const sortSelect = $("#adversary-sort");
  sortSelect.value = ADVERSARY_SORTS.has(savedSort) ? savedSort : DEFAULT_ADVERSARY_SORT;
  if (!ADVERSARY_SORTS.has(savedSort)) localStorage.setItem(ADVERSARY_SORT_KEY, DEFAULT_ADVERSARY_SORT);
  try { state.templates = JSON.parse(localStorage.getItem(TEMPLATES_KEY) || "[]"); } catch { state.templates = []; }
  readRoomEncounter();
}
function persistLibrary() { localStorage.setItem(LIBRARY_KEY, JSON.stringify(state.library)); }
function persistTemplates() { localStorage.setItem(TEMPLATES_KEY, JSON.stringify(state.templates)); }
function readRoomEncounter() {
  try { state.encounter = JSON.parse(localStorage.getItem(roomKey(state.roomId)) || "null"); } catch { state.encounter = null; }
  if (!state.encounter) return;
  const usedNames = new Set();
  let changed = false;
  for (const group of state.encounter.groups ?? []) {
    for (const creature of group.creatures ?? []) {
      if (typeof creature.name !== "string" || !creature.name.trim() || usedNames.has(creature.name.toLocaleLowerCase())) {
        creature.name = makeCreatureName(usedNames);
        changed = true;
      }
      usedNames.add(creature.name.toLocaleLowerCase());
    }
  }
  if (changed) persistEncounter();
}
function persistEncounter() { localStorage.setItem(roomKey(state.roomId), JSON.stringify(state.encounter)); }
function errorMessage(error) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try { return JSON.stringify(error); } catch { return String(error); }
}
function normalizedTokenName(value) { return String(value ?? "").trim().toLocaleLowerCase(); }
async function renameTokensForTrackerName(oldName, newName) {
  if (!await OBR.scene.isReady()) return;
  const oldNormalized = normalizedTokenName(oldName);
  const tokens = await OBR.scene.items.getItems((item) => item.layer === "CHARACTER" && isImage(item) && normalizedTokenName(item.name) === oldNormalized);
  if (!tokens.length) return;
  await OBR.scene.items.updateItems(tokens, (items) => {
    for (const token of items) {
      token.name = newName;
      if (token.text && typeof token.text === "object") token.text.plainText = newName;
    }
  });
  setLocalizedStatus("encounter.tokenApplied");
}
function creatureDisplayName(group, creature) { return [group.adversary.name, creature.name].filter(Boolean).join(" "); }
function hpRatio(creature, adversary) {
  const max = Number(adversary.hp);
  return Number.isFinite(max) && max > 0 ? clampTrack(creature.hp, max) / max : 0;
}
function mixColor(from, to, amount) {
  const a = from.match(/[\da-f]{2}/gi).map((part) => parseInt(part, 16));
  const b = to.match(/[\da-f]{2}/gi).map((part) => parseInt(part, 16));
  return `#${a.map((value, index) => Math.round(value + (b[index] - value) * amount).toString(16).padStart(2, "0")).join("")}`;
}
function hpBarColor(ratio) {
  if (ratio <= 0.3) return "#0cc00c";
  if (ratio < 0.6) return mixColor("#0cc00c", "#f3d369", (ratio - 0.3) / 0.3);
  if (ratio < 0.9) return mixColor("#f3d369", "#c00c0c", (ratio - 0.6) / 0.3);
  return "#c00c0c";
}
function hpBarGeometry(token, dpi) {
  const gridScale = dpi / (token.grid?.dpi || dpi);
  const width = token.image.width * gridScale;
  const height = Math.max(2, dpi * 0.055);
  const local = {
    x: (token.image.width / 2 - token.grid.offset.x) * gridScale * token.scale.x,
    y: (token.image.height / 2 - token.grid.offset.y) * gridScale * token.scale.y,
  };
  const angle = token.rotation * Math.PI / 180;
  const center = {
    x: token.position.x + local.x * Math.cos(angle) - local.y * Math.sin(angle),
    y: token.position.y + local.x * Math.sin(angle) + local.y * Math.cos(angle),
  };
  const offset = Math.max(height * 2, dpi * 0.12) + token.image.height * gridScale * token.scale.y / 2;
  return { width, height, tokenCenter: center, position: { x: center.x + offset * Math.sin(angle), y: center.y - offset * Math.cos(angle) } };
}
function makeHpOverlayShape(token, ratio, dpi, role) {
  const geometry = hpBarGeometry(token, dpi);
  const roleStyle = {
    glow: { width: geometry.width + geometry.height * 0.8, height: geometry.height * 2.2, offsetY: 0, opacity: 0.22 },
    base: { width: geometry.width, height: geometry.height, offsetY: 0, opacity: 1 },
    shine: { width: geometry.width * 0.78, height: geometry.height * 0.28, offsetY: -geometry.height * 0.22, opacity: 0.38 },
    deathX: { width: geometry.width * 0.58, height: geometry.width * 0.58, offsetY: 0, opacity: 1 },
  }[role];
  const color = hpBarColor(ratio);
  if (role === "deathX") {
    const center = geometry.tokenCenter, half = roleStyle.width / 2;
    const common = (start, end) => buildLine().startPosition(start).endPosition(end).attachedTo(token.id).scale(token.scale).rotation(token.rotation).strokeColor("#c00c0c").strokeOpacity(0.95).strokeWidth(Math.max(3, dpi * 0.12)).locked(true).disableAutoZIndex(true).visible(token.visible).zIndex(10000000).name("Defeated X").metadata({ [HP_OVERLAY_KEY]: { owner: "dha", role } }).layer("ATTACHMENT").disableHit(true).build();
    return [common({ x: center.x - half, y: center.y - half }, { x: center.x + half, y: center.y + half }), common({ x: center.x - half, y: center.y + half }, { x: center.x + half, y: center.y - half })];
  }
  return buildShape().shapeType("CIRCLE").position({ x: geometry.position.x, y: geometry.position.y + roleStyle.offsetY }).attachedTo(token.id).width(roleStyle.width).height(roleStyle.height).scale(token.scale).rotation(token.rotation).fillColor(role === "shine" ? "#ffffff" : color).fillOpacity(roleStyle.opacity).strokeWidth(0).locked(true).disableAutoZIndex(true).visible(token.visible).zIndex(role === "glow" ? 9999998 : role === "base" ? 9999999 : 10000000).name("HP Bar").metadata({ [HP_OVERLAY_KEY]: { owner: "dha", role } }).layer("ATTACHMENT").disableHit(true).build();
}
async function syncCreatureHpOverlay(group, creature, { reportUnmatched = false } = {}) {
  if (isLocalTest || !state.encounter || !await OBR.scene.isReady()) return;
  const expected = normalizedTokenName(creatureDisplayName(group, creature));
  const items = await OBR.scene.items.getItems((item) => item.layer === "CHARACTER" && isImage(item) && normalizedTokenName(item.name) === expected);
  if (items.length !== 1) {
    if (reportUnmatched) setLocalizedStatus(items.length ? "encounter.hpOverlayAmbiguous" : "encounter.hpOverlayUnmatched", {}, true);
    return;
  }
  const [token] = items;
  let overlays = await OBR.scene.items.getItems((item) => item.attachedTo === token.id && item.metadata?.[HP_OVERLAY_KEY]?.owner === "dha");
  const unsupportedOverlays = overlays.filter((item) => item.type !== "SHAPE");
  if (unsupportedOverlays.length) {
    await OBR.scene.items.deleteItems(unsupportedOverlays.map((item) => item.id));
    overlays = overlays.filter((item) => item.type === "SHAPE");
  }
  const ratio = hpRatio(creature, group.adversary);
  const dpi = await OBR.scene.grid.getDpi();
  const { width, height, position } = hpBarGeometry(token, dpi);
  const roles = ["glow", "base", "shine", ...(ratio >= 1 ? ["deathX"] : [])];
  if (ratio < 1) {
    const oldX = overlays.filter((item) => item.metadata?.[HP_OVERLAY_KEY]?.role === "deathX");
    if (oldX.length) await OBR.scene.items.deleteItems(oldX.map((item) => item.id));
  }
  for (const role of roles) {
    const existing = overlays.find((item) => item.metadata?.[HP_OVERLAY_KEY]?.role === role);
    const duplicates = overlays.filter((item) => item !== existing && item.metadata?.[HP_OVERLAY_KEY]?.role === role);
    if (duplicates.length) await OBR.scene.items.deleteItems(duplicates.map((item) => item.id));
    if (role === "deathX") {
      const lines = overlays.filter((item) => item.metadata?.[HP_OVERLAY_KEY]?.role === "deathX");
      if (!lines.length) await OBR.scene.items.addItems(makeHpOverlayShape(token, ratio, dpi, role));
      continue;
    }
    if (existing) {
      await OBR.scene.items.updateItems([existing], (drafts) => {
        const style = { glow: { width: width + height * 0.8, height: height * 2.2, offsetY: 0, opacity: 0.22 }, base: { width, height, offsetY: 0, opacity: 1 }, shine: { width: width * 0.78, height: height * 0.28, offsetY: -height * 0.22, opacity: 0.38 } }[role];
        drafts[0].position = { x: position.x, y: position.y + style.offsetY };
        drafts[0].rotation = token.rotation;
        drafts[0].scale = token.scale;
        drafts[0].width = style.width;
        drafts[0].height = style.height;
        drafts[0].style.fillColor = role === "shine" ? "#ffffff" : hpBarColor(ratio);
        drafts[0].style.fillOpacity = role === "glow" ? style.opacity : style.opacity;
        drafts[0].visible = token.visible;
      });
    } else await OBR.scene.items.addItems([makeHpOverlayShape(token, ratio, dpi, role)]);
  }
}
async function syncEncounterHpOverlays(options) {
  if (!state.encounter) return;
  for (const group of state.encounter.groups) for (const creature of group.creatures) await syncCreatureHpOverlay(group, creature, options);
}
function checkDicePlus(timeoutMs = 1500) {
  const requestId = crypto.randomUUID();
  return new Promise((resolve) => {
    let done = false;
    let unsubscribe = () => {};
    const finish = (ready) => { if (done) return; done = true; clearTimeout(timer); unsubscribe(); dicePlusReady = ready; resolve(ready); };
    const timer = setTimeout(() => finish(false), timeoutMs);
    unsubscribe = OBR.broadcast.onMessage(DICE_PLUS_READY, (event) => {
      if (event.data?.requestId === requestId && event.data.ready === true) finish(true);
    });
    OBR.broadcast.sendMessage(DICE_PLUS_READY, { requestId, timestamp: Date.now() }, { destination: "ALL" }).catch(() => finish(false));
  });
}
async function sendDicePlusRoll(notation, label) {
  if (!dicePlusReady || !dicePlusPlayer) { setLocalizedStatus("roll.unavailable", {}, true); return; }
  const rollId = `dha-${crypto.randomUUID()}`;
  pendingDicePlusRolls.set(rollId, label);
  try {
    await OBR.broadcast.sendMessage(DICE_PLUS_ROLL, {
      rollId, playerId: dicePlusPlayer.id, playerName: dicePlusPlayer.name,
      rollTarget: "everyone", diceNotation: notation, showResults: true,
      timestamp: Date.now(), source: DICE_PLUS_SOURCE,
    }, { destination: "ALL" });
    setLocalizedStatus("roll.sent", { label });
  } catch (error) {
    pendingDicePlusRolls.delete(rollId);
    setLocalizedStatus("roll.failed", { error: error.message }, true);
  }
}
function listenForDicePlusResults() {
  OBR.broadcast.onMessage(`${DICE_PLUS_SOURCE}/roll-result`, (event) => {
    const roll = event.data;
    const label = pendingDicePlusRolls.get(roll?.rollId);
    if (!label) return;
    pendingDicePlusRolls.delete(roll.rollId);
    if (roll.result?.totalValue == null) setLocalizedStatus("roll.completed", { label });
    else setLocalizedStatus("roll.result", { label, value: roll.result.totalValue });
  });
  OBR.broadcast.onMessage(`${DICE_PLUS_SOURCE}/roll-error`, (event) => {
    const roll = event.data;
    const label = pendingDicePlusRolls.get(roll?.rollId);
    if (!label || roll.warning) return;
    pendingDicePlusRolls.delete(roll.rollId);
    setLocalizedStatus("roll.failed", { error: label }, true);
  });
}
function sortButtons(kind, index) { return `<div class="order-tools"><button data-action="move-${kind}" data-index="${index}" data-delta="-1" aria-label="${localized("button.moveUp")}" ${index === 0 ? "disabled" : ""}>${localized("button.up")}</button><button data-action="move-${kind}" data-index="${index}" data-delta="1" aria-label="${localized("button.moveDown")}">${localized("button.down")}</button></div>`; }
function renderLibrary() {
  const adversaryCount = $("#adversary-count");
  if (adversaryCount) adversaryCount.textContent = state.library.length;
  const typeFilter = $("#adversary-type-filter");
  const tierFilter = $("#adversary-tier-filter");
  if (typeFilter && tierFilter) {
    const currentType = typeFilter.value;
    const currentTier = tierFilter.value;
    typeFilter.innerHTML = `<option value="">${localized("template.allTypes")}</option>${[...new Set([...adversaryRoles, ...uniqueValues("type")])].map((role) => `<option value="${escapeHtml(role)}">${display(roleLabel(role))}</option>`).join("")}`;
    tierFilter.innerHTML = `<option value="">${localized("template.allTiers")}</option>${uniqueValues("tier").map((tier) => `<option value="${escapeHtml(tier)}">${localized("generic.tier", { tier: display(tier) })}</option>`).join("")}`;
    typeFilter.value = currentType;
    tierFilter.value = currentTier;
  }
  const term = $("#adversary-search").value.trim().toLocaleLowerCase();
  const sortMode = ADVERSARY_SORTS.has($("#adversary-sort").value) ? $("#adversary-sort").value : DEFAULT_ADVERSARY_SORT;
  const entries = state.library.map((a, index) => ({ ...a, index })).filter(({ name, type, tier }) => `${name} ${type} ${tier}`.toLocaleLowerCase().includes(term) && (!typeFilter?.value || type === typeFilter.value) && (!tierFilter?.value || String(tier ?? "") === tierFilter.value));
  const nameCompare = (a, b) => String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, { numeric: true, sensitivity: "base" });
  entries.sort((a, b) => {
    if (sortMode === "newest-first") return a.index - b.index;
    if (sortMode === "newest-last") return b.index - a.index;
    if (sortMode === "name-asc") return nameCompare(a, b) || a.index - b.index;
    if (sortMode === "name-desc") return nameCompare(b, a) || a.index - b.index;
    const difficultyValue = (value) => typeof value === "number" || (typeof value === "string" && value.trim() !== "") ? Number(value) : NaN;
    const left = difficultyValue(a.difficulty), right = difficultyValue(b.difficulty);
    const leftValid = a.difficulty !== "" && a.difficulty != null && Number.isFinite(left);
    const rightValid = b.difficulty !== "" && b.difficulty != null && Number.isFinite(right);
    if (leftValid !== rightValid) return leftValid ? -1 : 1;
    if (!leftValid) return a.index - b.index;
    return (sortMode === "difficulty-asc" ? left - right : right - left) || a.index - b.index;
  });
  $("#adversary-list").innerHTML = entries.length ? entries.map((a) => {
    const expanded = state.expandedAdversaries.has(a.id);
    const features = parseFeatureText(a.features);
    return `<article class="entity-card adversary-card${expanded ? " expanded" : ""}" data-adversary-card="${escapeHtml(a.id)}"><div class="entity-main"><button type="button" class="adversary-toggle" data-action="toggle-adversary" data-id="${escapeHtml(a.id)}" aria-expanded="${expanded}" aria-controls="adversary-details-${escapeHtml(a.id)}"><span class="entity-title"><strong class="adversary-name">${display(a.name)}</strong><span class="eyebrow">${display(roleLabel(a.type))}${a.tier ? ` · ${localized("adversary.tier", { tier: display(a.tier) })}` : ""}</span></span><span class="entity-sub">${localized("adversary.difficulty")} ${display(a.difficulty)} · ${localized("adversary.attack")} ${display(a.attack)} · HP ${display(a.hp)} · Stress ${display(a.stress)}</span>${a.motives || a.experience ? `<span class="adversary-context">${a.motives || a.experience ? `<span class="adversary-context"><span class="entity-sub adversary-motives">${a.motives ? display(a.motives).replace(/,\s*/g, " · ") : ""}</span>${a.motives && a.experience ? `<span class="adversary-context-separator" aria-hidden="true">|</span>` : ""}<span class="entity-sub adversary-experiences">${a.experience ? display(a.experience).replace(/,\s*/g, " · ") : ""}</span></span>` : ""}</span>` : ""}</button></div><div class="entity-tools"><button class="mini pencil-icon" data-action="edit-adversary" data-id="${escapeHtml(a.id)}" aria-label="${localized("button.edit")}" title="${localized("button.edit")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 4 4 4M4 20l4.2-.8L19 8.4 15.6 5 4.8 15.8 4 20Z"/></svg></button><button class="mini danger trash-icon" data-action="delete-adversary" data-id="${escapeHtml(a.id)}" aria-label="${localized("button.delete")}" title="${localized("button.delete")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg></button></div><div id="adversary-details-${escapeHtml(a.id)}" class="adversary-details" ${expanded ? "" : "hidden"}>${features ? `<div class="feature-heading"><span></span><strong>${localized("adversary.featuresHeading")}</strong><span></span></div><div class="feature-list">${renderFeatureDetails(a.features)}</div>` : `<p class="dialog-note">${localized("adversary.noFeatures")}</p>`}</div></article>`;
  }).join("") : `<div class="empty-list">${localized(term ? "adversary.noResults" : "adversary.empty")}</div>`;
}
function renderTemplates() {
  const templateCount = $("#template-count");
  if (templateCount) templateCount.textContent = state.templates.length;
  const search = $("#template-search");
  if (!search) return;
  const term = search.value.trim().toLocaleLowerCase();
  const entries = state.templates.map((item, index) => ({ ...item, index })).filter((item) => item.name.toLocaleLowerCase().includes(term));
  $("#template-list").innerHTML = entries.length ? entries.map((item) => `<article class="entity-card template-card"><div class="entity-main"><div class="entity-title"><h3>${display(item.name)}</h3></div><div class="entity-sub">${localized("count", { count: item.members.reduce((sum, member) => sum + Number(member.count || 0), 0), types: item.members.length })}</div></div><div class="entity-tools">${sortButtons("template", item.index)}<button class="mini pencil-icon" data-action="edit-template" data-id="${escapeHtml(item.id)}" aria-label="${localized("button.edit")}" title="${localized("button.edit")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 4 4 4M4 20l4.2-.8L19 8.4 15.6 5 4.8 15.8 4 20Z"/></svg></button><button class="mini play-icon" data-action="start-template" data-id="${escapeHtml(item.id)}" aria-label="${localized("button.start")}" title="${localized("button.start")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></button><button class="mini danger trash-icon" data-action="delete-template" data-id="${escapeHtml(item.id)}" aria-label="${localized("button.delete")}" title="${localized("button.delete")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg></button></div></article>`).join("") : `<div class="empty-list">${localized(term ? "template.noResults" : "template.empty")}</div>`;
}
function renderEncounter() {
  const active = Boolean(state.encounter);
  $("#encounter-empty").hidden = active;
  $("#encounter-active").hidden = !active;
  if (!active) return;
  $("#active-title").textContent = state.encounter.name;
  $("#encounter-blocks").innerHTML = state.encounter.groups.map((group, index) => {
    const a = group.adversary;
    const hasFeatures = parseFeatureEntries(a.features).length > 0;
    const featureKey = group.adversaryId;
    const featuresExpanded = state.expandedTrackerFeatures.has(featureKey);
    const creatures = group.creatures.map((creature, creatureIndex) => {
      const label = `${a.name} ${creature.name}`;
      return `<div class="creature${Number(creature.hp) >= Number(a.hp) ? " defeated" : ""}"><div class="creature-head"><span class="creature-adversary-name">${display(a.name)}</span><input class="creature-name" data-action="rename-creature" data-group="${index}" data-creature="${creatureIndex}" aria-label="${escapeHtml(localized("encounter.creatureName", { name: label }))}" value="${escapeHtml(creature.name || makeCreatureName())}"><button type="button" class="apply-creature-name" data-action="apply-creature-name" data-group="${index}" data-creature="${creatureIndex}" aria-label="${escapeHtml(localized("encounter.applyCreatureName", { name: label }))}" title="${escapeHtml(localized("encounter.applyName"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h13m-5-5 5 5-5 5M18 4h3v16h-3"/></svg></button></div><div class="tracks">${trackInput("HP", creature.hp, a.hp, index, creatureIndex, "hp")}${trackInput("Stress", creature.stress, a.stress, index, creatureIndex, "stress")}</div></div>`;
    }).join("");
    const weaponDamage = String(a.weaponDamage || "").match(/[0-9]*d[0-9]+(?:kh[0-9]+|kl[0-9]+)?(?:\s*[+-]\s*[0-9]+)?/i)?.[0] || "";
    const damageRoll = rollControls("dice-roll", weaponDamage, `${localized("roll.damage")}${a.weaponName ? ` · ${a.weaponName}` : ""}`, null, weaponDamage).replace('data-action="dice-roll"', 'data-action="dice-roll" data-no-mode="true"');
    const experienceEntries = String(a.experience || "").split(/,\s*/).filter(Boolean);
    const experienceControls = experienceEntries.map((entry) => {
      const parsed = entry.match(/^(.*?)\s*([+-]?\d+)$/);
      const name = (parsed?.[1] || entry).trim();
      const modifier = parsed?.[2];
      if (modifier === undefined) return display(entry);
      const label = `${localized("roll.experience")}: ${name}`;
      const key = `${group.adversaryId}:${name}`;
      const selected = experienceRollModes.get(key) || "normal";
      const notation = selected === "advantage" ? "2d20kh1" : selected === "disadvantage" ? "2d20kl1" : "1d20";
      const signedModifier = `${Number(modifier) >= 0 ? "+" : ""}${Math.abs(Number(modifier))}`;
      return `<button type="button" class="inline-roll experience-roll-value${selected === "advantage" ? " roll-advantage" : selected === "disadvantage" ? " roll-disadvantage" : ""}" data-action="experience-roll" data-notation="${notation}" data-label="${escapeHtml(label)}" data-modifier="${escapeHtml(modifier)}" data-experience-key="${escapeHtml(key)}" title="${localized("roll.rightClickMode")}">${display(name)} ${signedModifier}</button>`;
    }).join(" · ");
    const attackValue = Number(a.attack);
    const attackInline = rollControls("attack-roll", "1d20", localized("roll.attack"), a.attack, `${attackValue >= 0 ? "+" : ""}${a.attack}`).replace('data-action="attack-roll"', `data-action="attack-roll" data-roll-key="${escapeHtml(group.adversaryId)}"`);
    const attackLine = `<span>${localized("encounter.attack")}:</span> ${attackInline}`;
    const weaponLine = a.weapon ? `<span>${localized("encounter.weapon")}:</span> ${display([a.weaponName, a.weaponRange].filter(Boolean).join(" · "))}${damageRoll ? ` · ${damageRoll}` : ""}` : "";
    return `<article class="encounter-block"><div class="block-title"><div><span class="block-tag">${display(roleLabel(a.type))}${a.tier ? ` · ${localized("adversary.tier", { tier: display(a.tier) })}` : ""}</span><h2>${display(a.name)}</h2>${a.motives ? `<div class="block-motives">${localized("encounter.motives")}: ${display(a.motives)}</div>` : ""}</div><div class="active-title-actions"><button class="mini" data-action="group-up" data-index="${index}" aria-label="${localized("button.increaseCount")}" title="${localized("button.increaseCount")}">${localized("button.plus")}</button><button class="mini" data-action="group-down" data-index="${index}" aria-label="${localized("button.decreaseCount")}" title="${localized("button.decreaseCount")}">${localized("button.minus")}</button><button class="mini quiet danger trash-icon" data-action="remove-group" data-index="${index}" aria-label="${localized("button.removeType")}" title="${localized("button.removeType")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg></button></div></div><div class="block-data"><div class="block-data-line combat-line">${attackLine}</div>${weaponLine ? `<div class="block-data-line weapon-line">${weaponLine}</div>` : ""}${a.experience ? `<div class="block-data-line">${localized("encounter.experience")}: ${experienceControls}</div>` : ""}</div>${hasFeatures ? `<button type="button" class="feature-toggle" data-action="toggle-tracker-features" data-id="${escapeHtml(featureKey)}" aria-expanded="${featuresExpanded}"><span class="feature-heading"><span></span><strong>${localized("adversary.featuresHeading")}</strong><span></span></span><span class="feature-toggle-icon" aria-hidden="true">${featuresExpanded ? "−" : "+"}</span></button><div class="feature-list tracker-feature-list" ${featuresExpanded ? "" : "hidden"}>${renderFeatureDetails(a.features)}</div>` : ""}<div class="thresholds"><span>${localized("encounter.major")} ${display(a.major)}</span><span>${localized("encounter.severe")} ${display(a.severe)}</span><span class="difficulty-inline">${localized("encounter.difficulty")} ${display(a.difficulty)}</span></div>${creatures}</article>`;
  }).join("") || `<div class="empty-list">${localized("encounter.noAdversaries")}</div>`;
}
function parseFeatureText(text) {
  if (!text) return "";
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) ? value.map((feature) => `${feature.name || localized("encounter.feature")}${feature.type ? ` · ${feature.type}` : ""}: ${feature.description || ""}`).join("\n") : text;
  } catch { return text; }
}
function parseFeatureEntries(value) {
  if (!value || !String(value).trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter((item) => item && typeof item === "object");
  } catch { /* Legacy plain text is kept as one editable feature description. */ }
  return [{ name: "", type: "Action", description: String(value), cost: {} }];
}
function renderFeatureDetails(text) {
  return parseFeatureEntries(text).map((feature) => `<section class="feature-item"><h4><strong>${display(feature.name || localized("encounter.feature"))}</strong>${feature.type ? ` <span>– ${display(feature.type)}</span>` : ""}</h4><p>${renderInlineRolls(feature.description)}</p></section>`).join("");
}
function renderInlineRolls(value) {
  const source = String(value ?? "");
  const pattern = /\*\*([^*]+)\*\*|\[(damage|roll):([^|\]]+)(?:\|([^\]]+))?\]/gi;
  let html = "";
  let offset = 0;
  for (const match of source.matchAll(pattern)) {
    const before = source.slice(offset, match.index);
    if (before) html += display(before);
    if (match[1] !== undefined) html += `<strong class="feature-highlight">${display(match[1])}</strong>`;
    else {
      const notation = match[3].trim();
      const label = (match[4] || notation).trim();
      if (isSafeDiceNotation(notation)) html += `<button type="button" class="inline-roll" data-action="dice-roll" data-notation="${escapeHtml(notation)}" data-label="${escapeHtml(label)}">${display(label)}</button>`;
      else html += display(match[0]);
    }
    offset = match.index + match[0].length;
  }
  const remainder = source.slice(offset);
  return html + (remainder ? display(remainder) : "");
}
function isSafeDiceNotation(notation) {
  return /^[0-9dDkKhHlL+*() .-]+$/.test(notation) && /\d/.test(notation);
}
function rollControls(action, notation, label, modifier = null, valueLabel = null) {
  if (!isSafeDiceNotation(notation)) return "";
  const shown = valueLabel ?? (modifier === null ? label : `${Number(modifier) >= 0 ? "+" : ""}${modifier}`);
  return `<button type="button" class="inline-roll" data-action="${action}" data-notation="${escapeHtml(notation)}" data-label="${escapeHtml(label)}" ${modifier === null ? "" : `data-modifier="${escapeHtml(modifier)}"`}>${display(shown)}</button>`;
}
function renderFeatureEditorRow(feature = {}, sourceIndex = -1, index = 0, count = 1, key = makeId()) {
  const cost = feature.cost && typeof feature.cost === "object" ? feature.cost : {};
  const typeOptions = ["Action", "Reaction", "Passive", "Evolution"];
  const normalizedType = ({ Aktion: "Action", Reaktion: "Reaction", Passiv: "Passive" })[feature.type] ?? feature.type;
  if (normalizedType && !typeOptions.includes(normalizedType)) typeOptions.push(normalizedType);
  const typeId = `feature-type-${key}`;
  const select = `<div class="field"><label for="${typeId}" data-i18n="feature.type">${localized("feature.type")}</label><select id="${typeId}" name="feature-type">${typeOptions.map((type) => { const typeKey = `feature.types.${type.toLowerCase()}`; const label = localized(typeKey); return `<option value="${escapeHtml(type)}" data-i18n="${typeKey}" ${type === (normalizedType || "Action") ? "selected" : ""}>${escapeHtml(label === typeKey ? type : label)}</option>`; }).join("")}</select></div>`;
  return `<section class="feature-edit-card" data-source-index="${sourceIndex}"><div class="feature-edit-heading">${field("feature.name", `feature-name-${key}`, feature.name || "", { name: "feature-name", id: `feature-name-${key}`, placeholder: localized("featurePlaceholder.name"), placeholderKey: "featurePlaceholder.name" })}${select}<div class="feature-order"><button type="button" data-feature-move="-1" aria-label="${localized("button.moveUp")}" title="${localized("button.moveUp")}" ${index === 0 ? "disabled" : ""}>↑</button><button type="button" data-feature-move="1" aria-label="${localized("button.moveDown")}" title="${localized("button.moveDown")}" ${index === count - 1 ? "disabled" : ""}>↓</button><button type="button" class="danger trash-icon" data-feature-remove aria-label="${localized("button.deleteFeature")}" title="${localized("button.deleteFeature")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg></button></div></div>${field("feature.description", `feature-description-${key}`, feature.description || "", { name: "feature-description", id: `feature-description-${key}`, area: true, placeholder: localized("featurePlaceholder.description"), placeholderKey: "featurePlaceholder.description" })}${field("feature.flavor", `feature-flavor-${key}`, feature.flavorText ?? feature.flavor ?? "", { name: "feature-flavor", id: `feature-flavor-${key}`, placeholder: localized("featurePlaceholder.flavor"), placeholderKey: "featurePlaceholder.flavor" })}${field("feature.maxUses", `feature-max-uses-${key}`, feature.maxUsesPerScene ?? feature.maxUses ?? feature.usesPerScene ?? "", { name: "feature-max-uses", id: `feature-max-uses-${key}`, type: "number", min: "0", placeholder: localized("featurePlaceholder.maxUses"), placeholderKey: "featurePlaceholder.maxUses" })}<div class="feature-costs">${field("feature.fearCost", `feature-cost-fear-${key}`, cost.fear ?? "", { name: "feature-cost-fear", id: `feature-cost-fear-${key}`, type: "number", min: "0", placeholder: localized("featurePlaceholder.fearCost"), placeholderKey: "featurePlaceholder.fearCost" })}${field("feature.stressCost", `feature-cost-stress-${key}`, cost.stress ?? "", { name: "feature-cost-stress", id: `feature-cost-stress-${key}`, type: "number", min: "0", placeholder: localized("featurePlaceholder.stressCost"), placeholderKey: "featurePlaceholder.stressCost" })}${field("feature.hpCost", `feature-cost-hp-${key}`, cost.hp ?? "", { name: "feature-cost-hp", id: `feature-cost-hp-${key}`, type: "number", min: "0", placeholder: localized("featurePlaceholder.hpCost"), placeholderKey: "featurePlaceholder.hpCost" })}</div></section>`;
}
function refreshFeatureOrder(container) {
  const rows = [...container.querySelectorAll(".feature-edit-card")];
  rows.forEach((row, index) => {
    row.querySelector('[data-feature-move="-1"]').disabled = index === 0;
    row.querySelector('[data-feature-move="1"]').disabled = index === rows.length - 1;
  });
}
function addFeatureEditorRow(container, feature = {}, sourceIndex = -1) {
  const markup = document.createElement("template");
  markup.innerHTML = renderFeatureEditorRow(feature, sourceIndex, container.children.length, container.children.length + 1);
  const featureRow = markup.content.firstElementChild;
  container.append(featureRow);
  fitTextareas(featureRow);
  refreshFeatureOrder(container);
  return featureRow;
}
function collectFeatureEditor(container, originalFeatures) {
  return [...container.querySelectorAll(".feature-edit-card")].map((row) => {
    const sourceIndex = Number(row.dataset.sourceIndex);
    const original = sourceIndex >= 0 ? originalFeatures[sourceIndex] ?? {} : {};
    const cost = { ...(original.cost ?? {}) };
    for (const resource of ["fear", "stress", "hp"]) {
      const raw = row.querySelector(`[name="feature-cost-${resource}"]`).value.trim();
      if (raw === "") delete cost[resource];
      else cost[resource] = Number.isFinite(Number(raw)) ? Number(raw) : raw;
    }
    const result = {
      ...original,
      name: row.querySelector('[name="feature-name"]').value.trim(),
      type: row.querySelector('[name="feature-type"]').value,
      description: row.querySelector('[name="feature-description"]').value,
      cost,
    };
    const flavor = row.querySelector('[name="feature-flavor"]').value;
    if (Object.hasOwn(original, "flavor")) result.flavor = flavor;
    else result.flavorText = flavor;
    const uses = row.querySelector('[name="feature-max-uses"]').value.trim();
    for (const key of ["maxUsesPerScene", "maxUses", "usesPerScene"]) delete result[key];
    if (uses !== "") result.maxUsesPerScene = Number.isFinite(Number(uses)) ? Number(uses) : uses;
    return result;
  });
}
function trackInput(label, value, maximum, group, creature, track) {
  const max = Math.max(0, Number(maximum) || 0);
  const localizedLabel = localized(`field.${track}`);
  const current = clampTrack(value, max);
  const pips = Array.from({ length: max }, (_, index) => `<button type="button" class="track-pip${index < current ? " marked" : ""}" data-action="track-pip" data-group="${group}" data-creature="${creature}" data-track="${track}" data-value="${index + 1}" aria-label="${localizedLabel} ${index + 1} / ${max}" aria-pressed="${index < current}"></button>`).join("");
  return `<div class="track-control"><label>${localizedLabel}</label><div class="track-pips" role="group" aria-label="${localizedLabel}">${pips}</div></div>`;
}
function normalizeFear(value) { return Math.max(0, Math.min(12, Math.floor(Number(value) || 0))); }
async function setFear(value) {
  state.fear = normalizeFear(value);
  try { localStorage.setItem(fearKey(state.roomId), String(state.fear)); } catch {}
  renderFearTracker();
  if (!isLocalTest && state.gm) {
    try { await OBR.room.setMetadata({ [FEAR_ROOM_METADATA_KEY]: state.fear }); }
    catch (error) { console.warn("Could not sync Fear to room metadata.", error); }
  }
}
async function loadFear() {
  let localFear = 0;
  try { localFear = normalizeFear(localStorage.getItem(fearKey(state.roomId))); } catch {}
  state.fear = localFear;
  if (!isLocalTest) {
    try {
      const roomMetadata = await OBR.room.getMetadata();
      if (state.gm) {
        const sharedFear = roomMetadata[FEAR_ROOM_METADATA_KEY];
        if (Number.isFinite(Number(sharedFear))) state.fear = normalizeFear(sharedFear);
        try { await OBR.room.setMetadata({ [FEAR_ROOM_METADATA_KEY]: state.fear }); }
        catch (error) { console.warn("Could not publish Fear to room metadata.", error); }
      } else if (Number.isFinite(Number(roomMetadata[FEAR_ROOM_METADATA_KEY]))) {
        state.fear = normalizeFear(roomMetadata[FEAR_ROOM_METADATA_KEY]);
      }
      state.fearUnsubscribe?.();
      state.fearUnsubscribe = OBR.room.onMetadataChange((metadata) => {
        if (Number.isFinite(Number(metadata[FEAR_ROOM_METADATA_KEY]))) {
          const previousFear = state.fear;
          state.fear = normalizeFear(metadata[FEAR_ROOM_METADATA_KEY]);
          try { localStorage.setItem(fearKey(state.roomId), String(state.fear)); } catch {}
          renderFearTracker();
          if (!state.gm && state.fear !== previousFear) {
            const direction = state.fear > previousFear ? "increased" : "decreased";
            getFearNotification(direction, state.fear)
              .then((message) => OBR.notification.show(message, "INFO"))
              .catch((error) => console.warn("Could not show Fear notification.", error));
          }
        }
      });
    } catch (error) { console.warn("Could not read or subscribe to room Fear metadata.", error); }
  }
  try { localStorage.setItem(fearKey(state.roomId), String(state.fear)); } catch {}
}
function renderFearTracker() {
  const fear = state.fear;
  const tracker = $("#fear-tracker");
  tracker.setAttribute("aria-label", localized("a11y.fearValue", { value: fear }));
  tracker.innerHTML = Array.from({ length: 12 }, (_, index) => {
    const active = index < fear;
    return `<button type="button" class="fear-pip${active ? " active" : ""}" data-fear-value="${index + 1}" aria-label="${localized("a11y.fearPip", { value: index + 1 })}" aria-pressed="${active}"${state.gm ? "" : " disabled"}>${fearPipSymbol}</button>`;
  }).join("");
}
function render() { renderLibrary(); renderTemplates(); renderEncounter(); renderFearTracker(); }
function activateMode(mode) {
  const viewId = { adversaries: "adversaries-view", templates: "templates-view", battle: "encounter-view" }[mode];
  if (!viewId) return;
  document.querySelectorAll(".mode").forEach((button) => button.classList.toggle("active", button.dataset.mode === mode));
  document.querySelectorAll(".view").forEach((view) => view.classList.toggle("active", view.id === viewId));
  if (mode === "templates") renderTemplates();
  if (mode === "battle") renderEncounter();
}
function dialogFrame(dialog, title, body, { save = true, titleKey = null, center = "", extraActions = "" } = {}) {
  dialog.innerHTML = `<form class="dialog-form"><header class="dialog-head"><h2${titleKey ? ` data-i18n="${escapeHtml(titleKey)}"` : ""}>${escapeHtml(title)}</h2>${center}<div class="dialog-head-actions">${save ? `<button id="dialog-save" class="dialog-icon-button save-icon" type="button" aria-label="${localized("button.save")}" title="${localized("button.save")}" data-i18n-aria-label="button.save" data-i18n-title="button.save"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h12l4 4v14H3V3h2zm2 0v6h10V3M7 21v-8h10v8"/><path d="m9 17 2 2 4-4"/></svg></button>` : ""}${extraActions}<button id="dialog-close" class="dialog-icon-button" type="button" aria-label="${localized("button.close")}" title="${localized("button.close")}" data-i18n-aria-label="button.close" data-i18n-title="button.close">${localized("button.closeIcon")}</button></div></header><div class="dialog-body">${body}</div></form>`;
  dialog.querySelector(".dialog-form").addEventListener("submit", (event) => event.preventDefault());
  dialog.querySelector("#dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });
  dialog.showModal();
  fitTextareas(dialog);
}
function fitTextareas(root) {
  root.querySelectorAll("textarea").forEach((textarea) => {
    const resize = () => { textarea.style.height = "auto"; textarea.style.height = `${textarea.scrollHeight}px`; };
    resize();
    textarea.addEventListener("input", resize);
  });
  root.querySelectorAll("[data-i18n-placeholder]").forEach((control) => { control.placeholder = localized(control.dataset.i18nPlaceholder); });
  root.querySelectorAll("input, textarea").forEach((control) => {
    control.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || control.tagName === "TEXTAREA") return;
      event.preventDefault();
      root.querySelector("#dialog-save")?.click();
    });
  });
}
function field(key, name, value = "", { full = false, area = false, placeholder = "", placeholderKey = null, type = "text", min = null, label = null, id = name, name: fieldName = name } = {}) {
  const minimum = min == null ? "" : ` min="${escapeHtml(min)}"`;
  const labelKey = key.includes(".") ? key : `field.${key}`;
  const fieldLabel = label ?? localized(labelKey);
  const labelAttribute = !label && key.includes(".") ? ` data-i18n="${escapeHtml(labelKey)}"` : "";
  const placeholderAttribute = placeholderKey ? ` data-i18n-placeholder="${escapeHtml(placeholderKey)}"` : "";
  return `<div class="field${full ? " full" : ""}"><label for="${escapeHtml(id)}"${labelAttribute}>${fieldLabel}</label>${area ? `<textarea id="${escapeHtml(id)}" name="${escapeHtml(fieldName)}"${placeholderAttribute} placeholder="${escapeHtml(placeholder)}">${escapeHtml(value)}</textarea>` : `<input id="${escapeHtml(id)}" name="${escapeHtml(fieldName)}" type="${escapeHtml(type)}"${minimum}${placeholderAttribute} value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}">`}</div>`;
}
function getWeaponFields(adversary) {
  const weapon = adversary.sourceData?.weapon;
  if (weapon && typeof weapon === "object") {
    return {
      weaponName: adversary.weaponName || weapon.name || "",
      weaponRange: adversary.weaponRange || weapon.range || "",
      weaponDamage: adversary.weaponDamage || weapon.damage || "",
    };
  }
  const [weaponName = "", weaponRange = "", weaponDamage = ""] = String(adversary.weapon || "").split(" · ");
  return {
    weaponName: adversary.weaponName || weaponName,
    weaponRange: adversary.weaponRange || weaponRange,
    weaponDamage: adversary.weaponDamage || weaponDamage,
  };
}
function selectField(key, name, value, options) {
  const isRole = key === "role";
  const currentValue = isRole ? value : weaponRangeKey(value);
  const choices = currentValue && !options.includes(currentValue) ? [...options, currentValue] : options;
  return `<div class="field"><label for="field-${name}">${localized(`field.${key}`)}</label><select id="field-${name}" name="${name}">${choices.map((option) => {
    const labelKey = isRole ? `role.${option.toLowerCase()}` : `weaponRange.${option}`;
    const translated = localized(labelKey);
    const label = translated === labelKey ? option : translated;
    return `<option value="${escapeHtml(option)}" ${currentValue === option ? "selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("")}</select></div>`;
}
function openAdversaryEditor(existing = null) {
  const dialog = $("#editor-dialog");
  const a = existing ? { ...existing, ...getWeaponFields(existing) } : normalizeAdversary({}, undefined, localized("app.unnamedAdversary"));
  const originalFeatures = parseFeatureEntries(a.features);
  const featureMarkup = originalFeatures.map((feature, index) => renderFeatureEditorRow(feature, index, index, originalFeatures.length, `${a.id}-feature-${index}`)).join("");
  const body = `<div class="form-grid">${field("name", "name", a.name)}${field("tier", "tier", a.tier)}${selectField("role", "type", a.type, adversaryRoles)}${field("difficulty", "difficulty", a.difficulty)}<div class="field full"><div class="weapon-grid">${field("weaponName", "weaponName", a.weaponName)}${selectField("weaponRange", "weaponRange", a.weaponRange, ["melee", "veryClose", "close", "far", "veryFar"])}${field("weaponDamage", "weaponDamage", a.weaponDamage)}${field("attackModifier", "attack", a.attack)}</div></div>${field("major", "major", a.major)}${field("severe", "severe", a.severe)}${field("hp", "hp", a.hp)}${field("stress", "stress", a.stress)}${field("experience", "experience", a.experience, { full: true, area: true })}${field("motives", "motives", a.motives, { full: true, area: true })}<div class="field full"><div class="feature-editor-heading"><span data-i18n="adversary.featureEditorTitle">${localized("adversary.featureEditorTitle")}</span></div><div id="feature-editor-list">${featureMarkup}</div><button type="button" id="add-feature" class="feature-add-button">${localized("button.addFeature")}</button></div></div>`;
  const exportAction = existing ? `<button id="dialog-export-adversary" class="dialog-icon-button export-icon" type="button" aria-label="${localized("button.exportOneAria", { name: display(a.name) })}" title="${localized("button.exportOneTitle")}" data-i18n-aria-label="button.exportOneAria" data-i18n-title="button.exportOneTitle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0 5 5m-5-5-5 5M5 17v4h14v-4"/></svg></button>` : "";
  dialogFrame(dialog, localized(existing ? "adversary.editTitle" : "adversary.createTitle"), body, { titleKey: existing ? "adversary.editTitle" : "adversary.createTitle", extraActions: exportAction });
  dialog.querySelector("#dialog-export-adversary")?.addEventListener("click", () => downloadJson(`${safeFilename(a.name)}.json`, { ...exportAdversaries([a]), adversaries: [toAdversaryExport(a)] }));
  const featureList = dialog.querySelector("#feature-editor-list");
  featureList.dataset.empty = localized("adversary.noFeatures");
  dialog.querySelector("#add-feature").addEventListener("click", () => {
    const originalIndex = originalFeatures.length;
    originalFeatures.push({});
    const row = addFeatureEditorRow(featureList, {}, originalIndex);
    row.querySelector('[name="feature-name"]').focus();
  });
  featureList.addEventListener("click", (event) => {
    const remove = event.target.closest("[data-feature-remove]");
    if (remove) { remove.closest(".feature-edit-card").remove(); refreshFeatureOrder(featureList); return; }
    const move = event.target.closest("[data-feature-move]");
    if (!move) return;
    const row = move.closest(".feature-edit-card");
    const sibling = Number(move.dataset.featureMove) < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (sibling) Number(move.dataset.featureMove) < 0 ? featureList.insertBefore(row, sibling) : featureList.insertBefore(sibling, row);
    refreshFeatureOrder(featureList);
  });
  refreshFeatureOrder(featureList);
  dialog.querySelector("#dialog-save").addEventListener("click", (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(dialog.querySelector("form")).entries());
    const featureEntries = collectFeatureEditor(featureList, originalFeatures);
    if (!values.name.trim()) return setLocalizedStatus("errors.nameRequired", {}, true);
    const weaponRange = weaponRangeValue(values.weaponRange);
    const features = featureEntries;
    const next = { ...a, ...values, features: JSON.stringify(features), weaponRange, weapon: [values.weaponName, weaponRange, values.weaponDamage].filter(Boolean).join(" · "), name: values.name.trim() };
    if (existing) state.library[state.library.findIndex((item) => item.id === existing.id)] = next;
    else state.library.unshift(next);
    persistLibrary(); dialog.close(); render(); setLocalizedStatus("status.saved");
  });
}
function openTemplateEditor(existing = null) {
  if (!state.library.length) return setLocalizedStatus("errors.startImport", {}, true);
  const dialog = $("#editor-dialog");
  const template = existing ?? { id: makeId(), name: "", members: [] };
  const memberMarkup = template.members.map((member) => renderMemberRow(member.adversaryId, member.count)).join("");
  const filters = `<div class="member-filters"><label class="search">⌕ <input id="member-search" type="search" placeholder="${escapeHtml(localized("template.searchAdversaries"))}" aria-label="${escapeHtml(localized("template.searchAdversaries"))}"></label><select id="member-type-filter" aria-label="${escapeHtml(localized("template.filterType"))}"><option value="">${localized("template.allTypes")}</option>${[...new Set([...adversaryRoles, ...uniqueValues("type")])].map((value) => `<option value="${escapeHtml(value)}">${display(roleLabel(value))}</option>`).join("")}</select><select id="member-tier-filter" aria-label="${escapeHtml(localized("template.filterTier"))}"><option value="">${localized("template.allTiers")}</option>${uniqueValues("tier").map((value) => `<option value="${escapeHtml(value)}">${localized("generic.tier", { tier: display(value) })}</option>`).join("")}</select></div><div id="member-picker" class="member-picker" hidden></div>`;
  const body = `<div class="template-editor-layout"><div class="template-name-row">${field("templateName", "name", template.name, { full: true })}<div class="field party-size-field"><label for="party-size">${localized("encounter.partySize")}</label><input id="party-size" type="number" min="1" step="1" value="4" aria-label="${escapeHtml(localized("encounter.partySize"))}"></div></div><div class="composition-title" data-i18n="template.addAdversaryHeading">${localized("template.addAdversaryHeading")}</div>${filters}<div class="composition-title">${localized("template.composition")}</div><div id="member-rows">${memberMarkup}</div><p class="dialog-note">${localized("template.note")}</p></div>`;
  const difficultyMarkup = `<div class="encounter-rating" aria-live="polite"><span>${localized("encounter.difficulty")}</span><strong id="encounter-rating">— / —</strong></div>`;
  const exportAction = existing ? `<button id="dialog-export-template" class="dialog-icon-button export-icon" type="button" aria-label="${escapeHtml(localized("button.exportTemplateAria", { name: template.name }))}" title="${escapeHtml(localized("button.exportTemplateTitle"))}" data-i18n-aria-label="button.exportTemplateAria" data-i18n-title="button.exportTemplateTitle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0 5 5m-5-5-5 5M5 17v4h14v-4"/></svg></button>` : "";
  dialogFrame(dialog, localized(existing ? "template.editTitle" : "template.createTitle"), body, { titleKey: existing ? "template.editTitle" : "template.createTitle", center: difficultyMarkup, extraActions: exportAction });
  dialog.querySelector("#dialog-export-template")?.addEventListener("click", () => {
    const members = [...dialog.querySelectorAll(".template-row")].map((row) => ({ adversaryId: row.dataset.adversaryId, count: Math.max(1, Math.min(99, Number(row.querySelector('[name="count"]').value) || 1)) }));
    downloadJson(`${safeFilename(template.name)}.json`, exportTemplate({ name: dialog.querySelector('[name="name"]').value.trim() || template.name, members }, state.library));
  });
  const memberSearch = dialog.querySelector("#member-search");
  memberSearch.dataset.defaultPlaceholder = localized("template.searchAdversaries");
  memberSearch.addEventListener("input", () => filterMemberOptions(dialog));
  dialog.querySelector("#member-type-filter").addEventListener("change", () => filterMemberOptions(dialog));
  dialog.querySelector("#member-tier-filter").addEventListener("change", () => filterMemberOptions(dialog));
  const refreshRating = () => {
    const partySize = Math.max(0, Math.floor(Number(dialog.querySelector("#party-size").value) || 0));
    const minions = state.library.filter((adversary) => adversary.type.toLowerCase() === "minion");
    let adversaryPoints = 0;
    let minionCount = 0;
    for (const row of dialog.querySelectorAll(".template-row")) {
      const adversary = state.library.find((item) => item.id === row.dataset.adversaryId);
      if (!adversary) continue;
      const count = Math.max(0, Math.floor(Number(row.querySelector('[name="count"]').value) || 0));
      const role = adversary.type.toLowerCase();
      const points = { social: 1, support: 1, horde: 2, ranged: 2, skulk: 2, standard: 2, leader: 3, bruiser: 4, solo: 5 }[role];
      if (role === "minion") minionCount += count;
      else adversaryPoints += (points ?? 0) * count;
    }
    adversaryPoints += partySize ? Math.floor(minionCount / partySize) : 0;
    dialog.querySelector("#encounter-rating").textContent = `${3 * partySize + 2} / ${adversaryPoints}`;
  };
  dialog.querySelectorAll("[data-remove-member]").forEach((button) => button.addEventListener("click", () => { button.closest(".template-row").remove(); refreshRating(); }));
  dialog.querySelector("#party-size").addEventListener("input", refreshRating);
  dialog.querySelector("#member-rows").addEventListener("input", refreshRating);
  dialog.querySelector("#member-rows").addEventListener("change", refreshRating);
  refreshRating();
  dialog.querySelector("#dialog-save").addEventListener("click", (event) => {
    event.preventDefault();
    const form = dialog.querySelector("form");
    const name = new FormData(form).get("name").trim();
    if (!name) return setLocalizedStatus("errors.templateNameRequired", {}, true);
    const rows = [...dialog.querySelectorAll(".template-row")];
    const members = rows.map((row) => ({ adversaryId: row.dataset.adversaryId, count: Math.max(1, Math.min(99, Number(row.querySelector('[name="count"]').value) || 1)) })).filter((member) => state.library.some((item) => item.id === member.adversaryId));
    if (rows.length !== members.length) return setLocalizedStatus("template.invalidMember", {}, true);
    const next = { ...template, name, members };
    if (existing) state.templates[state.templates.findIndex((item) => item.id === existing.id)] = next;
    else state.templates.unshift(next);
    persistTemplates(); dialog.close(); render(); setLocalizedStatus("status.templateSaved");
  });
}
function renderMemberRow(selected = "", count = 1) {
  const adversary = state.library.find((item) => item.id === selected);
  return `<div class="template-row" data-adversary-id="${escapeHtml(selected)}"><span class="template-member-name">${adversary ? display(adversary.name) : localized("template.emptyLibraryShort")}</span><span class="template-member-meta">${adversary ? `${display(roleLabel(adversary.type))}${adversary.tier ? ` · ${localized("generic.tier", { tier: display(adversary.tier) })}` : ""}` : ""}</span><input name="count" type="number" min="1" max="99" value="${Math.max(1, Number(count) || 1)}" aria-label="${localized("field.count")}"><button type="button" class="trash-icon" data-remove-member aria-label="${localized("button.removeRow")}" title="${localized("button.removeRow")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg></button></div>`;
}
function uniqueValues(key) {
  return [...new Set(state.library.map((adversary) => String(adversary[key] ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
}
function filterMemberOptions(dialog) {
  const search = dialog.querySelector("#member-search");
  const query = search.value.trim().toLocaleLowerCase();
  const type = dialog.querySelector("#member-type-filter").value;
  const tier = dialog.querySelector("#member-tier-filter").value;
  const picker = dialog.querySelector("#member-picker");
  search.placeholder = query || type || tier ? search.dataset.defaultPlaceholder : localized("template.searchToChoose");
  picker.replaceChildren();
  const matches = state.library.filter((adversary) => (!query || adversary.name.toLocaleLowerCase().includes(query)) && (!type || adversary.type === type) && (!tier || String(adversary.tier ?? "") === tier));
  if (!query && !type && !tier) { picker.hidden = true; return; }
  if (!matches.length) { picker.hidden = true; return; }
  picker.hidden = false;
  for (const adversary of matches) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "member-result";
    option.dataset.id = adversary.id;
    option.innerHTML = `<span>${display(adversary.name)}</span><span class="member-result-meta">${display(roleLabel(adversary.type))}${adversary.tier ? ` · ${localized("generic.tier", { tier: display(adversary.tier) })}` : ""}</span>`;
    option.addEventListener("click", () => {
      const row = document.createElement("div");
      row.innerHTML = renderMemberRow(adversary.id, 1);
      const member = row.firstElementChild;
      member.querySelector("[data-remove-member]").addEventListener("click", () => member.remove());
      dialog.querySelector("#member-rows").append(member);
      refreshRating();
      const searchInput = dialog.querySelector("#member-search");
      searchInput.value = "";
      filterMemberOptions(dialog);
      searchInput.focus();
    });
    picker.append(option);
  }
}
function addMemberRow(dialog) {
  if (!state.library.length) return setLocalizedStatus("errors.addImport", {}, true);
  dialog.querySelector("#member-search").focus();
}
function startEncounter(template) {
  if (!template) return;
  if (state.encounter && !confirm(localized("encounter.replaceConfirm"))) return;
  const groupedMembers = new Map();
  for (const member of template.members) groupedMembers.set(member.adversaryId, (groupedMembers.get(member.adversaryId) ?? 0) + Math.max(1, Number(member.count) || 1));
  const usedCreatureNames = new Set();
  state.encounter = { templateId: template.id, name: template.name, groups: [...groupedMembers].map(([adversaryId, total]) => {
    const adversary = state.library.find((item) => item.id === adversaryId);
    if (!adversary) return null;
    const count = Math.min(99, total);
    return { adversaryId: adversary.id, adversary: structuredClone(adversary), creatures: resizeCreatures([], count, adversary.hp, adversary.stress, usedCreatureNames) };
  }).filter(Boolean) };
  persistEncounter(); render(); setLocalizedStatus("status.started");
}
function safeFilename(value) {
  return String(value || "adversary").normalize("NFKD").replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "") || "adversary";
}
function downloadJson(filename, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a"); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {}
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) throw new Error("Clipboard unavailable");
}
async function readJson(file) { return JSON.parse(await file.text()); }

$("#app").addEventListener("click", (event) => {
  const mode = event.target.closest("[data-mode]"); if (mode) return activateMode(mode.dataset.mode);
  const button = event.target.closest("[data-action]"); if (!button || button.disabled) return;
  const { action, id, index } = button.dataset;
  if (["attack-roll", "experience-roll", "dice-roll"].includes(action)) {
    const modifier = Number(button.dataset.modifier || 0);
    if (!Number.isFinite(modifier)) return setLocalizedStatus("roll.invalid", {}, true);
    const mode = action === "experience-roll" ? experienceRollModes.get(button.dataset.experienceKey) : button.dataset.advantage;
    const baseNotation = action !== "dice-roll" && mode === "advantage" ? "2d20kh1" : action !== "dice-roll" && mode === "disadvantage" ? "2d20kl1" : button.dataset.notation;
    const notation = `${baseNotation}${action === "dice-roll" ? "" : `${modifier >= 0 ? "+" : ""}${modifier}`}`;
    return sendDicePlusRoll(notation, button.dataset.label);
  }
  if (action === "toggle-adversary") {
    state.expandedAdversaries.has(id) ? state.expandedAdversaries.delete(id) : state.expandedAdversaries.add(id);
    renderLibrary();
    return;
  }
  if (action === "toggle-tracker-features") {
    state.expandedTrackerFeatures.has(id) ? state.expandedTrackerFeatures.delete(id) : state.expandedTrackerFeatures.add(id);
    renderEncounter();
    return;
  }
  if (action === "edit-adversary") return openAdversaryEditor(state.library.find((a) => a.id === id));
  if (action === "export-adversary") {
    const adversary = state.library.find((item) => item.id === id);
    if (adversary) downloadJson(`${safeFilename(adversary.name)}.json`, { ...exportAdversaries([adversary]), adversaries: [toAdversaryExport(adversary)] });
    return;
  }
  if (action === "delete-adversary") {
    const a = state.library.find((item) => item.id === id);
  if (confirm(localized("adversary.deleteConfirm", { name: a?.name }))) { state.library = state.library.filter((item) => item.id !== id); state.expandedAdversaries.delete(id); persistLibrary(); render(); }
  }
  if (action === "edit-template") return openTemplateEditor(state.templates.find((item) => item.id === id));
  if (action === "export-template") {
    const template = state.templates.find((item) => item.id === id);
    if (template) downloadJson(`${safeFilename(template.name)}.json`, exportTemplate({ name: template.name, members: template.members }, state.library));
    return;
  }
  if (action === "delete-template" && confirm(localized("template.deleteConfirm"))) { state.templates = state.templates.filter((item) => item.id !== id); persistTemplates(); render(); }
  if (action === "start-template") { startEncounter(state.templates.find((item) => item.id === id)); activateMode("battle"); }
  if (action === "move-template") {
    const list = state.templates; const to = Number(index) + Number(button.dataset.delta);
    if (to >= 0 && to < list.length) [list[index], list[to]] = [list[to], list[index]];
    persistTemplates(); render();
  }
  if (action === "group-up" || action === "group-down") {
    const group = state.encounter?.groups[index]; if (!group) return;
    const usedNames = new Set(state.encounter.groups.flatMap((item) => item.creatures.map((creature) => creature.name).filter(Boolean)));
    group.creatures = resizeCreatures(group.creatures, group.creatures.length + (action === "group-up" ? 1 : -1), group.adversary.hp, group.adversary.stress, usedNames); persistEncounter(); renderEncounter();
  }
  if (action === "remove-group") { state.encounter.groups.splice(Number(index), 1); persistEncounter(); renderEncounter(); }
});

function updateTrack(groupIndex, creatureIndex, track, delta = null, value = null) {
  const group = state.encounter?.groups[groupIndex]; const creature = group?.creatures[creatureIndex];
  if (!creature || !["hp", "stress"].includes(track)) return;
  const max = Number(group.adversary[track]) || 0;
  creature[track] = clampTrack(value ?? (creature[track] + delta), max);
  persistEncounter();
  if (track === "hp") syncCreatureHpOverlay(group, creature, { reportUnmatched: true }).catch((error) => setLocalizedStatus("encounter.hpOverlayFailed", { error: errorMessage(error) }, true));
}
$("#app").addEventListener("contextmenu", (event) => {
  const button = event.target.closest(".inline-roll[data-action]");
  if (!button || button.dataset.noMode) return;
  event.preventDefault();
  if (["attack-roll", "experience-roll", "roll", "dice-roll"].includes(button.dataset.action)) {
    const key = button.dataset.action === "experience-roll" ? button.dataset.experienceKey : button.dataset.rollKey || button.dataset.label;
    const current = button.dataset.action === "experience-roll" ? (experienceRollModes.get(key) || "normal") : (button.dataset.advantage || "normal");
    const next = current === "normal" ? "advantage" : current === "advantage" ? "disadvantage" : "normal";
    if (button.dataset.action === "experience-roll") experienceRollModes.set(key, next);
    else button.dataset.advantage = next;
    button.classList.toggle("roll-advantage", next === "advantage");
    button.classList.toggle("roll-disadvantage", next === "disadvantage");
  }
});
$("#encounter-blocks").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-action]"); if (!button) return;
  if (button.dataset.action === "apply-creature-name") {
    const group = state.encounter?.groups[Number(button.dataset.group)];
    const creature = group?.creatures[Number(button.dataset.creature)];
    if (!group || !creature) return;
    if (!creature.name) {
      const usedNames = new Set(state.encounter.groups.flatMap((item) => item.creatures.map((entry) => entry.name?.toLocaleLowerCase()).filter(Boolean)));
      creature.name = makeCreatureName(usedNames);
      persistEncounter();
      renderEncounter();
    }
    const fullName = creatureDisplayName(group, creature);
    if (isLocalTest) return setLocalizedStatus("encounter.tokenApplyFailed", { errorKey: "localTestUnavailable" }, true);
    try {
      const selectedIds = await OBR.player.getSelection();
      if (!selectedIds || selectedIds.length !== 1) return setLocalizedStatus("encounter.tokenNoSelection", {}, true);
      const [selectedItem] = await OBR.scene.items.getItems(selectedIds);
      if (!selectedItem || selectedItem.type !== "IMAGE" || selectedItem.layer !== "CHARACTER") return setLocalizedStatus("encounter.tokenNotCharacter", {}, true);
      await OBR.scene.items.updateItems([selectedItem], (items) => {
        const token = items[0];
        token.name = fullName;
        if (token.text && typeof token.text === "object") token.text.plainText = fullName;
      });
      await syncCreatureHpOverlay(group, creature, { reportUnmatched: true });
      setLocalizedStatus("encounter.tokenApplied");
    } catch (error) { setLocalizedStatus("encounter.tokenApplyFailed", { error: errorMessage(error) }, true); }
    return;
  }
  if (button.dataset.action === "toggle-experience-menu") {
    const key = button.dataset.experienceKey;
    const current = experienceRollModes.get(key) || "normal";
    const next = current === "normal" ? "advantage" : current === "advantage" ? "disadvantage" : "normal";
    experienceRollModes.set(key, next);
    renderEncounter();
    return;
  }
  if (button.dataset.action === "set-experience-mode") {
    experienceRollModes.set(button.dataset.experienceKey, button.dataset.mode);
    renderEncounter();
    return;
  }
  if (["track-down", "track-up", "track-pip"].includes(button.dataset.action)) {
    const groupIndex = Number(button.dataset.group);
    const creatureIndex = Number(button.dataset.creature);
    const track = button.dataset.track;
    const amount = button.dataset.action === "track-up" ? 1 : -1;
    const selectedValue = Number(button.dataset.value);
    const currentValue = state.encounter.groups[groupIndex]?.creatures[creatureIndex]?.[track] ?? 0;
    const value = button.dataset.action === "track-pip" ? (selectedValue === currentValue ? selectedValue - 1 : selectedValue) : null;
    updateTrack(groupIndex, creatureIndex, track, button.dataset.action === "track-pip" ? null : amount, value);
    const current = state.encounter.groups[groupIndex].creatures[creatureIndex][track];
    const control = button.closest(".track-control");
    control.closest(".creature").classList.toggle("defeated", track === "hp" && current >= Number(state.encounter.groups[groupIndex].adversary.hp));
    control.querySelectorAll(".track-pip").forEach((pip) => {
      const marked = Number(pip.dataset.value) <= current;
      pip.classList.toggle("marked", marked);
      pip.setAttribute("aria-pressed", String(marked));
    });
  }
});
$("#encounter-blocks").addEventListener("change", (event) => {
  const rename = event.target.closest('[data-action="rename-creature"]');
  if (rename) {
    const groupIndex = Number(rename.dataset.group), creatureIndex = Number(rename.dataset.creature);
    const creature = state.encounter?.groups[groupIndex]?.creatures[creatureIndex];
    const name = rename.value.trim();
    if (!creature) return;
    if (!name) { rename.value = creature.name; setLocalizedStatus("encounter.nameRequired", {}, true); return; }
    const duplicate = state.encounter.groups.some((group, gi) => group.creatures.some((item, ci) => (gi !== groupIndex || ci !== creatureIndex) && item.name?.toLocaleLowerCase() === name.toLocaleLowerCase()));
    if (duplicate) { rename.value = creature.name; setLocalizedStatus("encounter.nameDuplicate", {}, true); return; }
    const oldFullName = normalizedTokenName(creatureDisplayName(state.encounter.groups[groupIndex], creature));
    creature.name = name;
    persistEncounter();
    if (!isLocalTest) {
      syncCreatureHpOverlay(group, creature).catch((error) => setLocalizedStatus("encounter.hpOverlayFailed", { error: errorMessage(error) }, true));
      renameTokensForTrackerName(oldFullName, creatureDisplayName(group, creature)).catch((error) => setLocalizedStatus("encounter.tokenApplyFailed", { error: errorMessage(error) }, true));
    }
    renderEncounter(); return;
  }
  const input = event.target.closest('[data-action="track-set"]'); if (!input) return;
  updateTrack(Number(input.dataset.group), Number(input.dataset.creature), input.dataset.track, null, Number(input.value));
  input.value = state.encounter.groups[input.dataset.group].creatures[input.dataset.creature][input.dataset.track];
});
$("#add-adversary").addEventListener("click", () => openAdversaryEditor());
$("#add-template").addEventListener("click", () => openTemplateEditor());
$("#adversary-search").addEventListener("input", renderLibrary);
$("#fear-tracker").addEventListener("click", (event) => {
  const pip = event.target.closest("[data-fear-value]");
  if (!pip || !state.gm) return;
  const value = Number(pip.dataset.fearValue);
  const fear = value === state.fear ? value - 1 : value;
  setFear(fear);
});
$("#adversary-type-filter").addEventListener("change", renderLibrary);
$("#adversary-tier-filter").addEventListener("change", renderLibrary);
$("#adversary-sort").addEventListener("change", () => { localStorage.setItem(ADVERSARY_SORT_KEY, $("#adversary-sort").value); renderLibrary(); });
$("#template-search").addEventListener("input", renderTemplates);
$("#import-adversaries").addEventListener("click", () => $("#adversary-file").click());
$("#adversary-file").addEventListener("change", async (event) => {
  const [file] = event.target.files || []; if (!file) return;
  try {
    let payload;
    try { payload = await readJson(file); } catch { const error = new Error("INVALID_IMPORT_JSON"); error.code = error.message; throw error; }
    const incoming = parseAdversaryImport(payload, localized("app.unnamedAdversary"));
    state.library.unshift(...incoming); persistLibrary(); render(); setLocalizedStatus("status.imported", { count: incoming.length });
  }
  catch (error) { setLocalizedStatus("errors.importFailed", { errorKey: localizedErrorKey(error) }, true); }
  event.target.value = "";
});
$("#import-templates").addEventListener("click", () => $("#template-file").click());
$("#template-file").addEventListener("change", async (event) => {
  const [file] = event.target.files || []; if (!file) return;
  try {
    let payload;
    try { payload = await readJson(file); } catch { const error = new Error("TEMPLATE_IMPORT_INVALID_JSON"); error.code = error.message; throw error; }
    const imported = parseTemplateImport(payload);
    const importedAdversaries = new Map(imported.adversaries.map((adversary) => [adversary.id, adversary]));
    if (imported.template.members.some((member) => !importedAdversaries.has(member.adversaryId) && !state.library.some((adversary) => adversary.id === member.adversaryId))) {
      const error = new Error("TEMPLATE_ADVERSARY_NOT_FOUND"); error.code = error.message; throw error;
    }
    const resolved = new Map();
    const mapAdversaryId = (oldId) => {
      if (resolved.has(oldId)) return resolved.get(oldId);
      const source = importedAdversaries.get(oldId) ?? state.library.find((adversary) => adversary.id === oldId);
      if (!source) return null;
      const sameAdversaryData = (left, right) => {
        const { id: leftId, ...leftData } = left;
        const { id: rightId, ...rightData } = right;
        return JSON.stringify(leftData) === JSON.stringify(rightData);
      };
      let adversary = state.library.find((item) => item.id === oldId && sameAdversaryData(item, source));
      if (!adversary && importedAdversaries.has(oldId)) adversary = state.library.find((item) => sameAdversaryData(item, source));
      if (!adversary) {
        adversary = importedAdversaries.has(oldId) ? { ...structuredClone(source), id: makeId() } : source;
        state.library.unshift(adversary);
        persistLibrary();
      }
      resolved.set(oldId, adversary.id);
      return adversary.id;
    };
    const template = { ...imported.template, members: imported.template.members.map((member) => ({ ...member, adversaryId: mapAdversaryId(member.adversaryId) })) };
    if (template.members.some((member) => !member.adversaryId)) {
      const error = new Error("TEMPLATE_ADVERSARY_NOT_FOUND"); error.code = error.message; throw error;
    }
    state.templates.unshift(template);
    persistLibrary(); persistTemplates(); render(); setLocalizedStatus("status.templateImported");
  } catch (error) {
    const code = error?.code ?? "TEMPLATE_IMPORT_FAILED";
    setLocalizedStatus("errors.templateImportFailed", { errorKey: localizedErrorKey({ code }) }, true);
  } finally { event.target.value = ""; }
});
$("#backup-export").addEventListener("click", () => {
  try {
    const roomEncounters = {};
    const fearValues = {};
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("dha-adversaries-running-v1:")) {
        const room = decodeURIComponent(key.slice("dha-adversaries-running-v1:".length));
        try {
          const encounter = JSON.parse(localStorage.getItem(key));
          validateBackup(exportBackup([], [], { [room]: encounter }));
          roomEncounters[room] = encounter;
        } catch (error) { const wrapped = new Error("BACKUP_ROOM_INVALID"); wrapped.code = "BACKUP_ROOM_INVALID"; wrapped.room = room; wrapped.cause = error; throw wrapped; }
      } else if (key.startsWith("dha-adversaries-fear-v1:")) {
        const room = decodeURIComponent(key.slice("dha-adversaries-fear-v1:".length));
        fearValues[room] = normalizeFear(localStorage.getItem(key));
      }
    }
    roomEncounters[state.roomId] = state.encounter;
    fearValues[state.roomId] = state.fear;
    const backup = validateBackup(exportBackup(state.library, state.templates, roomEncounters, fearValues));
    downloadJson("dha-extension-backup-v1.json", backup);
  } catch (error) { setLocalizedStatus("errors.backupExportFailed", error.code === "BACKUP_ROOM_INVALID" ? { errorCode: error.cause?.code, room: error.room } : { errorKey: localizedErrorKey(error) }, true); }
});
$("#backup-import").addEventListener("change", async (event) => {
  const [file] = event.target.files || []; if (!file) return;
  try {
    let payload;
    try { payload = await readJson(file); } catch { const error = new Error("INVALID_BACKUP_JSON"); error.code = error.message; throw error; }
    const backup = validateBackup(payload);
    if (!confirm(localized("errors.confirmBackup"))) return;
    state.library = backup.library; state.templates = backup.templates; persistLibrary(); persistTemplates();
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("dha-adversaries-running-v1:") || key.startsWith("dha-adversaries-fear-v1:")) localStorage.removeItem(key);
    }
    for (const [room, encounter] of Object.entries(backup.roomEncounters)) localStorage.setItem(roomKey(room), JSON.stringify(encounter));
    const fearValues = backup.fearValues ?? {};
    for (const [room, value] of Object.entries(fearValues)) localStorage.setItem(fearKey(room), String(value));
    state.fear = normalizeFear(fearValues[state.roomId] ?? 0);
    localStorage.setItem(fearKey(state.roomId), String(state.fear));
    if (!isLocalTest && state.gm) {
      try { await OBR.room.setMetadata({ [FEAR_ROOM_METADATA_KEY]: state.fear }); }
      catch (error) { console.warn("Could not publish restored Fear to room metadata.", error); }
    }
    readRoomEncounter(); render(); setLocalizedStatus("status.backupRestored");
  } catch (error) { setLocalizedStatus("errors.backupFailed", { errorKey: localizedErrorKey(error) }, true); }
  finally { event.target.value = ""; }
});
$("#stop-encounter").addEventListener("click", () => { if (confirm(localized("encounter.endConfirm"))) { state.encounter = null; persistEncounter(); render(); } });

function showAccessNotice(titleKey, textKey) {
  $("#app").innerHTML = `<main class="empty-state"><h2>${localized(titleKey)}</h2><p>${localized(textKey)}</p></main>`;
}
const fearNotificationsPromises = new Map();
async function getFearNotification(direction, value) {
  const language = document.documentElement.lang === "de" ? "de" : "en";
  if (!fearNotificationsPromises.has(language)) {
    const path = language === "de" ? "./fear-notifications.json" : "./fear-notifications.en.json";
    fearNotificationsPromises.set(language, fetch(path, { cache: "no-store" })
      .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); })
      .catch((error) => { console.warn("Could not load Fear notification texts.", error); return null; }));
  }
  const texts = await fearNotificationsPromises.get(language);
  const options = Array.isArray(texts?.[direction]) ? texts[direction].filter((text) => typeof text === "string" && text.trim()) : [];
  if (!options.length) {
    const key = direction === "increased" ? "status.fearIncreased" : "status.fearDecreased";
    return localized(key, { value });
  }
  return options[Math.floor(Math.random() * options.length)].replaceAll("{value}", String(value));
}
let playerQuoteTimer;
let playerQuoteLoad = 0;
async function startPlayerQuotes() {
  clearInterval(playerQuoteTimer);
  const loadId = ++playerQuoteLoad;
  const language = document.documentElement.lang === "de" ? "de" : "en";
  let quotes = [];
  try {
    const path = language === "de" ? "./player-quotes.json" : "./player-quotes.en.json";
    const response = await fetch(path, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    quotes = Array.isArray(data) ? data.filter((quote) => typeof quote === "string" && quote.trim()) : [];
  } catch (error) { console.warn("Could not load player quotes.", error); }
  const output = $("#player-quote");
  if (loadId !== playerQuoteLoad || !output || !quotes.length) return;
  let previous = -1;
  const showNextQuote = () => {
    if (quotes.length === 1) previous = 0;
    else {
      let next;
      do { next = Math.floor(Math.random() * quotes.length); } while (next === previous);
      previous = next;
    }
    output.textContent = quotes[previous];
  };
  showNextQuote();
  clearInterval(playerQuoteTimer);
  playerQuoteTimer = setInterval(showNextQuote, 15 * 60 * 1000);
}
function showPlayerFearView() {
  $("#app").classList.add("player-fear-only");
  $("#app").innerHTML = `<header class="topbar player-fear-heading"><div class="brand"><img class="brand-logo" src="./compatible_with_DH_logos-09.png" alt=""><div><strong>${localized("app.brand")}</strong><small>${localized("app.fearTracker")}</small></div></div><div class="top-actions"><div id="fear-tracker" class="fear-tracker player-fear-tracker" role="group" aria-label="${localized("a11y.fear")}"></div></div></header><footer class="player-fear-footer"><span id="player-quote" aria-live="polite"></span><select id="language-select" class="language-select" aria-label="${localized("a11y.language")}"><option value="de">DE</option><option value="en">EN</option></select></footer>`;
  $("#language-select").value = document.documentElement.lang;
  startPlayerQuotes();
}

async function initOwlbear() {
  if (isLocalTest) {
    loadLocal(); await loadFear(); render(); $("#room-label").textContent = localized("status.localTest"); return;
  }
  OBR.onReady(async () => {
    try {
      state.roomId = OBR.room.id;
      listenForDicePlusResults();
      try {
        const [playerId, playerName] = await Promise.all([OBR.player.getId(), OBR.player.getName()]);
        dicePlusPlayer = { id: playerId, name: playerName };
        for (let attempt = 0; attempt < 8; attempt++) {
          if (await checkDicePlus(2000)) break;
          if (attempt < 7) await new Promise((resolve) => setTimeout(resolve, 750));
        }
      } catch (error) { console.warn("Could not connect to Dice+.", error); }
      const role = await OBR.player.getRole();
      state.gm = role === "GM";
      state.ready = true;
      OBR.action.setWidth(state.gm ? 720 : 600).catch(() => {});
      OBR.action.setHeight(state.gm ? 600 : 112).catch(() => {});
      if (state.gm) {
        loadLocal();
        await loadFear();
        render();
        $("#room-label").textContent = localized("status.room", { id: state.roomId.slice(0, 8).toUpperCase() });
      } else {
        showPlayerFearView();
        await loadFear();
        renderFearTracker();
      }
    } catch (error) {
      console.error("Could not initialize Owlbear extension.", error);
      state.gm = false;
      showAccessNotice("errors.noAccessTitle", "errors.gmUnknown");
    }
  });
}
try {
  await initializeLocalization();
} catch (error) {
  console.error("Could not load translations; continuing with source labels.", error);
}
window.addEventListener("locale-changed", () => {
  if (!state.gm) {
    if ($("#player-quote")) showPlayerFearView();
    if ($("#fear-tracker")) renderFearTracker();
    const playerLanguageSelector = $("#language-select");
    if (playerLanguageSelector) playerLanguageSelector.value = document.documentElement.lang;
    return;
  }
  const memberSearch = $("#editor-dialog #member-search");
  if (memberSearch) {
    memberSearch.dataset.defaultPlaceholder = localized("template.searchAdversaries");
    memberSearch.placeholder = memberSearch.value || !$("#member-type-filter")?.value && !$("#member-tier-filter")?.value ? localized("template.searchToChoose") : localized("template.searchAdversaries");
  }
  document.querySelectorAll("#editor-dialog [data-i18n]").forEach((element) => { if (element.tagName !== "OPTION") element.textContent = localized(element.dataset.i18n); });
  document.querySelectorAll("#editor-dialog [data-i18n-placeholder]").forEach((element) => { element.placeholder = localized(element.dataset.i18nPlaceholder); });
  document.querySelectorAll("#editor-dialog [data-i18n-title]").forEach((element) => { element.title = localized(element.dataset.i18nTitle); });
  const editorTitle = $("#editor-dialog .dialog-head h2");
  if (editorTitle?.dataset.i18n) editorTitle.textContent = localized(editorTitle.dataset.i18n);
  const addFeatureButton = $("#add-feature");
  if (addFeatureButton) addFeatureButton.textContent = localized("button.addFeature");
  document.querySelectorAll('#editor-dialog select[name="feature-type"] option[data-i18n]').forEach((option) => { option.textContent = localized(option.dataset.i18n); });
  render();
  if (currentStatus) {
    const { key, values } = currentStatus;
    status(translateStatus(key, values), currentStatus.error, currentStatus);
  }
  $("#language-select").value = document.documentElement.lang;
  $("#room-label").textContent = state.roomId === "local-test"
    ? localized("status.localTest")
    : localized("status.room", { id: state.roomId.slice(0, 8).toUpperCase() });
});
initOwlbear();
