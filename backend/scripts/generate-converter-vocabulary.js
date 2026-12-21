/**
 * Generates the wording the eBML converter expects for each phonology catalog code.
 *
 * The converter (upf-gti/GSB2eBMLconverterAPI) matches the fitxa text itself, accents and in
 * places case included ("Mà no-dominant: palmell", "Circular"), so neither catalog labels nor
 * the normalized aliases work. This reads the converter's own dataset, resolves every value
 * the way the bulk import does, and keeps the most frequent spelling seen for each code.
 *
 * Run:
 *   node backend/scripts/generate-converter-vocabulary.js <path-to-lsc_signbank_data.json>
 *
 * Output:
 *   backend/src/ebml/converter-vocabulary.json
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const datasetPath = process.argv[2];
if (!datasetPath) {
  console.error('Usage: node backend/scripts/generate-converter-vocabulary.js <lsc_signbank_data.json>');
  process.exit(1);
}
const outPath = path.join(root, 'backend/src/ebml/converter-vocabulary.json');
const mappings = JSON.parse(
  fs.readFileSync(path.join(root, 'backend/src/import/fitxa-enum-mappings.json'), 'utf8'),
).fields;
const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));

const normalize = (s) =>
  String(s).trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ');
const stripCompoundPrefix = (s) => s.replace(/^\d+n\s+comp:\s*/i, '').trim();
const EMPTY_LABELS = new Set(['no', 'none', 'n/a', 'na', 'cap', 'empty', '-']);

const indexes = {};
for (const [field, data] of Object.entries(mappings)) {
  const index = new Map();
  for (const entry of data.entries || []) {
    if (!entry.signbankId) continue;
    for (const alias of entry.aliases) index.set(normalize(alias), entry.signbankId);
  }
  indexes[field] = index;
}

// Same steps as resolveEnumValue in the bulk import, so codes match what SignBank stores.
function resolve(field, raw) {
  const original = String(raw ?? '').trim();
  if (!original || EMPTY_LABELS.has(normalize(original))) return null;
  const withoutParens = original.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  for (const candidate of [original, withoutParens]) {
    const hit =
      indexes[field].get(normalize(candidate)) ??
      indexes[field].get(normalize(stripCompoundPrefix(candidate)));
    if (hit) return hit;
  }
  return null;
}

const HANDEDNESS = { 1: 'ONE', '2a': 'TWO_A', '2n': 'TWO_N', '2s': 'TWO_S', x: 'NA' };
const SINGLE = {
  config_change: ['configurationChanges', 'CONFIGURATION_CHANGE'],
  location: ['location', 'LOCATION'],
  relative_orientation_movement: ['movementRelatedOrientation', 'MOVEMENT_RELATED_ORIENTATION'],
  palm_orientation: ['orientationRelatedToLocation', 'ORIENTATION_RELATED_TO_LOCATION'],
  orientation_change: ['orientationChange', 'ORIENTATION_CHANGE'],
  contact_type: ['contactType', 'CONTACT_TYPE'],
  movement: ['movementType', 'MOVEMENT_TYPE'],
  movement_direction: ['movementDirection', 'MOVEMENT_DIRECTION'],
};
// Dominant and non-dominant hand values, joined with " / " in the fitxa.
const TWO_HANDS = {
  config_id: ['configuration', 'HAND_CONFIGURATION'],
  articulators_relation: ['relationBetweenArticulators', 'RELATION_BETWEEN_ARTICULATORS'],
};

const counts = {};
function count(dimension, code, raw) {
  const text = stripCompoundPrefix(String(raw).trim());
  const byCode = ((counts[dimension] ??= {})[code] ??= {});
  byCode[text] = (byCode[text] ?? 0) + 1;
}

for (const sign of dataset) {
  const hands = String(sign.hands_number ?? '').trim();
  if (HANDEDNESS[normalize(hands)]) count('HANDEDNESS', HANDEDNESS[normalize(hands)], hands);
  for (const [key, [field, dimension]] of Object.entries(SINGLE)) {
    const code = resolve(field, sign[key]);
    if (code && code !== 'EMPTY') count(dimension, code, sign[key]);
  }
  for (const [key, [field, dimension]] of Object.entries(TWO_HANDS)) {
    for (const part of String(sign[key] ?? '').split(/\s*\/\s*/)) {
      const code = resolve(field, part);
      if (code && code !== 'EMPTY') count(dimension, code, part);
    }
  }
}

const vocabulary = {};
for (const dimension of Object.keys(counts).sort()) {
  vocabulary[dimension] = {};
  for (const code of Object.keys(counts[dimension]).sort()) {
    // Spellings that differ only in case or spacing are one wording; keep its most common form.
    const wordings = {};
    for (const [text, n] of Object.entries(counts[dimension][code])) {
      const wording = (wordings[normalize(text)] ??= { total: 0, text, n: 0 });
      wording.total += n;
      if (n > wording.n) Object.assign(wording, { text, n });
    }
    vocabulary[dimension][code] = Object.values(wordings).sort((a, b) => b.total - a.total)[0].text;
  }
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(vocabulary, null, 2)}\n`);
const total = Object.values(vocabulary).reduce((n, codes) => n + Object.keys(codes).length, 0);
console.log(`Wrote ${total} codes from ${dataset.length} signs to ${path.relative(root, outPath)}`);
