// Validates every data file against its JSON Schema, then checks references the schemas can't
// express (ingredient ids, parents, bar bottle ids). Runs in the GitHub Action before deploy.
//
//   npm install --no-save ajv@8 js-yaml@4 && node scripts/validate.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import Ajv2020Import from 'ajv/dist/2020.js';

const Ajv2020 = Ajv2020Import.default ?? Ajv2020Import;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warnings = [];

const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
function readYaml(rel) {
  try {
    return yaml.load(read(rel));
  } catch (e) {
    errors.push(`${rel}: ${e.message}`);
    return null;
  }
}

const ajv = new Ajv2020({ allErrors: true, strict: false });
const compile = (rel) => ajv.compile(JSON.parse(read(rel)));
const schemas = {
  ingredients: compile('schemas/ingredients.schema.json'),
  bar: compile('schemas/bar.schema.json'),
  cocktail: compile('schemas/cocktail.schema.json'),
  essentials: compile('schemas/essentials.schema.json'),
  families: compile('schemas/families.schema.json'),
  preparations: compile('schemas/preparations.schema.json'),
};

function check(validate, data, rel) {
  if (data == null || validate(data)) return;
  for (const e of validate.errors) {
    if (e.keyword === 'if') continue; // the specific failure is reported separately
    const extra = e.params?.allowedValues ? ` (${e.params.allowedValues.join(', ')})` : '';
    errors.push(`${rel}: ${e.instancePath || '/'} ${e.message}${extra}`);
  }
}

// ---- ingredients ----
const ingFile = 'data/ingredients.yaml';
const catalog = readYaml(ingFile);
check(schemas.ingredients, catalog, ingFile);
const kinds = catalog?.kinds ?? {};
const items = catalog?.items ?? {};
for (const [id, it] of Object.entries(items)) {
  if (it?.kind && !kinds[it.kind]) errors.push(`${ingFile}: "${id}" has unknown kind "${it.kind}"`);
  if (it?.parent && !items[it.parent]) errors.push(`${ingFile}: "${id}" has unknown parent "${it.parent}"`);
  const seen = new Set();
  for (let cur = id; cur; cur = items[cur]?.parent) {
    if (seen.has(cur)) {
      errors.push(`${ingFile}: parent cycle at "${id}"`);
      break;
    }
    seen.add(cur);
  }
}

// ---- bar ----
const barFile = 'data/bar.yaml';
const bar = readYaml(barFile);
check(schemas.bar, bar, barFile);
const bottleIds = new Set();
const bottleNames = new Set();
for (const b of bar?.bottles ?? []) {
  if (bottleIds.has(b.id)) errors.push(`${barFile}: duplicate id "${b.id}"`);
  bottleIds.add(b.id);
  bottleNames.add(String(b.name).toLowerCase());
  if (!items[b.type]) errors.push(`${barFile}: "${b.id}" has type "${b.type}", which isn't in ${ingFile}`);
  else if (!kinds[items[b.type].kind]?.shelf) warnings.push(`${barFile}: "${b.id}" is a ${items[b.type].kind}, which isn't a shelf kind`);
  if (b.image && !fs.existsSync(path.join(root, b.image))) errors.push(`${barFile}: "${b.id}" image not found: ${b.image}`);
}

// ---- cocktails ----
const dir = 'data/cocktails';
const files = fs.readdirSync(path.join(root, dir)).filter((f) => /\.ya?ml$/i.test(f)).sort();
for (const f of files) {
  const rel = `${dir}/${f}`;
  const doc = readYaml(rel);
  check(schemas.cocktail, doc, rel);
  for (const [where, p] of [[rel, doc?.photo], ...(doc?.variations ?? []).map((v) => [`${rel}: variation "${v?.name}"`, v?.photo])]) {
    if (p && !fs.existsSync(path.join(root, p))) errors.push(`${where}: photo not found: ${p}`);
  }
  // The main recipe's ingredients, then each variation's own list.
  const lists = [[rel, doc?.ingredients], ...(doc?.variations ?? []).map((v) => [`${rel}: variation "${v?.name}"`, v?.ingredients])];
  for (const [where, list] of lists) (list ?? []).forEach((ing, n) => {
    const label = `${where}: ingredient ${n + 1}`;
    for (const id of [ing?.item, ...(ing?.alternatives ?? [])]) {
      if (id && !items[id]) errors.push(`${label}: unknown item "${id}"`);
    }
    // Specs are for an oz jigger: oz in 1/4s or 1/3s, or barspoons. No ml, cl or tsp, except
    // for butter, which is spooned in pats.
    const amt = String(ing?.amount ?? '').trim().match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*([a-z]+)?$/i);
    const unit = (amt?.[2] ?? '').toLowerCase();
    if (amt && (unit === 'ml' || unit === 'cl' || (unit === 'tsp' && ing?.item !== 'butter'))) {
      warnings.push(`${label}: "${ing.amount}" isn't jigger-friendly; use oz (in 1/4s or 1/3s) or barspoons`);
    } else if (amt && /^oz$/i.test(amt[2] ?? '')) {
      const oz = amt[1].split(/\s+/).reduce((s, p) => { const [a, b] = p.split('/').map(Number); return s + (b ? a / b : a); }, 0);
      const fits = (step) => Math.abs(oz / step - Math.round(oz / step)) < 1e-6;
      if (!fits(1 / 4) && !fits(1 / 3)) warnings.push(`${label}: "${ing.amount}" isn't a multiple of 1/4 or 1/3 oz`);
      if (/\./.test(amt[1])) warnings.push(`${label}: write "${ing.amount}" as a fraction (e.g. 3/4 oz)`);
    }
    const ref = ing?.bottle;
    if (typeof ref === 'string' && /^[a-z0-9]+(-[a-z0-9]+)+$/.test(ref) && !bottleIds.has(ref) && !bottleNames.has(ref.toLowerCase())) {
      warnings.push(`${label}: bottle "${ref}" looks like a bar id but isn't in ${barFile}`);
    }
  });
}

// ---- preparations ----
const prepFile = 'data/preparations.yaml';
const preparations = readYaml(prepFile);
check(schemas.preparations, preparations, prepFile);
for (const id of Object.keys(preparations?.preparations ?? {})) {
  if (!items[id]) errors.push(`${prepFile}: unknown item "${id}"`);
}

// ---- essentials ----
const essFile = 'data/essentials.yaml';
const essentials = readYaml(essFile);
check(schemas.essentials, essentials, essFile);
const looksLikeId = (ref) => typeof ref === 'string' && /^[a-z0-9]+(-[a-z0-9]+)+$/.test(ref);
let slotCount = 0;
for (const tier of essentials?.tiers ?? []) {
  for (const slot of tier?.slots ?? []) {
    slotCount++;
    const label = `${essFile}: ${tier.name} › ${slot?.item}`;
    if (slot?.item && !items[slot.item]) errors.push(`${label}: unknown item "${slot.item}"`);
    for (const ref of [slot?.pick, slot?.buy].flat()) {
      if (looksLikeId(ref) && !bottleIds.has(ref) && !bottleNames.has(ref.toLowerCase())) {
        warnings.push(`${label}: "${ref}" looks like a bar id but isn't in ${barFile}`);
      }
    }
  }
}

// ---- families ----
const famFile = 'data/families.yaml';
const families = readYaml(famFile);
check(schemas.families, families, famFile);
const famIds = new Set();
for (const f of families?.families ?? []) {
  if (famIds.has(f?.family)) errors.push(`${famFile}: duplicate family "${f.family}"`);
  famIds.add(f?.family);
  if (f?.anchor && !(f.variants ?? []).some((v) => v?.name === f.anchor)) {
    warnings.push(`${famFile}: ${f.family}: anchor "${f.anchor}" isn't one of its variants`);
  }
  for (const v of f?.variants ?? []) {
    if (!v?.needs) warnings.push(`${famFile}: ${f.family} › ${v?.name}: no "needs", so "can make" can't be worked out`);
    for (const id of [v?.needs ?? []].flat(2)) {
      if (!items[id]) errors.push(`${famFile}: ${f.family} › ${v?.name}: unknown item "${id}" in needs`);
    }
  }
}

for (const w of warnings) console.warn(`warning: ${w}`);
for (const e of errors) console.error(`error: ${e}`);
console.log(`Checked ${Object.keys(items).length} ingredients, ${bottleIds.size} bottles, ${files.length} cocktails, ${slotCount} essentials, ${famIds.size} families: ${errors.length} errors, ${warnings.length} warnings.`);
process.exit(errors.length ? 1 : 0);
