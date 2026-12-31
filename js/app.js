// Bartender: reads data/*.yaml in the browser and renders the Cocktails, Bar, Essentials and Families views.
// Recipe steps are generated here, client-side, from each recipe's method and the
// application of each ingredient (see schemas/cocktail.schema.json).

import { glassSvg } from './glass-icons.js';

const state = {
  kinds: {},
  items: {},
  bottles: [],
  byId: new Map(),
  cocktails: [],
  bySlug: new Map(),
  preps: {},
  tiers: [],
  families: [],
  problems: [],
};

// UI state survives navigating into a detail page and back.
const ui = { barQuery: '', drinkQuery: '', picks: new Set(), canMakeOnly: false, favoriteOnly: false, customOnly: false, photosOnly: new URLSearchParams(location.search).has('photos'), barCollapsed: loadCollapsed() };

/**
 * Only drinks with your own photo, shown as a gallery. It lives in the address (?photos) so a
 * link to the list of your photos can be shared; turning the filter on or off rewrites it.
 */
function setPhotosOnly(on) {
  ui.photosOnly = on;
  const url = new URL(location.href);
  if (on) url.searchParams.set('photos', '');
  else url.searchParams.delete('photos');
  history.replaceState(history.state, '', url.toString().replace('?photos=', '?photos').replace('&photos=', '&photos'));
}

// Which bar sections are collapsed is remembered on this device. Storage can be unavailable
// (private browsing), so every access is guarded and the page works without it.
function loadCollapsed() {
  try {
    return new Set(JSON.parse(localStorage.getItem('bar.collapsed') || '[]'));
  } catch {
    return new Set();
  }
}
function saveCollapsed() {
  try {
    localStorage.setItem('bar.collapsed', JSON.stringify([...ui.barCollapsed]));
  } catch {}
}

const app = document.getElementById('app');

/* ---------- vocabulary ---------- */

const GLASSES = {
  rocks: 'rocks glass',
  double_rocks: 'double rocks glass',
  coupe: 'coupe',
  nick_and_nora: 'Nick & Nora glass',
  martini: 'martini glass',
  highball: 'highball glass',
  collins: 'Collins glass',
  julep_cup: 'julep cup',
  mug: 'mug',
  flute: 'flute',
  wine: 'wine glass',
  tiki: 'tiki mug',
  other: 'glass',
};
const METHODS = {
  shake: 'Shaken',
  dry_shake: 'Dry shaken',
  reverse_dry_shake: 'Reverse dry shaken',
  stir: 'Stirred',
  throw: 'Thrown',
  build: 'Built',
  swizzle: 'Swizzled',
  blend: 'Blended',
  heat: 'Hot',
};
const FAMILIES = {
  sour: 'Sour',
  old_fashioned: 'Old fashioned',
  martini_manhattan: 'Martini / Manhattan',
  highball: 'Highball',
  julep_smash: 'Julep / smash',
  fizz_collins: 'Fizz / Collins',
  flip_nog: 'Flip / nog',
  tiki: 'Tiki',
  spritz: 'Spritz',
  toddy: 'Toddy',
  cobbler: 'Cobbler',
  punch: 'Punch',
  other: 'Other',
};
const ICE_LABEL = { none: 'None (served up)', large_cube: 'Large cube', cubes: 'Cubes', crushed: 'Crushed', pebble: 'Pebble', spear: 'Spear' };
const ICE_OVER = { large_cube: 'over a large ice cube', cubes: 'over fresh ice', crushed: 'over crushed ice', pebble: 'over pebble ice', spear: 'over an ice spear' };
const ICE_FILL = { large_cube: 'a large ice cube', cubes: 'ice', crushed: 'crushed ice', pebble: 'pebble ice', spear: 'an ice spear' };
const APPLICATIONS = new Set(['mix', 'muddle', 'smoke', 'rim', 'rinse', 'top', 'float', 'garnish']);
const NEEDS_AMOUNT = new Set(['mix', 'muddle', 'float']);
const SHAKEN = new Set(['shake', 'dry_shake', 'reverse_dry_shake']);
const IN_GLASS = new Set(['build', 'swizzle', 'heat']);

// Unit spellings accepted in amounts -> canonical singular. Plurals are applied for display.
const UNIT_FORMS = {
  oz: 'oz', ml: 'ml', cl: 'cl', tsp: 'tsp',
  dash: 'dash', dashes: 'dash', drop: 'drop', drops: 'drop',
  barspoon: 'barspoon', barspoons: 'barspoon', cube: 'cube', cubes: 'cube',
  sprig: 'sprig', sprigs: 'sprig', leaf: 'leaf', leaves: 'leaf',
  piece: 'piece', pieces: 'piece', wedge: 'wedge', wedges: 'wedge',
  wheel: 'wheel', wheels: 'wheel', twist: 'twist', twists: 'twist',
  slice: 'slice', slices: 'slice', pinch: 'pinch', pinches: 'pinch',
  spritz: 'spritz', spritzes: 'spritz',
};
const UNIT_PLURAL = {
  dash: 'dashes', drop: 'drops', barspoon: 'barspoons', cube: 'cubes', sprig: 'sprigs', leaf: 'leaves',
  piece: 'pieces', wedge: 'wedges', wheel: 'wheels', twist: 'twists', slice: 'slices', pinch: 'pinches', spritz: 'spritzes',
};
// Units that read as "a lime wheel" / "3 mint leaves" in a garnish line.
const COUNT_UNITS = new Set(['wheel', 'wedge', 'twist', 'slice', 'sprig', 'leaf', 'piece', 'cube']);

/* ---------- helpers ---------- */

const norm = (s) => String(s ?? '').trim().toLowerCase();
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = (s) => (s ? window.marked.parse(String(s), { breaks: true }) : '');
const problem = (msg) => state.problems.push(msg);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const humanize = (id) => String(id).replace(/_/g, ' ');
const withArticle = (w) => `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`;
const sentence = (s) => `${cap(s)}.`;
function joinAnd(parts) {
  if (parts.length <= 1) return parts[0] || '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * Fetch a data file. The cocktail list loads 100+ files at once, and GitHub Pages now and then
 * answers one with a passing 5xx (503) or the connection drops, so those are retried a few
 * times, a little later each time. A 404 or other 4xx is real and fails straight away.
 */
async function fetchText(url, tries = 3) {
  for (let n = 1; ; n++) {
    let res;
    try {
      res = await fetch(url, { cache: 'no-cache' });
    } catch (e) {
      if (n >= tries) throw e;
    }
    if (res?.ok) return res.text();
    if (res && (res.status < 500 || n >= tries)) throw new Error(`HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 400 * n));
  }
}

const safeUrl = (url) => (/^https?:\/\//i.test(String(url)) ? String(url) : null);

/** Parse "2 oz", "3/4 oz", "1 1/2 oz", "30 ml", "3 dashes", "1 wheel", or a bare count. */
function parseAmount(raw) {
  if (raw == null || raw === '') return null;
  const text = String(raw).trim();
  const m = text.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*([a-z]+)?$/i);
  if (!m) return { invalid: true, text };
  const num = m[1].replace(/\s+/, ' ');
  const value = num.split(' ').reduce((sum, part) => {
    const [a, b] = part.split('/').map(Number);
    return sum + (b ? a / b : a);
  }, 0);
  let unit = null;
  if (m[2]) {
    unit = UNIT_FORMS[m[2].toLowerCase()];
    if (!unit) return { invalid: true, text };
  }
  const unitText = unit ? (value > 1 ? UNIT_PLURAL[unit] || unit : unit) : '';
  return { value, num, unit, text: unitText ? `${num} ${unitText}` : num };
}

/* ---------- ingredient catalog ---------- */

const itemName = (id) => state.items[id]?.name ?? humanize(id);
const kindOf = (id) => state.items[id]?.kind;
const isShelf = (id) => !!state.kinds[kindOf(id)]?.shelf;
const defaultRole = (id) => state.items[id]?.role || state.kinds[kindOf(id)]?.role || null;

/** [id, parent, grandparent, ...] */
function lineage(id) {
  const out = [];
  for (let cur = id; cur && !out.includes(cur) && out.length < 12; cur = state.items[cur]?.parent) out.push(cur);
  return out;
}

/**
 * Does a bottle of `type` cover a recipe asking for `want`?
 * 'have'  = same item, or the bottle is a more specific kind of it (london_dry_gin for gin)
 * 'close' = same parent (bourbon for rye), or the bottle is the direct parent. Never for proprietary items.
 */
function matchBottle(type, want) {
  if (!type || !want) return null;
  if (lineage(type).includes(want)) return 'have';
  const t = state.items[type];
  const w = state.items[want];
  if (!t || !w || t.proprietary || w.proprietary) return null;
  if (w.parent && (t.parent === w.parent || type === w.parent)) return 'close';
  return null;
}

/** A bottle you have but keep put away. It doesn't count toward the drinks you can make. */
const isReserve = (b) => b.status === 'reserve';

/** Find a bar bottle by id, or by exact (case-insensitive) name. */
function resolveBottle(ref) {
  if (ref == null || ref === '') return null;
  return state.byId.get(String(ref)) || state.bottles.find((b) => norm(b.name) === norm(ref)) || null;
}

/* ---------- images ---------- */

/**
 * The usual colour of each ingredient in the bottle, as [hue, saturation %, lightness %].
 * An ingredient without an entry takes its parent's (islay_scotch -> scotch), then its kind's.
 */
const CLEAR = [205, 18, 82];
const LIQUID_COLORS = {
  // whiskey: amber to copper; Scotch more golden
  whiskey: [30, 75, 38], bourbon: [26, 80, 36], rye_whiskey: [20, 75, 35], tennessee_whiskey: [28, 75, 36],
  scotch: [38, 75, 42], islay_scotch: [45, 65, 54], irish_whiskey: [40, 72, 46], japanese_whisky: [36, 70, 44],
  canadian_whisky: [34, 70, 44],
  // clear spirits
  gin: CLEAR, vodka: CLEAR, genever: [45, 30, 76], old_tom_gin: [45, 35, 78], aquavit: [48, 35, 78],
  white_rum: CLEAR, rhum_agricole: CLEAR, cachaca: CLEAR, pisco: CLEAR, agave_spirit: CLEAR, blanco_tequila: CLEAR, mezcal: CLEAR,
  // rum
  rum: [30, 75, 36], aged_rum: [30, 80, 38], dark_rum: [18, 70, 18], jamaican_rum: [30, 70, 36], demerara_rum: [22, 75, 24], overproof_rum: [32, 70, 40],
  // aged agave and brandy
  tequila: [45, 70, 56], reposado_tequila: [45, 70, 56], anejo_tequila: [32, 75, 42],
  brandy: [20, 75, 30], cognac: [20, 75, 30], armagnac: [18, 70, 27], apple_brandy: [30, 70, 40],
  anise_spirit: [52, 70, 55], absinthe: [95, 55, 42],
  // liqueurs
  orange_liqueur: CLEAR, dry_curacao: [30, 80, 45], maraschino_liqueur: CLEAR, elderflower_liqueur: [50, 60, 72],
  coffee_liqueur: [20, 40, 9], amaretto: [25, 75, 32], creme_de_cassis: [320, 55, 20], creme_de_cacao: [25, 45, 25],
  creme_de_menthe: [140, 60, 38], creme_de_violette: [270, 45, 45], falernum: [45, 40, 72], allspice_dram: [10, 70, 22],
  green_chartreuse: [85, 60, 42], yellow_chartreuse: [52, 85, 55], benedictine: [32, 80, 38], drambuie: [36, 85, 42],
  sloe_gin: [345, 65, 26], strega: [50, 90, 55], cherry_liqueur: [350, 70, 22], raspberry_liqueur: [335, 65, 22],
  // amari and aperitivi
  bitter_aperitivo: [355, 80, 40], light_aperitivo: [18, 95, 52], gentian_liqueur: [50, 70, 65],
  amaro: [20, 60, 18], amaro_nonino: [26, 75, 36], fernet: [30, 30, 11], amer_picon: [22, 70, 30],
  // fortified wine
  vermouth: [8, 65, 24], sweet_vermouth: [8, 65, 24], dry_vermouth: [55, 40, 78], blanc_vermouth: [50, 35, 82],
  quinquina: [48, 70, 65], sherry: [35, 70, 45], fino_sherry: [52, 55, 72], amontillado_sherry: [35, 75, 42],
  oloroso_sherry: [22, 70, 30], pedro_ximenez_sherry: [15, 60, 14], port: [350, 65, 22], tawny_port: [18, 65, 34],
  sparkling_wine: [55, 60, 75], red_wine: [350, 60, 24],
  // bitters
  aromatic_bitters: [10, 60, 20], creole_bitters: [355, 75, 38], orange_bitters: [25, 75, 40], black_walnut_bitters: [25, 45, 14],
};
const KIND_COLORS = {
  spirit: CLEAR, liqueur: [35, 70, 45], amaro: [15, 60, 20], fortified: [30, 60, 35], bitters: [15, 55, 20], wine: [350, 60, 24],
};

function liquidColor(type) {
  for (const id of lineage(type)) if (LIQUID_COLORS[id]) return LIQUID_COLORS[id];
  return KIND_COLORS[kindOf(type)] || [30, 30, 45];
}

/** A generated bottle silhouette, coloured like what's usually in it, used when there's no photo. */
function placeholderImage(type) {
  const [h, s, l] = liquidColor(type);
  const hsl = (dl, ds = 0) => `hsl(${h} ${Math.max(0, Math.min(100, s + ds))}% ${Math.max(4, Math.min(94, l + dl))}%)`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 200">
    <defs><linearGradient id="g" x1="0" x2="1">
      <stop offset="0" stop-color="${hsl(-14)}"/><stop offset=".42" stop-color="${hsl(7, 5)}"/><stop offset="1" stop-color="${hsl(-18)}"/>
    </linearGradient></defs>
    <path d="M50 8h20v10h-2v34c0 10 22 20 22 44v92a6 6 0 0 1-6 6H36a6 6 0 0 1-6-6V96c0-24 22-34 22-44V18h-2z" fill="url(#g)" stroke="#00000040"/>
    <rect x="49" y="5" width="22" height="15" rx="2" fill="#2b231d"/>
    <rect x="38" y="100" width="5" height="84" rx="2.5" fill="#fff" opacity=".16"/>
    <rect x="36" y="112" width="48" height="40" rx="3" fill="hsl(40 30% 90%)" opacity=".9"/>
    <rect x="42" y="128" width="36" height="4" rx="1" fill="${hsl(-10)}"/>
  </svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

/**
 * Bottle photo. With `small`, local photos use the cropped display copy in images/bottles/sm/
 * (made by scripts/sync-images.ps1); if that copy is missing, the original loads instead.
 */
function bottleImg(b, { small = false } = {}) {
  if (!b.image) return `<img src="${placeholderImage(b.type)}" alt="${esc(b.name)}" data-type="${esc(b.type)}">`;
  const m = small && /^images\/bottles\/([^/]+)$/.exec(b.image);
  const src = m ? `images/bottles/sm/${m[1]}` : b.image;
  const full = m ? ` data-full="${esc(b.image)}"` : '';
  return `<img src="${esc(src)}"${full} alt="${esc(b.name)}" loading="lazy" decoding="async" data-type="${esc(b.type)}">`;
}

// A missing small copy falls back to the original; a wrong path falls back to the placeholder.
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (img.tagName === 'IMG' && img.dataset.full) {
      img.src = img.dataset.full;
      delete img.dataset.full;
      return;
    }
    if (img.tagName === 'IMG' && img.dataset.type != null && !img.dataset.failed) {
      img.dataset.failed = '1';
      img.src = placeholderImage(img.dataset.type);
    }
  },
  true,
);

/* ---------- loading ---------- */

async function loadIngredients() {
  const doc = window.jsyaml.load(await fetchText('data/ingredients.yaml')) || {};
  state.kinds = doc.kinds || {};
  state.items = doc.items || {};
  for (const [id, it] of Object.entries(state.items)) {
    if (!it || !it.name) problem(`ingredients.yaml: "${id}" needs a name.`);
    else if (!state.kinds[it.kind]) problem(`ingredients.yaml: "${id}" has unknown kind "${it.kind}".`);
    if (it?.parent && !state.items[it.parent]) problem(`ingredients.yaml: "${id}" has unknown parent "${it.parent}".`);
  }
}

/** House-made ingredients (syrups, batters, infusions), keyed by ingredient id. */
async function loadPreparations() {
  const doc = window.jsyaml.load(await fetchText('data/preparations.yaml')) || {};
  const strs = (v) => (Array.isArray(v) ? v : v != null ? [v] : []).map(String);
  state.preps = {};
  for (const [id, p] of Object.entries(doc.preparations || {})) {
    if (!state.items[id]) problem(`preparations.yaml: "${id}" isn't in ingredients.yaml.`);
    state.preps[id] = {
      makes: p?.makes ? String(p.makes) : '',
      ingredients: strs(p?.ingredients),
      steps: strs(p?.steps),
      keeps: p?.keeps ? String(p.keeps) : '',
      note: p?.note ? String(p.note) : '',
    };
  }
}

async function loadBar() {
  const doc = window.jsyaml.load(await fetchText('data/bar.yaml')) || {};
  const list = Array.isArray(doc) ? doc : doc.bottles || [];
  list.forEach((b, i) => {
    if (!b || !b.id || !b.name || !b.type) {
      problem(`bar.yaml: bottle #${i + 1} needs at least an id, name, and type.`);
      return;
    }
    b.id = String(b.id);
    b.type = String(b.type);
    if (state.byId.has(b.id)) return problem(`bar.yaml: duplicate bottle id "${b.id}".`);
    if (!state.items[b.type]) problem(`bar.yaml: "${b.id}" has type "${b.type}", which isn't in ingredients.yaml.`);
    state.bottles.push(b);
    state.byId.set(b.id, b);
  });
  state.bottles.sort((a, b) => itemName(a.type).localeCompare(itemName(b.type)) || a.name.localeCompare(b.name));
}

/** "Modern" → "modern": a version's id in links (#/cocktails/la-louisiane/modern). */
const versionId = (label) => norm(label).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'version';

/**
 * One cocktail file. A file with `variations:` holds several versions of the drink; each is parsed
 * as a full recipe that inherits the main one's fields (except its source) and overrides what differs.
 * The main recipe is returned, with every version (itself first) in `versions`.
 */
function parseCocktail(file, text) {
  const doc = window.jsyaml.load(text);
  if (!doc || typeof doc !== 'object') throw new Error('file is empty or not a YAML mapping');
  const slug = file.replace(/\.ya?ml$/i, '');
  const base = parseVersion(file, slug, doc);
  base.label = doc.version ? String(doc.version) : 'Original';
  base.versionId = versionId(base.label);
  base.versions = [base];
  // Your own photo (images/cocktails/...) belongs to the version you made, so variations don't inherit it.
  base.photo = doc.photo ? String(doc.photo) : '';
  const { variations, version, source, photo, ...inherited } = doc;
  (Array.isArray(variations) ? variations : []).forEach((v, n) => {
    if (!v || typeof v !== 'object' || !v.name) return problem(`${file}: variation ${n + 1} needs a name.`);
    const c = parseVersion(`${file} (${v.name})`, slug, { ...inherited, ...v, name: doc.name });
    c.label = String(v.name);
    c.versionId = versionId(c.label);
    c.photo = v.photo ? String(v.photo) : '';
    if (base.versions.some((x) => x.versionId === c.versionId)) return problem(`${file}: two versions are called "${c.label}".`);
    base.versions.push(c);
  });
  // The first version with a photo: the gallery card shows it and opens that version.
  base.photoVersion = base.versions.find((v) => v.photo) || null;
  return base;
}

function parseVersion(file, slug, doc) {
  for (const key of ['name', 'method', 'glass']) if (!doc[key]) problem(`${file}: missing "${key}".`);
  if (doc.method && !METHODS[doc.method]) problem(`${file}: unknown method "${doc.method}".`);
  if (doc.glass && !GLASSES[doc.glass]) problem(`${file}: unknown glass "${doc.glass}".`);
  if (doc.ice && !ICE_LABEL[doc.ice]) problem(`${file}: unknown ice "${doc.ice}".`);
  if (!Array.isArray(doc.ingredients) || !doc.ingredients.length) problem(`${file}: needs at least one ingredient.`);

  const ingredients = (Array.isArray(doc.ingredients) ? doc.ingredients : []).map((raw, n) => {
    const ing = raw && typeof raw === 'object' ? raw : { item: raw };
    const item = String(ing.item ?? '');
    const label = `${file}: ingredient ${n + 1}${item ? ` (${item})` : ''}`;
    if (!item) problem(`${label} needs an "item".`);
    const alternatives = (Array.isArray(ing.alternatives) ? ing.alternatives : ing.alternatives ? [ing.alternatives] : []).map(String);
    for (const id of [item, ...alternatives]) if (id && !state.items[id]) problem(`${label}: "${id}" isn't in ingredients.yaml.`);

    const application = ing.application || 'mix';
    if (!APPLICATIONS.has(application)) problem(`${label}: unknown application "${application}".`);
    const amount = parseAmount(ing.amount);
    if (amount?.invalid) problem(`${label}: can't read amount "${amount.text}" (try "3/4 oz", "1 barspoon", "2 dashes").`);
    if (!amount && NEEDS_AMOUNT.has(application)) problem(`${label}: "${application}" needs an amount.`);

    const bottleRef = ing.bottle != null ? String(ing.bottle) : null;
    if (bottleRef && !resolveBottle(bottleRef) && /^[a-z0-9]+(-[a-z0-9]+)+$/.test(bottleRef)) {
      problem(`${label}: bottle "${bottleRef}" looks like a bar id but isn't in bar.yaml (shown as plain text).`);
    }
    return {
      item,
      name: itemName(item),
      alternatives,
      application,
      amount: amount?.invalid ? null : amount,
      role: ing.role || defaultRole(item),
      bottleRef,
      prep: ing.prep ? String(ing.prep) : '',
      optional: !!ing.optional,
    };
  });

  const method = String(doc.method || '');
  const ice = ICE_LABEL[doc.ice] ? doc.ice : 'none';
  const hasMuddle = ingredients.some((i) => i.application === 'muddle');
  const strain =
    doc.strain ||
    (SHAKEN.has(method) ? (ice === 'none' || hasMuddle ? 'double' : 'single') : ['stir', 'throw'].includes(method) ? 'single' : 'none');
  const chilledGlass = doc.chilled_glass ?? (ice === 'none' && !IN_GLASS.has(method) && method !== 'blend');

  return {
    slug,
    file,
    name: doc.name ? String(doc.name) : slug,
    description: doc.description ? String(doc.description) : '',
    custom: doc.custom === true,
    favorite: doc.favorite === true,
    tint: TINTS.has(doc.tint) ? doc.tint : '',
    banner: BANNERS[doc.banner] ? doc.banner : '',
    basedOn: doc.based_on ? String(doc.based_on) : '',
    inspiredBy: doc.inspired_by ? String(doc.inspired_by) : '',
    family: doc.family ? String(doc.family) : '',
    method,
    glass: String(doc.glass || 'other'),
    ice,
    strain,
    chilledGlass,
    technique: doc.technique ? String(doc.technique) : '',
    notes: doc.notes ? String(doc.notes) : '',
    source: parseSource(doc.source),
    tags: Array.isArray(doc.tags) ? doc.tags.map(String) : doc.tags ? [String(doc.tags)] : [],
    ingredients,
  };
}

/**
 * A recipe's source, as { name, by, url, note }. The YAML can give one line of text, a bare link,
 * or that object. Links must be http(s).
 */
function parseSource(s) {
  if (!s) return null;
  const isUrl = (u) => /^https?:\/\/\S+$/i.test(u);
  const str = (v) => (v == null ? '' : String(v).trim());
  if (typeof s !== 'object') {
    const t = str(s);
    return isUrl(t) ? { name: '', by: '', url: t, note: '' } : t ? { name: t, by: '', url: '', note: '' } : null;
  }
  const out = { name: str(s.name), by: str(s.by), brand: str(s.brand), url: isUrl(str(s.url)) ? str(s.url) : '', note: str(s.note) };
  return out.name || out.by || out.brand || out.url || out.note ? out : null;
}

/** A short label for a link with no name: "YouTube", "Difford's Guide", else the site's host. */
const SITE_NAMES = { 'youtube.com': 'YouTube', 'youtu.be': 'YouTube', 'diffordsguide.com': 'Difford’s Guide', 'punchdrink.com': 'PUNCH', 'liquor.com': 'Liquor.com', 'chefsteps.com': 'ChefSteps' };
function siteName(url) {
  try {
    const host = new URL(url).hostname.replace(/^(www|m)\./, '');
    return SITE_NAMES[host] || host;
  } catch {
    return url;
  }
}

const VIDEO_SITES = new Set(['YouTube']);

/**
 * A source, shortened to one credit plus a muted descriptor:
 *   video     → "Anders Erickson · YouTube" (the creator links to the video; its title is the tooltip)
 *   brand     → "Mr Black · house recipe"
 *   page      → "Difford's Guide · <by>"
 *   plain text → "Harry Craddock · The Savoy Cocktail Book, 1930" (split at the first comma)
 */
function sourceParts(src) {
  const site = src.url ? siteName(src.url) : '';
  if (src.brand) return { main: src.brand, desc: 'house recipe', tip: src.name };
  if (VIDEO_SITES.has(site)) return { main: src.by || src.name || site, desc: site, tip: src.by ? src.name : '' };
  if (src.url) return { main: src.name || site, desc: src.by };
  if (src.by) return { main: src.by, desc: src.name };
  const [main, ...rest] = src.name.split(/,\s*/);
  return { main, desc: rest.join(', ') };
}

/** The "Source" footer at the very bottom of a recipe card. */
function sourceFooter(src) {
  if (!src) return '';
  const { main, desc, tip } = sourceParts(src);
  const credit = main && src.url
    ? `<a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer"${tip ? ` title="${esc(tip)}"` : ''}>${esc(main)}<span class="ext" aria-hidden="true"> ↗</span></a>`
    : esc(main || '');
  const line = credit ? `${credit}${desc ? ` <span class="src-desc">· ${esc(desc)}</span>` : ''}` : '';
  return `<footer class="sheet-source"><span class="src-label">Source</span>${line ? `<p class="src-line">${line}</p>` : ''}${src.note ? `<p class="src-note">${esc(src.note)}</p>` : ''}</footer>`;
}

async function loadCocktails() {
  const files = JSON.parse(await fetchText('data/cocktails/index.json'));
  const results = await Promise.allSettled(
    files.map((f) => fetchText(`data/cocktails/${encodeURIComponent(f)}`).then((t) => parseCocktail(f, t))),
  );
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      state.cocktails.push(r.value);
      state.bySlug.set(r.value.slug, r.value);
    } else {
      problem(`${files[i]}: ${r.reason?.message || r.reason}`);
    }
  });
  state.cocktails.sort((a, b) => a.name.localeCompare(b.name));
}

async function loadEssentials() {
  const doc = window.jsyaml.load(await fetchText('data/essentials.yaml')) || {};
  const asList = (v) => (Array.isArray(v) ? v : v != null ? [v] : []).map(String);
  state.tiers = (Array.isArray(doc.tiers) ? doc.tiers : []).map((t, n) => ({
    name: t?.name ? String(t.name) : `Tier ${n + 1}`,
    slots: (Array.isArray(t?.slots) ? t.slots : []).map((s) => {
      const item = String(s?.item ?? '');
      if (!state.items[item]) problem(`essentials.yaml: "${item}" isn't in ingredients.yaml.`);
      return { item, pick: asList(s?.pick), buy: asList(s?.buy), why: s?.why ? String(s.why) : '' };
    }),
  }));
}

async function loadFamilies() {
  const doc = window.jsyaml.load(await fetchText('data/families.yaml')) || {};
  const strs = (v) => (Array.isArray(v) ? v : v != null ? [v] : []).map(String);
  state.families = (Array.isArray(doc.families) ? doc.families : []).map((f, n) => {
    const variants = (Array.isArray(f?.variants) ? f.variants : []).map((v) => ({
      name: String(v?.name ?? ''),
      base: strs(v?.base),
      ingredients: strs(v?.ingredients),
      // Each need is a list of ingredient ids, any one of which will do.
      needs: (Array.isArray(v?.needs) ? v.needs : []).map(strs).filter((alts) => alts.length),
      swap: v?.swap ? String(v.swap) : '',
    }));
    for (const v of variants) {
      for (const id of v.needs.flat()) if (!state.items[id]) problem(`families.yaml: ${v.name}: "${id}" isn't in ingredients.yaml.`);
    }
    const anchor = f?.anchor ? String(f.anchor) : variants[0]?.name || '';
    return { id: String(f?.family ?? `family_${n + 1}`), name: f?.name ? String(f.name) : anchor, glass: f?.glass ? String(f.glass) : '', garnish: [f?.garnish ?? []].flat().map(String), template: String(f?.template ?? ''), anchor, variants };
  });
}

/** For each shelf ingredient in each cocktail, work out whether your bar covers it. */
function analyze() {
  for (const base of state.cocktails) {
    base.versions.forEach(analyzeVersion);
    // A drink with versions counts as the best one you can make: ready beats a swap beats missing
    // bottles (fewest first), and ties go to the earlier version. Its card, the filters and the
    // families use that; each version keeps its own result in `own` for the version switch.
    const rank = (v) => (v.own.ready ? 0 : v.own.readyWithSwaps ? 1 : 2) * 100 + v.own.missing.length;
    base.best = base.versions.reduce((a, v) => (rank(v) < rank(a) ? v : a));
    Object.assign(base, base.best.own);
    // Search, ingredient filters and bottle pages look at every version's ingredients.
    base.allIngs = base.versions.flatMap((v) => v.ingredients);
    base.allShelf = base.allIngs.filter((i) => i.shelf);
  }
}

function analyzeVersion(c) {
  for (const ing of c.ingredients) {
    ing.recBottle = resolveBottle(ing.bottleRef);
    ing.shelf = isShelf(ing.item);
    ing.have = [];
    ing.close = [];
    ing.reserve = [];
    if (!ing.shelf) {
      ing.status = null;
      continue;
    }
    if (ing.recBottle) ing.have.push(ing.recBottle);
    for (const b of state.bottles) {
      if (b === ing.recBottle) continue;
      const results = [ing.item, ...ing.alternatives].map((want) => matchBottle(b.type, want));
      if (results.includes('have')) ing.have.push(b);
      else if (results.includes('close')) ing.close.push(b);
    }
    // Bottles in reserve are put away: they don't make a drink ready, but are kept to say so.
    ing.reserve = [...ing.have, ...ing.close].filter(isReserve);
    ing.have = ing.have.filter((b) => !isReserve(b));
    ing.close = ing.close.filter((b) => !isReserve(b));
    ing.status = ing.have.length ? 'have' : ing.close.length ? 'close' : 'need';
  }
  const shelfIngs = c.ingredients.filter((i) => i.shelf);
  const required = shelfIngs.filter((i) => !i.optional);
  const missing = required.filter((i) => i.status === 'need');
  const swaps = required.filter((i) => i.status === 'close');
  c.own = { shelfIngs, missing, swaps, ready: !missing.length && !swaps.length, readyWithSwaps: !missing.length };
  Object.assign(c, c.own);
}

function cocktailsForBottle(b) {
  return state.cocktails
    .map((c) => {
      const featured = c.allIngs.some((i) => i.recBottle === b);
      const uses = c.allShelf.some((i) => i.have.includes(b) || i.close.includes(b) || i.reserve.includes(b));
      return featured || uses ? { c, featured } : null;
    })
    .filter(Boolean)
    .sort(
      (x, y) =>
        y.featured - x.featured ||
        x.c.missing.length - y.c.missing.length ||
        x.c.swaps.length - y.c.swaps.length ||
        x.c.name.localeCompare(y.c.name),
    );
}

/* ---------- step generation ---------- */

function ingPhrase(i) {
  const alts = i.alternatives.map(itemName);
  return `${i.name}${alts.length ? ` (or ${alts.join(' or ')})` : ''}${i.optional ? ' (optional)' : ''}`;
}

function garnishPhrase(i) {
  const a = i.amount;
  let s = i.name;
  if (a?.unit && COUNT_UNITS.has(a.unit)) {
    s = a.value > 1 ? `${a.num} ${i.name} ${UNIT_PLURAL[a.unit]}` : withArticle(`${i.name} ${a.unit}`);
  } else if (a && !a.unit && a.value > 1) {
    s = `${i.name} (${a.num})`;
  }
  return `${s}${i.prep ? `, ${i.prep}` : ''}${i.optional ? ' (optional)' : ''}`;
}

/** Turn a recipe's structure into numbered steps (plain text). */
function generateSteps(c) {
  const of = (application) => c.ingredients.filter((i) => i.application === application);
  const [smoke, rim, rinse, muddle, mix, top, float, garnish] = ['smoke', 'rim', 'rinse', 'muddle', 'mix', 'top', 'float', 'garnish'].map(of);
  const names = (list) => joinAnd(list.map(ingPhrase));
  const steps = [];

  const glass = GLASSES[c.glass] || 'glass';
  let glassNamed = false;
  const theGlass = () => {
    const s = glassNamed ? `the ${glass}` : withArticle(glass);
    glassNamed = true;
    return s;
  };

  const inGlass = IN_GLASS.has(c.method);
  const vessel = c.method === 'blend' ? 'blender' : SHAKEN.has(c.method) ? 'shaker' : 'mixing glass';
  let vesselNamed = false;
  const theVessel = () => {
    if (inGlass) return theGlass();
    const s = vesselNamed ? `the ${vessel}` : withArticle(vessel);
    vesselNamed = true;
    return s;
  };

  // 1. Prepare the glass.
  const prep = [];
  if (c.chilledGlass) prep.push(`chill ${theGlass()}`);
  if (smoke.length) {
    prep.push(
      `smoke ${glassNamed ? 'it' : theGlass()}: torch the end of ${names(smoke)} until it smolders and turn the glass upside down over it to trap the smoke, leaving it there until you pour`,
    );
  }
  if (rim.length) prep.push(`rim ${glassNamed ? 'it' : theGlass()} with ${joinAnd(rim.map(garnishPhrase))}`);
  if (rinse.length) prep.push(`rinse ${glassNamed ? 'it' : theGlass()} with ${names(rinse)} and pour out the excess`);
  if (prep.length) steps.push(sentence(prep.join(', then ')));

  // 2. Muddle.
  if (muddle.length) steps.push(sentence(`muddle ${names(muddle)} in ${theVessel()}`));

  // 3. Mix, using the method.
  const L = names(mix);
  if (!mix.length) {
    if (!inGlass && c.method !== 'blend') {
      steps.push(sentence(`fill ${theVessel()} with ice and ${SHAKEN.has(c.method) ? 'shake' : 'stir'} until well chilled`));
    }
  } else {
    switch (c.method) {
      case 'shake':
        steps.push(sentence(`add ${L} to ${theVessel()}, fill with ice, and shake hard until well chilled, about 10–15 seconds`));
        break;
      case 'dry_shake':
        steps.push(sentence(`add ${L} to ${theVessel()} and shake without ice for about 10 seconds to emulsify`));
        steps.push('Add ice and shake again until well chilled.');
        break;
      case 'reverse_dry_shake':
        steps.push(sentence(`add ${L} to ${theVessel()}, fill with ice, and shake until well chilled`));
        steps.push('Strain out the ice, pour the drink back into the shaker, and shake again without ice to build foam.');
        break;
      case 'stir':
        steps.push(sentence(`add ${L} to ${theVessel()}, fill with ice, and stir until well chilled, about 20–30 seconds`));
        break;
      case 'throw':
        steps.push(sentence(`add ${L} to a tin with ice and pour it back and forth into a second tin 6–8 times until chilled`));
        break;
      case 'blend':
        steps.push(sentence(`add ${L} to ${theVessel()} with about a cup of ice and blend until smooth`));
        break;
      case 'build': {
        const g = theVessel();
        steps.push(sentence(c.ice !== 'none' ? `fill ${g} with ${ICE_FILL[c.ice] || 'ice'}, then add ${L}` : `pour ${L} into ${g}`));
        if (!top.length) steps.push('Stir briefly to combine.');
        break;
      }
      case 'swizzle':
        steps.push(sentence(`add ${L} to ${theVessel()}, fill with crushed ice, and swizzle until the glass frosts`));
        break;
      case 'heat':
        steps.push(sentence(`warm ${theVessel()} with hot water and pour it out, then add ${L}`));
        break;
      default:
        steps.push(sentence(`combine ${L}`));
    }
  }

  // 4. Strain or pour into the serving glass.
  if (!inGlass) {
    const g = theGlass();
    const over = ICE_OVER[c.ice] ? ` ${ICE_OVER[c.ice]}` : '';
    if (c.method === 'blend') steps.push(sentence(`pour into ${g}`));
    else if (c.strain === 'none') steps.push(sentence(`pour everything, ice and all, into ${g}`));
    else steps.push(sentence(`${c.strain === 'double' ? 'double strain' : 'strain'} into ${g}${over}`));
  }

  // 5. Top, float, garnish.
  if (top.length) steps.push(sentence(`top with ${names(top)}${c.method === 'build' ? ' and stir gently once' : ''}`));
  if (float.length) steps.push(sentence(`slowly pour ${names(float)} over the back of a barspoon so it floats on top`));
  if (garnish.length) steps.push(sentence(`garnish with ${joinAnd(garnish.map(garnishPhrase))}`));

  return steps;
}

/* ---------- shared pieces ---------- */

function readiness(c) {
  if (c.ready) return { cls: 'ok', text: 'Ready to make' };
  if (c.readyWithSwaps) return { cls: 'swap', text: `Ready with a swap for ${joinAnd(c.swaps.map((i) => i.name))}` };
  // "Need rye whiskey (Rittenhouse in reserve)" when the only bottle you have is put away.
  const need = (i) => (i.reserve.length ? `${i.name} (${joinAnd(i.reserve.map((b) => b.short || b.name))} in reserve)` : i.name);
  return { cls: 'need', text: `Need ${joinAnd(c.missing.map(need))}` };
}

/**
 * Compact list card: the name, plus one line with the drink's spirits.
 * Cards you can't make (even with a swap) are dimmed but still open the recipe.
 */
const TINTS = new Set(['red', 'blue', 'green', 'purple', 'amber']);

/** A waving U.S. flag along the bottom of a recipe card (banner: us_flag). The flag image is cut
 *  into thin vertical strips, each set a step further along a wave, so it reads as a rippled flag. It doesn't move. */
const FLAG_STRIPS = 90;
const flagBanner = () =>
  `<div class="sheet-banner flag-wave" style="--n:${FLAG_STRIPS}" aria-hidden="true">${Array.from({ length: FLAG_STRIPS }, (_, i) => `<span style="--i:${i}"></span>`).join('')}</div>`;

/** Artwork along the bottom of a recipe card, by the recipe's `banner:` value.
 *  zigzag_floor: a black-and-white chevron floor in perspective, as in a certain red room. */
const BANNERS = {
  us_flag: flagBanner,
  zigzag_floor: () => '<div class="sheet-banner zigzag-floor" aria-hidden="true"><div></div></div>',
};

function cocktailCard(c, { featured = false, photo = false } = {}) {
  const r = readiness(c);
  const unavailable = r.cls === 'need';
  const spirits = c.shelfIngs
    .filter((i) => !i.optional)
    .map((i) => `<span class="${i.status}">${esc(cap(i.name))}</span>`)
    .join(' · ');
  const pv = photo ? c.photoVersion : null;
  const pic = pv ? `<img class="dc-photo" src="${esc(pv.photo)}" alt="" loading="lazy">` : '';
  const ver = pv && c.versions.length > 1 ? `/${encodeURIComponent(pv.versionId)}` : '';
  return `
    <a class="drink-card vintage${pic ? ' with-photo' : ''}${c.tint ? ` tint-${c.tint}` : ''}${c.favorite ? ' favorite' : ''}${unavailable && !pic ? ' unavailable' : ''}" href="#/cocktails/${encodeURIComponent(c.slug)}${ver}" title="${esc(r.text)}">
      ${pic}
      <h3 class="drink-name">${esc(c.name)}${featured ? ' <span class="star" title="Your pick">★</span>' : ''}${c.custom ? ' <span class="custom-tag">Custom</span>' : ''}${c.versions.length > 1 ? ` <span class="ver-count">${c.versions.length} versions</span>` : ''}</h3>
      <p class="dc-line">
        <span class="sr-only">${esc(r.text)}.</span>
        <span class="dc-spirits">${spirits || esc(r.text)}</span>
      </p>
    </a>`;
}

const emptyState = (msg) => `<p class="empty">${msg}</p>`;

/* ---------- Bar view ---------- */

/** The generic style a bottle belongs to: one-of-a-kind products (Dark Lord) show their parent category. */
function genericType(type) {
  let id = type;
  while (state.items[id]?.proprietary && state.items[id].parent) id = state.items[id].parent;
  return id;
}

/** A bottle you have but keep put away (status: reserve) is labelled so on its card and page. */
const reservePill = (b) =>
  isReserve(b) ? '<span class="pill reserve" title="Put away, so it doesn’t count toward drinks you can make">Reserve</span>' : '';

function bottleCard(b) {
  const n = cocktailsForBottle(b).length;
  return `
    <a class="card bottle-card" href="#/bar/${encodeURIComponent(b.id)}" title="${esc(b.name)}">
      <div class="bottle-img">${bottleImg(b, { small: true })}</div>
      <div class="card-body">
        <span class="pills"><span class="pill">${esc(itemName(genericType(b.type)))}</span>${reservePill(b)}</span>
        <h3>${esc(b.name)}</h3>
        <p class="muted small">${b.distillery ? esc(b.distillery) : '&nbsp;'}</p>
        <p class="small subtle">${plural(n, 'cocktail')}</p>
      </div>
    </a>`;
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
const byName = (a, b) => collator.compare(a.name, b.name);

/**
 * A bottle's place in the spirit taxonomy, root first: Whiskey › Scotch whisky › Single malt Scotch.
 * One-of-a-kind products (Dark Lord) file under their nearest generic category.
 */
function taxonomyPath(type) {
  const ids = lineage(type).reverse();
  while (ids.length > 1 && state.items[ids[ids.length - 1]]?.proprietary) ids.pop();
  return ids.map(itemName);
}

/**
 * Spirits in taxonomy order: each level alphabetical, a category's own bottles before its
 * sub-categories, then bottles alphabetical within a category.
 */
function byTaxonomy(a, b) {
  const pa = taxonomyPath(a.type);
  const pb = taxonomyPath(b.type);
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const c = collator.compare(pa[i], pb[i]);
    if (c) return c;
  }
  return pa.length - pb.length || byName(a, b);
}

function renderBarList() {
  app.innerHTML = `
    <section class="view">
      <h1 class="sr-only">My Bar</h1>
      <div class="searchbar">
        <label class="search-wrap">
          ${ICON_SEARCH}
          <input class="search" id="bar-q" type="search" placeholder="Search your bar…" aria-label="Search bottles by name, maker, type or notes" value="${esc(ui.barQuery)}">
        </label>
      </div>
      <div id="bar-list"></div>
    </section>`;

  const list = document.getElementById('bar-list');
  const draw = () => {
    const tokens = norm(ui.barQuery).split(/\s+/).filter(Boolean);
    const shown = state.bottles.filter((b) => {
      const hay = norm([b.name, b.distillery, b.origin, b.notes, b.status, ...lineage(b.type).map(itemName)].join(' '));
      return tokens.every((t) => hay.includes(t));
    });
    if (!shown.length) {
      list.innerHTML = emptyState(state.bottles.length ? 'No bottles match that filter.' : 'Your bar is empty. Add bottles to <code>data/bar.yaml</code>.');
      return;
    }
    const groups = [...Object.keys(state.kinds), null]
      .map((k) => ({ k, bottles: shown.filter((b) => (k ? kindOf(b.type) === k : !state.kinds[kindOf(b.type)])).sort(k === 'spirit' ? byTaxonomy : byName) }))
      .filter((g) => g.bottles.length);
    // Sections stay as you left them; while searching, every section with a match opens.
    list.innerHTML = groups
      .map((g) => {
        const key = g.k || 'other';
        const open = tokens.length || !ui.barCollapsed.has(key);
        return `
          <details class="kind-group" data-kind="${esc(key)}"${open ? ' open' : ''}>
            <summary><h2 class="drink-name">${esc(g.k ? state.kinds[g.k].name : 'Other')}</h2><span class="kg-count">${g.bottles.length}</span></summary>
            <div class="grid bottles">${g.bottles.map(bottleCard).join('')}</div>
          </details>`;
      })
      .join('');
  };
  // "toggle" doesn't bubble, so listen in the capture phase.
  list.addEventListener(
    'toggle',
    (e) => {
      if (ui.barQuery.trim() || !e.target.matches?.('.kind-group')) return;
      const key = e.target.dataset.kind;
      e.target.open ? ui.barCollapsed.delete(key) : ui.barCollapsed.add(key);
      saveCollapsed();
    },
    true,
  );
  document.getElementById('bar-q').addEventListener('input', (e) => {
    ui.barQuery = e.target.value;
    draw();
  });
  draw();
}

function ratingLinks(b) {
  const links = [];
  for (const [label, url] of Object.entries(b.links || {})) {
    const u = safeUrl(url);
    if (u) links.push({ label, url: u, own: true });
  }
  const siteSearch = (site) => `https://www.google.com/search?q=${encodeURIComponent(`site:${site} "${b.name}"`)}`;
  links.push({ label: 'Find on Distiller', url: siteSearch('distiller.com') });
  if (lineage(b.type).includes('whiskey')) links.push({ label: 'Find on Whiskybase', url: siteSearch('whiskybase.com') });
  links.push({
    label: 'Search reviews',
    url: `https://www.google.com/search?q=${encodeURIComponent(`${b.name} review`)}`,
  });
  return links;
}

function renderBottle(id) {
  const b = state.byId.get(id);
  if (!b) return renderNotFound('#/bar', 'Bar', 'That bottle isn’t in your bar.');

  const facts = [
    ['Type', cap(itemName(genericType(b.type)))],
    ['Category', state.kinds[kindOf(b.type)]?.name],
    // Spirits are made at a distillery; liqueurs, vermouth and bitters by a producer.
    [kindOf(b.type) === 'spirit' ? 'Distillery' : 'Producer', b.distillery],
    ['ABV', b.abv != null ? `${b.abv}%` : null],
    ['Origin', b.origin],
    ['UPC', b.upc],
  ].filter(([, v]) => v != null && v !== '');

  const suggestions = cocktailsForBottle(b);

  app.innerHTML = `
    <section class="view">
      <a class="back" href="#/bar">← Bar</a>
      <div class="bottle-detail">
        <div class="bottle-img large">${bottleImg(b, { small: true })}</div>
        <div class="bottle-info">
          <span class="pills"><span class="pill">${esc(itemName(genericType(b.type)))}</span>${reservePill(b)}</span>
          <h1>${esc(b.name)}</h1>
          <dl class="facts">
            ${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}
          </dl>
          <h2>Notes</h2>
          ${b.notes ? `<div class="prose">${md(b.notes)}</div>` : '<p class="muted">No notes yet.</p>'}
          <h2>Ratings &amp; reviews</h2>
          <div class="link-row">
            ${ratingLinks(b)
              .map((l) => `<a class="link-chip${l.own ? ' own' : ''}" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`)
              .join('')}
          </div>
        </div>
      </div>
      <h2 class="section-title">Suggested cocktails</h2>
      <div class="cards">
        ${
          suggestions.length
            ? suggestions.map(({ c, featured }) => cocktailCard(c, { featured })).join('')
            : emptyState(`No cocktails use ${esc(itemName(b.type))} yet.`)
        }
      </div>
    </section>`;
}

/* ---------- Cocktails view ---------- */

/**
 * The filter option for an ingredient. One-of-a-kind spirits (a single bottling like Dark Lord) aren't
 * options of their own; they're listed as their nearest general style (American single malt), which
 * still finds the drink because picks match anything beneath them. Proprietary liqueurs, amari and
 * bitters (Chartreuse, Campari, Angostura) stay as options in their own right.
 */
function filterOption(id) {
  if (kindOf(id) !== 'spirit') return id;
  return lineage(id).find((x) => !state.items[x]?.proprietary) || id;
}

/** Filter sections: every ingredient used in a recipe (garnishes aside), grouped by kind in ingredients.yaml order. */
function filterGroups() {
  const used = new Set();
  for (const c of state.cocktails)
    for (const i of c.allIngs) if (i.application !== 'garnish') for (const id of [i.item, ...i.alternatives]) used.add(filterOption(id));
  return [...Object.keys(state.kinds), null]
    .map((k) => ({
      key: k || 'other',
      name: k ? state.kinds[k].name : 'Other',
      items: [...used]
        .filter((id) => (k ? kindOf(id) === k : !state.kinds[kindOf(id)]))
        .map((id) => ({ id, label: cap(itemName(id)), owned: state.bottles.some((b) => lineage(b.type).includes(id)) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    }))
    .filter((g) => g.items.length);
}

/** A pick matches an ingredient when one is a kind of the other: "gin" matches London dry gin, and vice versa. */
const related = (a, b) => lineage(a).includes(b) || lineage(b).includes(a);

/** How many of the picked ingredients a cocktail uses (each pick counted once). */
function pickMatches(c) {
  let n = 0;
  for (const p of ui.picks)
    if (c.allIngs.some((i) => i.application !== 'garnish' && [i.item, ...i.alternatives].some((id) => related(id, p)))) n++;
  return n;
}

function cocktailHaystack(c) {
  const parts = [c.name, FAMILIES[c.family], ...c.tags];
  if (c.favorite) parts.push('favorite');
  if (c.versions.length > 1) parts.push('versions', 'variations');
  for (const v of c.versions) {
    parts.push(c.versions.length > 1 ? v.label : '', v.description, METHODS[v.method], GLASSES[v.glass]);
    if (v.custom) parts.push('custom', v.basedOn, v.inspiredBy);
    if (v.source) parts.push(v.source.name, v.source.by, v.source.brand, v.source.url && siteName(v.source.url));
  }
  for (const i of c.allIngs) {
    for (const id of [i.item, ...i.alternatives]) {
      parts.push(...lineage(id).map(itemName), ...(state.items[id]?.examples || []));
    }
    parts.push(i.bottleRef, i.recBottle?.name);
  }
  return norm(parts.join(' '));
}

const ICON_SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
const ICON_FILTER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';

function renderCocktailList() {
  const groups = filterGroups();
  // Keep a section open if it has picks; with no picks at all, open the first (spirits).
  const isOpen = (g, n) => g.items.some((it) => ui.picks.has(it.id)) || (!ui.picks.size && n === 0);

  app.innerHTML = `
    <section class="view">
      <h1 class="sr-only">Cocktails</h1>
      <div class="searchbar">
        <label class="search-wrap">
          ${ICON_SEARCH}
          <input class="search" id="drink-q" type="search" placeholder="Search cocktails…" aria-label="Search cocktails by name, spirit, ingredient or brand" value="${esc(ui.drinkQuery)}">
        </label>
        <button type="button" class="filter-btn" id="filter-btn" aria-haspopup="dialog" aria-controls="filters">
          ${ICON_FILTER}<span class="sr-only">Filters</span><span class="badge" id="filter-badge" hidden></span>
        </button>
        <button type="button" class="filter-btn gallery-share" id="gallery-share" aria-label="Copy a link to your photo gallery" title="Copy gallery link" hidden>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 9.5l3-3M7 4.5l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7L10.7 8.2M9 11.5l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7L5.3 7.8" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>
          <span class="share-msg" role="status"></span>
        </button>
      </div>
      <div class="cards" id="drink-list"></div>

      <dialog class="filter-sheet" id="filters" aria-labelledby="filters-title">
        <div class="fs-grip" aria-hidden="true"></div>
        <h2 class="fs-title" id="filters-title">Filters</h2>
        <div class="fs-body">
          <label class="switch-row">
            <span><span class="switch-label">Can make</span><span class="switch-hint">Only drinks your bar covers, swaps included</span></span>
            <input type="checkbox" role="switch" id="can-make"${ui.canMakeOnly ? ' checked' : ''}>
          </label>
          <label class="switch-row">
            <span><span class="switch-label">Favorites</span><span class="switch-hint">Only drinks marked as favorites</span></span>
            <input type="checkbox" role="switch" id="favorite-only"${ui.favoriteOnly ? ' checked' : ''}>
          </label>
          <label class="switch-row">
            <span><span class="switch-label">My creations</span><span class="switch-hint">Only your custom drinks and riffs</span></span>
            <input type="checkbox" role="switch" id="custom-only"${ui.customOnly ? ' checked' : ''}>
          </label>
          <label class="switch-row">
            <span><span class="switch-label">Photos</span><span class="switch-hint">Only drinks you’ve photographed. Add ?photos to the address to share this list</span></span>
            <input type="checkbox" role="switch" id="photos-only"${ui.photosOnly ? ' checked' : ''}>
          </label>
          <p class="fs-hint">Pick ingredients to see drinks that use any of them, most matches first.</p>
          ${groups
            .map(
              (g, n) => `
            <details class="fs-group"${isOpen(g, n) ? ' open' : ''}>
              <summary><span>${esc(g.name)}</span><span class="fs-count" data-count="${esc(g.key)}"></span></summary>
              <div class="fs-chips">
                ${g.items
                  .map(
                    (it) =>
                      `<button type="button" class="chip${it.owned ? ' owned' : ''}" data-pick="${esc(it.id)}" data-group="${esc(g.key)}" title="${it.owned ? 'In your bar' : 'Not in your bar'}">${esc(it.label)}</button>`,
                  )
                  .join('')}
              </div>
            </details>`,
            )
            .join('')}
        </div>
        <div class="fs-foot">
          <button type="button" class="btn ghost" id="fs-reset">Reset</button>
          <button type="button" class="btn primary" id="fs-done"></button>
        </div>
      </dialog>
    </section>`;

  const list = document.getElementById('drink-list');
  const sheet = document.getElementById('filters');
  const badge = document.getElementById('filter-badge');
  const done = document.getElementById('fs-done');
  const canMake = document.getElementById('can-make');
  const favoriteOnly = document.getElementById('favorite-only');
  const customOnly = document.getElementById('custom-only');
  const photosOnly = document.getElementById('photos-only');

  const results = () => {
    const tokens = norm(ui.drinkQuery).split(/\s+/).filter(Boolean);
    return state.cocktails
      .filter((c) => !ui.canMakeOnly || c.readyWithSwaps)
      .filter((c) => !ui.favoriteOnly || c.favorite)
      .filter((c) => !ui.customOnly || c.versions.some((v) => v.custom))
      .filter((c) => !ui.photosOnly || c.photoVersion)
      .filter((c) => tokens.every((t) => cocktailHaystack(c).includes(t)))
      .map((c) => ({ c, n: ui.picks.size ? pickMatches(c) : 0 }))
      .filter((r) => !ui.picks.size || r.n > 0)
      .sort((a, b) => b.n - a.n || a.c.name.localeCompare(b.c.name))
      .map((r) => r.c);
  };

  const draw = () => {
    const shown = results();
    list.innerHTML = shown.length
      ? shown.map((c) => cocktailCard(c, { photo: ui.photosOnly })).join('')
      : emptyState(state.cocktails.length ? 'Nothing matches. Try removing a filter.' : 'No cocktails yet. Add files to <code>data/cocktails/</code>.');
    list.classList.toggle('gallery', ui.photosOnly);
    document.getElementById('gallery-share').hidden = !ui.photosOnly;

    const active = ui.picks.size + (ui.canMakeOnly ? 1 : 0) + (ui.favoriteOnly ? 1 : 0) + (ui.customOnly ? 1 : 0) + (ui.photosOnly ? 1 : 0);
    badge.hidden = !active;
    badge.textContent = active;
    document.getElementById('filter-btn').classList.toggle('on', !!active);

    canMake.checked = ui.canMakeOnly;
    favoriteOnly.checked = ui.favoriteOnly;
    customOnly.checked = ui.customOnly;
    photosOnly.checked = ui.photosOnly;
    for (const b of sheet.querySelectorAll('[data-pick]')) {
      const on = ui.picks.has(b.dataset.pick);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    }
    for (const g of groups) {
      const n = g.items.filter((it) => ui.picks.has(it.id)).length;
      sheet.querySelector(`[data-count="${g.key}"]`).textContent = n ? n : '';
    }
    done.textContent = shown.length ? `Show ${plural(shown.length, 'cocktail')}` : 'No matches';
  };

  document.getElementById('drink-q').addEventListener('input', (e) => {
    ui.drinkQuery = e.target.value;
    draw();
  });
  document.getElementById('filter-btn').addEventListener('click', () => sheet.showModal());
  // In the gallery, a button copies the link to it: this site's address with ?photos.
  document.getElementById('gallery-share').addEventListener('click', (e) => copyShareLink(e.currentTarget, `${location.origin}${location.pathname}?photos`));
  canMake.addEventListener('change', () => {
    ui.canMakeOnly = canMake.checked;
    draw();
  });
  favoriteOnly.addEventListener('change', () => {
    ui.favoriteOnly = favoriteOnly.checked;
    draw();
  });
  customOnly.addEventListener('change', () => {
    ui.customOnly = customOnly.checked;
    draw();
  });
  photosOnly.addEventListener('change', () => {
    setPhotosOnly(photosOnly.checked);
    draw();
  });
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) return sheet.close(); // tap on the dimmed backdrop
    const id = e.target.closest('[data-pick]')?.dataset.pick;
    if (!id) return;
    ui.picks.has(id) ? ui.picks.delete(id) : ui.picks.add(id);
    draw();
  });
  document.getElementById('fs-reset').addEventListener('click', () => {
    ui.picks.clear();
    ui.canMakeOnly = false;
    ui.favoriteOnly = false;
    ui.customOnly = false;
    setPhotosOnly(false);
    draw();
  });
  done.addEventListener('click', () => sheet.close());
  draw();
}

const bottleLink = (b, { short = false } = {}) => `<a href="#/bar/${encodeURIComponent(b.id)}">${esc(short ? shortName(b) : b.name)}</a>`;

/** The bottle's name without its category (Sazerac, not Sazerac Rye), for the Essentials tab. */
const shortName = (b) => b.short || b.name;

const LINE_SUFFIX = { smoke: ', to smoke the glass', rinse: ', to rinse', top: ', to top', rim: ', for the rim', float: ', floated', muddle: ', muddled' };

/** One centered ingredient line: "2 oz bourbon or rye whiskey", plus your recommended bottle underneath. */
function ingLine(i) {
  // Names are stored lowercase for use mid-sentence in the steps; as list entries they start with a capital.
  const main = i.amount ? `<span class="amt">${esc(i.amount.text)}</span> ${esc(cap(i.name))}` : esc(cap(i.name));
  const alts = i.alternatives.length ? ` <span class="alt">or ${esc(i.alternatives.map((id) => cap(itemName(id))).join(' or '))}</span>` : '';
  const opt = i.optional ? ' <span class="opt">(optional)</span>' : '';
  const rec = i.recBottle
    ? `<span class="rec">★ ${bottleLink(i.recBottle)}</span>`
    : i.bottleRef
      ? `<span class="rec">★ ${esc(i.bottleRef)}</span>`
      : '';
  return `<li>${main}${alts}${LINE_SUFFIX[i.application] || ''}${opt}${rec}</li>`;
}

const modalRoot = document.getElementById('modal-root');
function closeModal() {
  modalRoot.innerHTML = '';
}

/**
 * Recipe card shown as a modal over the cocktail list: name, ingredients, instructions.
 * Garnish is covered by the last instruction.
 */
function renderCocktail(slug, ver = '') {
  const c = state.bySlug.get(slug);
  if (!c) {
    closeModal();
    document.body.classList.remove('detail-open');
    return renderNotFound('#/cocktails', 'Cocktails', 'That cocktail doesn’t exist.');
  }
  // A link can name a version (#/cocktails/la-louisiane/modern); otherwise open the best one you can make.
  const v = c.versions.find((x) => x.versionId === ver) || c.best;
  showModal(recipeInner(c, v), {
    closeHref: '#/cocktails', closeLabel: 'cocktails', listId: 'drink-list',
    cls: [c.favorite && 'favorite', c.tint && `tint-${c.tint}`].filter(Boolean).join(' '),
    decor: BANNERS[c.banner]?.() || '',
    share: true,
  });
  bindVersionSwitch(c);
}

/** The recipe card's contents for one version of a drink. */
function recipeInner(c, v) {
  return `
        <h1 class="drink-name" id="sheet-title">${esc(c.name)}</h1>
        ${versionSwitch(c, v)}
        ${v.photo ? `<figure class="sheet-photo"><img src="${esc(v.photo)}" alt="${esc(`${c.name}${c.versions.length > 1 ? ` (${v.label})` : ''}, as made at home`)}"></figure>` : ''}
        ${v.custom ? `<p class="sheet-custom">${['Custom', v.basedOn && `a riff on ${esc(v.basedOn)}`, v.inspiredBy && `inspired by ${esc(v.inspiredBy)}`].filter(Boolean).join(' · ')}</p>` : ''}
        <h2 class="rc-head">Ingredients</h2>
        <ul class="sheet-ings">${v.ingredients.filter((i) => i.application !== 'garnish').map(ingLine).join('')}</ul>
        <h2 class="rc-head">Instructions</h2>
        <ol class="sheet-steps">${makeAheadSteps(v).join('')}${generateSteps(v).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
        ${sourceFooter(v.source)}`;
}

/**
 * One step per house-made ingredient (preparations.yaml), ahead of the drink's own steps. Each
 * opens to show how to make it, so a daiquiri's simple syrup doesn't take over the card.
 */
function makeAheadSteps(v) {
  const seen = new Set();
  return v.ingredients
    .filter((i) => state.preps[i.item] && !seen.has(i.item) && seen.add(i.item))
    .map((i) => {
      const p = state.preps[i.item];
      return `<li class="step-make"><details>
          <summary>Make the ${esc(i.name)} ahead${i.optional ? ', if using' : ''}${p.makes ? `<span class="mk-yield"> · makes ${esc(p.makes)}</span>` : ''}</summary>
          <div class="mk-body">
            <ul class="mk-ings">${p.ingredients.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
            <ol class="mk-steps">${p.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
            ${p.keeps ? `<p class="mk-keep">${esc(p.keeps)}</p>` : ''}
            ${p.note ? `<p class="mk-note">${esc(p.note)}</p>` : ''}
          </div>
        </details></li>`;
    });
}

/** Tabs under the drink's name, one per version. Versions you can't make are dimmed. */
function versionSwitch(c, current) {
  if (c.versions.length < 2) return '';
  const tab = (v) => {
    const r = readiness(v.own);
    const on = v === current;
    return `<button type="button" role="tab" class="ver-tab${r.cls === 'need' ? ' unavailable' : ''}" data-ver="${esc(v.versionId)}" aria-selected="${on}" tabindex="${on ? 0 : -1}" title="${esc(r.text)}">${esc(v.label)}</button>`;
  };
  return `<div class="ver-switch" role="tablist" aria-label="Versions of ${esc(c.name)}">${c.versions.map(tab).join('')}</div>`;
}

/**
 * Switching versions swaps the card's contents in place and updates the link without adding a
 * history entry, so closing the card still goes straight back to the list.
 */
function bindVersionSwitch(c) {
  const inner = document.querySelector('#modal .sheet-inner');
  inner?.querySelector('.ver-switch')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.ver-tab');
    const v = btn && c.versions.find((x) => x.versionId === btn.dataset.ver);
    if (!v) return;
    inner.innerHTML = recipeInner(c, v);
    history.replaceState(null, '', `#/cocktails/${encodeURIComponent(c.slug)}/${encodeURIComponent(v.versionId)}`);
    bindVersionSwitch(c);
    inner.querySelector(`.ver-tab[data-ver="${CSS.escape(v.versionId)}"]`)?.focus();
  });
  // Arrow keys move between tabs, as in any tab list.
  inner?.querySelector('.ver-switch')?.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const tabs = [...inner.querySelectorAll('.ver-tab')];
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length].click();
  });
}

/**
 * A card shown as a modal over a list view. Phones: full-screen. Wider screens: a card whose top
 * lines up with the top of the list (`listId`), over the dimmed list.
 */
function showModal(inner, { closeHref, closeLabel, listId, cls = '', decor = '', share = false }) {
  modalRoot.innerHTML = `
    <div class="modal" id="modal">
    <article class="sheet vintage ${cls}" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
      ${share ? SHARE_BUTTON : ''}
      <a class="sheet-close" id="sheet-close" href="${closeHref}" aria-label="Close and go back to ${esc(closeLabel)}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M1 1l12 12M13 1L1 13" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg></a>
      ${decor}
      <div class="sheet-inner">${inner}</div>
    </article>
    </div>`;

  // Closing returns to wherever you opened it from (the list, or a bottle's page) by stepping
  // back in history, so Back doesn't reopen the card. Opened from a shared link: go to the list.
  const closeBtn = document.getElementById('sheet-close');
  closeBtn.addEventListener('click', (e) => {
    if (prevRoute) {
      e.preventDefault();
      history.back();
    }
  });
  // Clicking the dimmed area around the card closes it.
  const modal = document.getElementById('modal');
  // On wider screens the card starts level with the top of the list (or just under the
  // top bar, if you've scrolled the list's top out of view). Phones ignore this: the card is full-screen.
  const gridTop = document.getElementById(listId)?.getBoundingClientRect().top ?? 0;
  // The header's bottom edge: the masthead, plus the menu row under it on desktop (on phones the
  // tabs sit at the bottom of the screen and don't count).
  const tabs = document.querySelector('.tabs')?.getBoundingClientRect();
  const barBottom = Math.max(
    document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0,
    tabs && tabs.top < window.innerHeight / 2 ? tabs.bottom : 0,
  );
  modal.style.setProperty('--modal-top', `${Math.round(Math.max(gridTop, barBottom + 16))}px`);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeBtn.click();
  });
  modal.querySelector('.sheet').focus({ preventScroll: true });
  modal.querySelector('.sheet-share')?.addEventListener('click', (e) => copyShareLink(e.currentTarget));
}

const SHARE_BUTTON = `<button type="button" class="sheet-share" aria-label="Copy a link to this recipe" title="Copy link">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 9.5l3-3M7 4.5l1.2-1.2a2.6 2.6 0 0 1 3.7 3.7L10.7 8.2M9 11.5l-1.2 1.2a2.6 2.6 0 0 1-3.7-3.7L5.3 7.8" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>
        <span class="share-msg" role="status"></span>
      </button>`;

/**
 * The link to the open recipe, built from wherever the site is served (localhost or GitHub
 * Pages), so it always points back at the same site. It names the version on screen.
 */
function shareUrl() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const ver = document.querySelector('#modal .ver-tab[aria-selected="true"]')?.dataset.ver;
  if (ver && parts.length === 2) parts.push(encodeURIComponent(ver));
  return `${location.origin}${location.pathname}#/${parts.join('/')}`;
}

async function copyShareLink(btn, url = shareUrl()) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(url);
    ok = true;
  } catch {
    // The Clipboard API needs a secure page (https or localhost). Elsewhere, fall back to a hidden field.
    const field = Object.assign(document.createElement('textarea'), { value: url });
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;opacity:0';
    document.body.append(field);
    field.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    field.remove();
  }
  const msg = btn.querySelector('.share-msg');
  msg.textContent = ok ? 'Link copied' : 'Couldn’t copy';
  btn.classList.add('shown');
  clearTimeout(btn._t);
  btn._t = setTimeout(() => btn.classList.remove('shown'), 1800);
}

/* ---------- Essentials view ---------- */

/**
 * Does your bar stock this slot? Bottles of the slot's type (or a more specific one) stock it;
 * failing that, a close swap (aged rum for white rum) is shown. Your picks count if they're in your bar.
 */
function slotStatus(s) {
  const chosen = s.pick.map(resolveBottle).filter(Boolean);
  const matches = state.bottles.filter((b) => matchBottle(b.type, s.item) === 'have' && !chosen.includes(b));
  const have = [...chosen, ...matches];
  const close = have.length ? [] : state.bottles.filter((b) => matchBottle(b.type, s.item) === 'close');
  return { chosen, others: matches, close, status: have.length ? 'have' : close.length ? 'close' : 'need' };
}

const slotRows = () =>
  state.tiers.map((t) => ({ ...t, rows: t.slots.map((s) => ({ s, ...slotStatus(s), drinks: cocktailsForSlot(s.item) })) }));

/** Cocktails that call for this slot's ingredient (or a kind of it), including as an option. */
const cocktailsForSlot = (item) =>
  state.cocktails.filter((c) =>
    c.allIngs.some((i) => i.application !== 'garnish' && [i.item, ...i.alternatives].some((id) => related(id, item))),
  );

const SLOT_STATUS = { have: 'Stocked', close: 'Swap', need: 'Need' };

/** What the list row says on the right: your chosen bottles, or else the state of the slot. */
function slotSummary({ s, status, close }) {
  if (s.pick.length) {
    return s.pick
      .map((ref) => {
        const b = resolveBottle(ref);
        return b ? `<span class="pick" title="${esc(b.name)}">${esc(shortName(b))}</span>` : `<span class="pick not-owned" title="Not in your bar">${esc(ref)}</span>`;
      })
      .join('');
  }
  if (status === 'close') return `<span class="hint">Swap: ${esc(shortName(close[0]))}</span>`;
  return `<span class="hint">${status === 'have' ? 'No bottle chosen' : 'Not in your bar'}</span>`;
}

function slotRow(r) {
  return `
    <a class="slot-row" href="#/essentials/${encodeURIComponent(r.s.item)}">
      <span class="slot-dot ${r.status}" title="${SLOT_STATUS[r.status]}"></span>
      <span class="sr-only">${SLOT_STATUS[r.status]}:</span>
      <span class="slot-name">${esc(cap(itemName(r.s.item)))}</span>
      <span class="slot-picks">${slotSummary(r)}</span>
    </a>`;
}

function renderEssentials() {
  const tiers = slotRows();
  const all = tiers.flatMap((t) => t.rows);
  const count = (rows) => rows.filter((r) => r.status === 'have').length;

  app.innerHTML = `
    <section class="view">
      <h1 class="sr-only">Essentials</h1>
      <p class="ess-intro">You have <strong>${count(all)} of ${all.length}</strong> essentials stocked.</p>
      <div id="ess-list">
      ${
        tiers.length
          ? tiers
              .map((t, n) => {
                const key = `ess-${n}`;
                return `
          <details class="kind-group" data-kind="${key}"${ui.barCollapsed.has(key) ? '' : ' open'}>
            <summary><h2 class="drink-name">${esc(t.name)}</h2><span class="kg-count" title="Stocked">${count(t.rows)}/${t.rows.length}</span></summary>
            <div class="slot-list">${t.rows.map(slotRow).join('')}</div>
          </details>`;
              })
              .join('')
          : emptyState('No essentials yet. Add tiers to <code>data/essentials.yaml</code>.')
      }
      </div>
    </section>`;

  app.querySelector('.view').addEventListener(
    'toggle',
    (e) => {
      if (!e.target.matches?.('.kind-group')) return;
      const key = e.target.dataset.kind;
      e.target.open ? ui.barCollapsed.delete(key) : ui.barCollapsed.add(key);
      saveCollapsed();
    },
    true,
  );
}

/** A pick or "good buy": a link when it's in your bar, otherwise the name with a shop link. */
function bottleRefHtml(ref) {
  const b = resolveBottle(ref);
  if (b) return `<a class="owned" href="#/bar/${encodeURIComponent(b.id)}" title="In your bar: ${esc(b.name)}">${esc(shortName(b))}</a>`;
  return `${esc(ref)} <a class="shop" href="https://www.totalwine.com/search/all?text=${encodeURIComponent(ref)}" target="_blank" rel="noopener">Shop ↗</a>`;
}

/** The detail card for one slot, over the Essentials list. */
function renderSlot(item) {
  const r = slotRows()
    .flatMap((t) => t.rows)
    .find((x) => x.s.item === item);
  if (!r) {
    closeModal();
    document.body.classList.remove('detail-open');
    return renderNotFound('#/essentials', 'Essentials', 'That isn’t on the essentials list.');
  }
  const { s, status, others, close, drinks } = r;
  const list = (refs) => `<ul class="sheet-ings">${refs.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  // Many matching bottles (bourbon) are summed up with a link to the bar, searched for this ingredient.
  const shown = others.slice(0, 4).map((b) => bottleLink(b, { short: true }));
  if (others.length > 4) shown.push(`<a href="#/bar" data-bar-q="${esc(itemName(item))}">and ${others.length - 4} more</a>`);

  showModal(
    `
        <h1 class="drink-name" id="sheet-title">${esc(cap(itemName(item)))}</h1>
        <p class="slot-status"><span class="slot-badge ${status}">${SLOT_STATUS[status]}</span></p>
        ${s.why ? `<p class="slot-why">${window.marked.parseInline(s.why)}</p>` : ''}
        <h2 class="rc-head">Your pick${s.pick.length === 1 ? '' : 's'}</h2>
        ${s.pick.length ? list(s.pick.map(bottleRefHtml)) : '<p class="slot-empty">None chosen yet. Add <code>pick:</code> in <code>data/essentials.yaml</code>.</p>'}
        ${s.buy.length ? `<h2 class="rc-head">Good buys</h2>${list(s.buy.map(bottleRefHtml))}` : ''}
        ${others.length ? `<h2 class="rc-head">Also in your bar</h2>${list(shown)}` : ''}
        ${status === 'close' ? `<h2 class="rc-head">Closest swap</h2>${list(close.map((b) => bottleLink(b, { short: true })))}` : ''}
        <h2 class="rc-head">Cocktails</h2>
        ${
          drinks.length
            ? `<p class="slot-drinks"><a href="#/cocktails" data-slot="${esc(item)}">${plural(drinks.length, 'cocktail')} use${drinks.length === 1 ? 's' : ''} it ›</a></p>`
            : '<p class="slot-empty">No recipes use it yet.</p>'
        }`,
    { closeHref: '#/essentials', closeLabel: 'essentials', listId: 'ess-list', cls: 'slot-sheet' },
  );
}

// From a slot card: "N cocktails use it" opens the cocktail list filtered to that ingredient,
// and "and N more" opens the bar searched for it.
document.addEventListener('click', (e) => {
  const q = e.target.closest?.('[data-bar-q]');
  if (q) ui.barQuery = q.dataset.barQ;
  const a = e.target.closest?.('[data-slot]');
  if (!a) return;
  ui.picks = new Set([filterOption(a.dataset.slot)]);
  ui.drinkQuery = '';
  ui.canMakeOnly = false;
  ui.favoriteOnly = false;
  ui.customOnly = false;
  if (ui.photosOnly) setPhotosOnly(false);
});

/* ---------- Families view ---------- */

const nameKey = (s) => norm(s).replace(/^the /, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');

/** Your recipe with this name, if there is one (custom recipes don't count as the classic). */
const recipeFor = (name) => state.cocktails.find((c) => !c.custom && nameKey(c.name) === nameKey(name));

/**
 * Whether your bar can make a family variant. Your recipe, when there is one, decides;
 * otherwise each of the variant's needs is checked against your bottles, like a recipe's
 * shelf ingredients (an exact or broader match is "have", a sibling is a "close" swap).
 */
function variantReadiness(v, c = recipeFor(v.name)) {
  if (c) return readiness(c);
  if (!v.needs.length) return null;
  const label = (alts) => alts.map(itemName).join(' or ');
  const missing = [];
  const swaps = [];
  for (const alts of v.needs) {
    const shelfAlts = alts.filter(isShelf);
    if (!shelfAlts.length) continue; // fresh ingredients and mixers are assumed on hand
    const results = state.bottles.filter((b) => !isReserve(b)).flatMap((b) => shelfAlts.map((want) => matchBottle(b.type, want)));
    if (results.includes('have')) continue;
    (results.includes('close') ? swaps : missing).push(label(shelfAlts));
  }
  if (missing.length) return { cls: 'need', text: `Need ${joinAnd(missing)}` };
  if (swaps.length) return { cls: 'swap', text: `Ready with a swap for ${joinAnd(swaps)}` };
  return { cls: 'ok', text: 'Ready to make' };
}

/** "n can make" under a family's variant count: red for none, yellow for some, green for all. */
function famReady(f) {
  const n = f.variants.filter((v) => variantReadiness(v)?.cls === 'ok').length;
  const cls = n === 0 ? 'none' : n === f.variants.length ? 'all' : 'some';
  return `<span class="fam-ready ${cls}">${n} can make</span>`;
}

function renderFamilies() {
  app.innerHTML = `
    <section class="view">
      <h1 class="sr-only">Families</h1>
      <div id="fam-list" class="slot-list fam-list">
      ${
        state.families.length
          ? state.families
              .map(
                (f) => `
        <a class="slot-row fam-row" href="#/families/${encodeURIComponent(f.id)}">
          ${glassSvg(f.glass, { garnish: f.garnish, cls: 'fam-glass' })}
          <span class="fam-text">
            <span class="slot-name">${esc(f.name)}</span>
            ${f.template ? `<span class="fam-template">${esc(cap(f.template))}</span>` : ''}
          </span>
          <span class="slot-picks">${plural(f.variants.length, 'variant')}${famReady(f)}</span>
        </a>`,
              )
              .join('')
          : emptyState('No families yet. Add them to <code>data/families.yaml</code>.')
      }
      </div>
    </section>`;
}

/** The family's card: its template, then each variant with what it swaps. */
function renderFamily(id) {
  const f = state.families.find((x) => x.id === id);
  if (!f) {
    closeModal();
    document.body.classList.remove('detail-open');
    return renderNotFound('#/families', 'Families', 'That family doesn’t exist.');
  }
  const variant = (v) => {
    const c = recipeFor(v.name);
    const r = variantReadiness(v, c);
    const dot = r ? `<span class="slot-dot ${{ ok: 'have', swap: 'close', need: 'need' }[r.cls]}" title="${esc(r.text)}"></span>` : '';
    const name = c
      ? `<a href="#/cocktails/${encodeURIComponent(c.slug)}" title="${esc(r.text)}">${dot}${esc(v.name)}</a>`
      : `<span title="${esc(r?.text || '')}">${dot}${esc(v.name)}</span>`;
    return `
          <li class="fam-variant${v.name === f.anchor ? ' anchor' : ''}">
            <h3>${name}${v.name === f.anchor ? ' <span class="fam-anchor">Anchor</span>' : ''}</h3>
            ${v.swap ? `<p class="fam-swap">${esc(cap(v.swap))}</p>` : ''}
            ${v.ingredients.length ? `<p class="fam-ings">${v.ingredients.map(esc).join(' · ')}</p>` : ''}
          </li>`;
  };
  showModal(
    `
        <h1 class="drink-name" id="sheet-title">${esc(f.name)}</h1>
        <p class="slot-why">${esc(cap(f.template))}.</p>
        <h2 class="rc-head">Variants</h2>
        <ul class="fam-variants">${f.variants.map(variant).join('')}</ul>
        <p class="fam-legend"><span class="slot-dot have"></span> can make · <span class="slot-dot close"></span> with a swap · <span class="slot-dot need"></span> missing a bottle${f.variants.some((v) => recipeFor(v.name)) ? '. Underlined names open your recipe.' : ''}</p>`,
    { closeHref: '#/families', closeLabel: 'families', listId: 'fam-list', cls: 'fam-sheet' },
  );
}

/* ---------- routing ---------- */

function renderNotFound(href, label, msg) {
  app.innerHTML = `<section class="view"><a class="back" href="${href}">← ${label}</a>${emptyState(msg)}</section>`;
}

function renderProblems() {
  const el = document.getElementById('problems');
  if (!state.problems.length) return (el.innerHTML = '');
  el.innerHTML = `
    <details class="problems">
      <summary>⚠ ${plural(state.problems.length, 'data problem')} found</summary>
      <ul>${state.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    </details>`;
}

let lastRoute = '';
let prevRoute = '';
const scrollMemory = new Map(); // list views remember where you were scrolled to

function route() {
  // #/cocktails is the default view. #/bar/<id> is a bottle page; #/cocktails/<slug>[/<version>] and
  // #/essentials/<item> and #/families/<id> open a card over their list.
  const [, view, rawId, rawSub] = location.hash.replace(/^#/, '').split('/');
  const tab = ['bar', 'essentials', 'families'].includes(view) ? view : 'cocktails';
  const id = rawId ? decodeURIComponent(rawId) : '';
  const key = `${tab}/${id}`;
  if (lastRoute && !lastRoute.split('/')[1]) scrollMemory.set(lastRoute, window.scrollY);
  prevRoute = lastRoute;

  document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  // A card opens as a modal over its list, so the list stays put underneath it.
  const hasModal = tab !== 'bar';
  const modal = hasModal && !!id;
  const LIST_IDS = { essentials: 'ess-list', families: 'fam-list', cocktails: 'drink-list' };
  const listShowing = hasModal && !!document.getElementById(LIST_IDS[tab]);
  document.body.classList.toggle('detail-open', modal);
  if (!modal) closeModal();

  if (tab === 'bar') id ? renderBottle(id) : renderBarList();
  else if (tab === 'essentials') {
    if (!listShowing) renderEssentials();
    if (modal) renderSlot(id);
  } else if (tab === 'families') {
    if (!listShowing) renderFamilies();
    if (modal) renderFamily(id);
  } else {
    if (!listShowing) renderCocktailList();
    if (modal) renderCocktail(id, rawSub ? decodeURIComponent(rawSub) : '');
  }

  // Opening or closing a card leaves the list where it was; other moves restore the view's scroll.
  const listStayed = hasModal && listShowing;
  if (key !== lastRoute && !listStayed) window.scrollTo(0, id ? 0 : scrollMemory.get(key) || 0);
  lastRoute = key;
}

// Escape closes the recipe card.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.body.classList.contains('detail-open')) document.getElementById('sheet-close')?.click();
});

/* ---------- staying up to date ---------- */
// A phone (above all an iPhone home-screen app) can keep showing an old copy of index.html, and
// with it old CSS and JS. Each deploy stamps its version into the page and into version.txt.
// When the app opens or comes back to the front, it reads version.txt fresh; if a newer deploy
// is out, it reloads under a new URL, which the phone can't answer from its cache.
function checkForUpdate() {
  const build = document.querySelector('meta[name="build"]')?.content;
  if (!build || build === 'dev') return; // local copy: nothing to compare
  fetch('version.txt', { cache: 'no-store' })
    .then((r) => (r.ok ? r.text() : ''))
    .then((text) => {
      const latest = text.trim();
      if (!/^[0-9a-f]{6,40}$/.test(latest) || latest === build) return;
      try {
        if (sessionStorage.getItem('reloaded-for') === latest) return; // tried once already
        sessionStorage.setItem('reloaded-for', latest);
      } catch {
        /* storage unavailable: reload anyway */
      }
      const url = new URL(location.href);
      url.searchParams.set('v', latest);
      location.replace(url.toString());
    })
    .catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkForUpdate();
});

async function init() {
  if (!window.jsyaml || !window.marked) {
    app.innerHTML = emptyState('Couldn’t load the YAML/Markdown libraries from the CDN. Check your connection and reload.');
    return;
  }
  const steps = [
    ['data/ingredients.yaml', loadIngredients],
    ['data/preparations.yaml', loadPreparations],
    ['data/bar.yaml', loadBar],
    ['data/cocktails/index.json', loadCocktails],
    ['data/essentials.yaml', loadEssentials],
    ['data/families.yaml', loadFamilies],
  ];
  for (const [file, load] of steps) {
    try {
      await load();
    } catch (e) {
      problem(
        `Could not load ${file}: ${e.message}` +
          (file.endsWith('index.json') ? '. It is generated by scripts/serve.ps1 locally and by the GitHub Action on deploy.' : ''),
      );
    }
  }
  analyze();
  renderProblems();
  route();
  window.addEventListener('hashchange', route);
}

init();
checkForUpdate();
