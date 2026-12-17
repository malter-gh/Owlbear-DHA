export const FORMAT = "dha-adversary-library";
export const BACKUP_FORMAT = "dha-extension-backup";
export const TEMPLATE_FORMAT = "dha-encounter-template";
export const VERSION = 1;

function codedError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

export function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `dha-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function text(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value, null, 2);
}

export function normalizeAdversary(input, id = makeId(), unnamedAdversary = "Unbenannter Adversary") {
  const raw = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const source = raw.entry && typeof raw.entry === "object" ? raw.entry : raw.sourceData ?? raw;
  const thresholds = source.damageThresholds ?? source.thresholds ?? {};
  const features = source.features ?? source.abilities ?? [];
  const weapon = normalizeWeapon(source.weapon);
  const extractor = typeof raw.content === "string" ? parseFetcherText(raw.content) : {};
  const extractedWeapon = extractor.weaponFields ?? {};
  const title = raw.name ?? raw.title ?? source.name;
  return {
    id,
    name: text(source.name ?? title ?? extractor.name) || unnamedAdversary,
    tier: text(source.tier ?? extractor.tier),
    type: text(source.type ?? raw.role ?? extractor.type),
    difficulty: text(source.difficulty ?? extractor.difficulty),
    attack: text(source.attackModifier ?? source.attack ?? weapon.attackModifier ?? extractor.attack),
    weaponName: text(weapon.name || extractedWeapon.name),
    weaponRange: text(weapon.range || extractedWeapon.range),
    weaponDamage: text(weapon.damage || extractedWeapon.damage),
    weapon: [weapon.name || extractedWeapon.name, weapon.range || extractedWeapon.range, weapon.damage || extractedWeapon.damage].filter(Boolean).join(" · ") || text(source.weapon ?? extractor.weapon),
    experience: source.experience ? formatList(source.experience) : extractor.experience || "",
    motives: source.motivesAndTactics ?? source.motives ? formatList(source.motivesAndTactics ?? source.motives) : extractor.motives || "",
    features: Array.isArray(features) ? (features.length ? JSON.stringify(features) : extractor.features?.length ? JSON.stringify(extractor.features) : "") : text(features),
    major: text(thresholds.major ?? extractor.major),
    severe: text(thresholds.severe ?? extractor.severe),
    hp: text(source.hitPoints ?? source.hp ?? extractor.hp),
    stress: text(source.stress ?? extractor.stress),
    sourceData: source,
    ...(raw.sourceEnvelope ? { sourceEnvelope: raw.sourceEnvelope } : raw.entry && source !== raw ? { sourceEnvelope: Object.fromEntries(Object.entries(raw).filter(([key]) => key !== "entry")) } : {}),
  };
}

function formatList(value) {
  if (Array.isArray(value)) return value.map(text).join(", ");
  return text(value);
}

function normalizeWeapon(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { ...value, name: value.name ?? "", range: value.range ?? "", damage: value.damage ?? "", attackModifier: value.attackModifier ?? value.attack ?? "" };
  }
  const [name = "", range = "", damage = ""] = String(value ?? "").split(" · ");
  return { name, range, damage, attackModifier: "" };
}

function formatWeapon(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return text(value);
  return [value.name, value.range, value.damage].filter(Boolean).join(" · ");
}

function parseFetcherText(content) {
  const lines = content.replace(/\\n/g, "\n").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const result = { features: [] };
  let feature = null;
  let section = "";
  let shiftedThresholdLabels = false;
  let firstThresholdLabel = true;
  for (const line of lines) {
    if (line === "FEATURES") { section = "features"; continue; }
    if (line === "HP & STRESS") { section = "tracks"; feature = null; continue; }
    if (section === "features") {
      const heading = line.match(/^(.*?)\s+[–—-]\s+(Passive|Action|Reaction|Other|Fear|Stress|Countdown)$/i);
      if (heading) { feature = { name: heading[1].trim(), type: heading[2], description: "" }; result.features.push(feature); continue; }
      if (feature) { feature.description += `${feature.description ? "\n" : ""}${line}`; continue; }
    }
    const thresholdLabel = line.toUpperCase();
    if (section === "tracks" && ["MINOR", "MAJOR", "SEVERE"].includes(thresholdLabel)) {
      if (firstThresholdLabel && thresholdLabel === "MINOR") shiftedThresholdLabels = true;
      firstThresholdLabel = false;
      section = `threshold-${thresholdLabel.toLowerCase()}`;
      continue;
    }
    if (section.startsWith("threshold-") && /^\d+$/.test(line)) {
      const threshold = section.slice("threshold-".length);
      const target = shiftedThresholdLabels && threshold === "minor" ? "major" : shiftedThresholdLabels && threshold === "major" ? "severe" : threshold;
      result[target] = line;
      section = "tracks";
      continue;
    }
    const keyValue = line.match(/^([^:]+):\s*(.*)$/);
    if (keyValue) {
      const key = keyValue[1].trim().toLowerCase();
      const value = keyValue[2].trim();
      if (key === "difficulty") result.difficulty = value;
      else if (key === "attack") result.attack = value;
      else if (key === "experience") result.experience = value;
      else if (key === "motives & tactics") result.motives = value;
      else if (key === "hp") result.hp = value;
      else if (key === "stress") result.stress = value;
      else if (section !== "features" && result.weaponFields == null && value.includes("|")) {
        const [range, damage] = value.split("|").map((part) => part.trim());
        result.weaponFields = { name: keyValue[1].trim(), range, damage };
        result.weapon = `${result.weaponFields.name} · ${range} · ${damage}`;
      }
      continue;
    }
    const tierType = line.match(/^Tier\s+(\S+)\s+(.+)$/i);
    if (tierType) { result.tier ??= tierType[1]; result.type ??= tierType[2]; continue; }
    if (section === "tracks") continue;
    if (!result.name && !/^HP & STRESS$/i.test(line)) result.name = line;
  }
  return result;
}

export function extractAdversaries(payload) {
  const value = payload?.adversaries ?? payload?.data ?? payload;
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    if (value.entry && typeof value.entry === "object") return [value];
    if (value.name || value.title) return [value];
  }
  throw codedError("IMPORT_NO_ADVERSARIES");
}

export function parseAdversaryImport(json, unnamedAdversary = "Unbenannter Adversary") {
  let payload;
  try { payload = typeof json === "string" ? JSON.parse(json) : json; }
  catch { throw codedError("IMPORT_INVALID_JSON"); }
  if (payload?.format === BACKUP_FORMAT) throw codedError("IMPORT_BACKUP_USE_BACKUP_IMPORT");
  if (payload?.format === FORMAT && payload.version === VERSION) {
    if (!Array.isArray(payload.adversaries)) throw codedError("IMPORT_MISSING_LIST");
    return payload.adversaries.map((item) => {
      const normalized = normalizeAdversary(item.sourceData ? { ...item.sourceData, ...toSource(item) } : item, makeId(), unnamedAdversary);
      if (item.sourceEnvelope) normalized.sourceEnvelope = item.sourceEnvelope;
      return normalized;
    });
  }
  return extractAdversaries(payload).map((item) => normalizeAdversary(item, makeId(), unnamedAdversary));
}

function toSource(adversary) {
  const source = { ...(adversary.sourceData ?? {}) };
  source.name = adversary.name;
  source.tier = adversary.tier;
  source.type = adversary.type;
  source.difficulty = adversary.difficulty;
  source.attackModifier = adversary.attack;
  source.weapon = parseWeapon(adversary, source.weapon);
  source.experience = parseMaybeJson(adversary.experience);
  source.motivesAndTactics = parseMaybeJson(adversary.motives);
  source.features = parseMaybeJson(adversary.features);
  source.damageThresholds = { ...(source.damageThresholds ?? {}), major: adversary.major, severe: adversary.severe };
  source.hitPoints = adversary.hp;
  source.stress = adversary.stress;
  return source;
}

function parseMaybeJson(value) {
  try { return JSON.parse(value); } catch { return value; }
}

function parseWeapon(adversary, original) {
  if (original && typeof original === "object" && !Array.isArray(original)) {
    return {
      ...original,
      name: adversary.weaponName ?? original.name ?? "",
      range: adversary.weaponRange ?? original.range ?? "",
      damage: adversary.weaponDamage ?? original.damage ?? "",
      attackModifier: original.attackModifier ?? original.attack ?? "",
    };
  }
  return parseMaybeJson(adversary.weapon);
}

export function exportAdversaries(adversaries) {
  return { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), adversaries };
}

export function toAdversaryExport(adversary) {
  const exported = toSource(adversary);
  if (adversary.sourceEnvelope) exported.sourceEnvelope = adversary.sourceEnvelope;
  return exported;
}

export function exportBackup(library, templates, roomEncounters, fearValues = {}) {
  return { format: BACKUP_FORMAT, version: VERSION, exportedAt: new Date().toISOString(), library, templates, roomEncounters, fearValues };
}

export function exportTemplate(template, library = []) {
  const adversaryIds = new Set(template.members.map((member) => member.adversaryId));
  const adversaries = library.filter((adversary) => adversaryIds.has(adversary.id));
  return { format: TEMPLATE_FORMAT, version: VERSION, exportedAt: new Date().toISOString(), template, adversaries };
}

export function parseTemplateImport(value) {
  let payload;
  try { payload = typeof value === "string" ? JSON.parse(value) : value; }
  catch { throw codedError("TEMPLATE_INVALID_JSON"); }
  const invalid = () => { throw codedError("TEMPLATE_INVALID_FORMAT"); };
  const record = (item) => item !== null && typeof item === "object" && !Array.isArray(item);
  const validMember = (member) => record(member) && typeof member.adversaryId === "string" && member.adversaryId.length > 0 && Number.isInteger(Number(member.count)) && Number(member.count) >= 1 && Number(member.count) <= 99;
  const wrapped = payload?.format === TEMPLATE_FORMAT && payload.version === VERSION;
  const template = wrapped ? payload.template : payload;
  const adversaries = wrapped ? payload.adversaries : [];
  if (!record(template) || typeof template.name !== "string" || !Array.isArray(template.members) || !template.members.every(validMember) || !Array.isArray(adversaries)) invalid();
  if (adversaries.some((adversary) => !record(adversary) || typeof adversary.id !== "string" || !adversary.id || typeof adversary.name !== "string")) invalid();
  return {
    template: { id: makeId(), name: template.name, members: template.members.map((member) => ({ adversaryId: member.adversaryId, count: Number(member.count) })) },
    adversaries,
  };
}

export function validateBackup(value) {
  let backup;
  try { backup = typeof value === "string" ? JSON.parse(value) : value; }
  catch { throw codedError("BACKUP_INVALID_JSON"); }
  const invalid = () => { throw codedError("BACKUP_INVALID_FORMAT"); };
  const record = (item) => item !== null && typeof item === "object" && !Array.isArray(item);
  const validEntity = (item) => record(item) && typeof item.id === "string" && item.id.length > 0 && typeof item.name === "string";
  const validMembers = (members) => Array.isArray(members) && members.every((member) => record(member) && typeof member.adversaryId === "string" && member.adversaryId.length > 0 && Number.isInteger(Number(member.count)) && Number(member.count) >= 1 && Number(member.count) <= 99);
  const validEncounter = (encounter) => encounter === null || (record(encounter) && typeof encounter.name === "string" && Array.isArray(encounter.groups) && encounter.groups.every((group) => record(group) && typeof group.adversaryId === "string" && validEntity(group.adversary) && Array.isArray(group.creatures) && group.creatures.length <= 99 && group.creatures.every((creature) => record(creature) && Number.isFinite(Number(creature.hp)) && Number.isFinite(Number(creature.stress)) && Number(creature.hp) >= 0 && Number(creature.stress) >= 0)));
  if (!record(backup) || backup.format !== BACKUP_FORMAT || backup.version !== VERSION || !Array.isArray(backup.library) || !backup.library.every(validEntity) || !Array.isArray(backup.templates) || !backup.templates.every((template) => validEntity(template) && validMembers(template.members)) || !record(backup.roomEncounters) || !Object.entries(backup.roomEncounters).every(([room, encounter]) => room.length > 0 && validEncounter(encounter))) invalid();
  if (backup.fearValues !== undefined && (!record(backup.fearValues) || !Object.entries(backup.fearValues).every(([room, value]) => room.length > 0 && Number.isInteger(value) && value >= 0 && value <= 12))) invalid();
  return backup;
}

export function makeCreatureName(usedNames = new Set()) {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  for (let attempt = 0; attempt < 10000; attempt++) {
    const name = `${letters[Math.floor(Math.random() * letters.length)]}${letters[Math.floor(Math.random() * letters.length)]}${Math.floor(Math.random() * 10)}${Math.floor(Math.random() * 10)}`;
    if (!usedNames.has(name)) return name;
  }
  throw new Error("Keine eindeutige Kreaturenkennung verfügbar.");
}

export function resizeCreatures(creatures, count, maxHp, maxStress, usedNames = new Set()) {
  const desired = Math.max(0, Math.min(99, Math.floor(Number(count) || 0)));
  const next = creatures.slice(0, desired).map((creature) => ({ ...creature }));
  const names = new Set([...usedNames, ...next.map((creature) => creature.name).filter(Boolean)]);
  while (next.length < desired) {
    const name = makeCreatureName(names);
    names.add(name);
    usedNames.add(name);
    next.push({ id: makeId(), name, hp: 0, stress: 0 });
  }
  return next;
}

export function clampTrack(value, maximum) {
  const max = Math.max(0, Number(maximum) || 0);
  return Math.max(0, Math.min(max, Math.floor(Number(value) || 0)));
}
