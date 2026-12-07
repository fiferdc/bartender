// Glass icons in the style of the BARTENDER logo: a 64×64 box, a 3.5 outline and 2.3 details,
// round caps and joins. Every glass is seen slightly from above, like the logo: the rim is an
// ellipse (height ≈ a quarter of its width) and bases and liquid lines are the front halves of
// ellipses in the same proportion, so nothing is drawn flat.
//
// A glass is { label, rim: [cx, cy, rx, ry], inside: [x, y], outline: [...], detail: [...] },
// plus optional bubbles: [[x, y, r], ...] where carbonation fits inside it.
// Garnishes are drawn from the glass's rim and inside point, so any garnish fits any glass.

const r2 = (n) => Math.round(n * 100) / 100;
const ellipse = (cx, cy, rx, ry) => `M${r2(cx - rx)} ${r2(cy)} a${rx} ${ry} 0 1 0 ${r2(2 * rx)} 0 a${rx} ${ry} 0 1 0 ${r2(-2 * rx)} 0`;
/** The front half of an ellipse from (x1, y) to (x2, y): a base or liquid line seen from above. */
const front = (x1, x2, y) => `M${x1} ${y} A${r2((x2 - x1) / 2)} ${r2((x2 - x1) / 8)} 0 0 0 ${x2} ${y}`;
const dot = (x, y) => `M${r2(x)} ${r2(y)} h0`;
const FOOT = ellipse(32, 51, 10, 2.5);

export const GLASS_ICONS = {
  // The logo glass: a faceted rocks glass.
  rocks: {
    label: 'Rocks glass',
    rim: [32, 14.4, 18.5, 4.63],
    inside: [32, 28],
    outline: [
      ellipse(32, 14.4, 18.5, 4.63),
      'M13.5 14.4 L15.6 30.95 C15.6 32.72 16.91 33.04 16.91 34.17 L19.11 51.18 L20.09 52.41 L27.07 54.15 L36.93 54.15 L43.91 52.41 L44.89 51.18 L47.09 34.17 C47.09 33.04 48.4 32.72 48.4 30.95 L50.5 14.4',
      'M18.46 46.12 L19.49 47.42 L26.82 49.25 L37.18 49.25 L44.51 47.42 L45.54 46.12',
    ],
    detail: [
      'M18.19 36.7 L19.49 47.42 M26.28 38.72 L26.82 49.25 M37.72 38.72 L37.18 49.25 M45.81 36.7 L44.51 47.42 M18.19 36.7 C18.19 33.1 26.28 33.1 26.28 38.72 M26.28 38.72 C26.28 35.12 37.72 35.12 37.72 38.72 M37.72 38.72 C37.72 33.1 45.81 33.1 45.81 36.7 M18.19 36.7 Q16.59 33.47 16.91 34.17 M45.81 36.7 Q47.41 33.47 47.09 34.17',
    ],
  },
  // A straight-sided tumbler with a heavy base and one big cube.
  double_rocks: {
    label: 'Double rocks, large cube',
    rim: [32, 14, 18.5, 4.6],
    inside: [32, 32],
    outline: [ellipse(32, 14, 18.5, 4.6), `M13.5 14 L15.8 50 ${front(15.8, 48.2, 50).replace(/^M\S+ \S+ /, '')} L50.5 14`, front(15.4, 48.6, 44)],
    detail: ['M21 26.5 L32 23 L43 26.5 L32 30 Z M21 26.5 L21 37.5 L32 41 L43 37.5 L43 26.5 M32 30 L32 41'],
  },
  // A wide, shallow bowl.
  coupe: {
    label: 'Coupe',
    rim: [32, 13, 19.5, 4.8],
    inside: [32, 25],
    outline: [ellipse(32, 13, 19.5, 4.8), 'M12.5 13 C12.5 26 21 31.5 32 31.5 C43 31.5 51.5 26 51.5 13', 'M32 31.5 L32 48.5', FOOT],
    detail: [front(14.4, 49.6, 22)],
  },
  // A small, deep bell on a long stem.
  nick_and_nora: {
    label: 'Nick & Nora',
    rim: [32, 9.5, 12, 3],
    inside: [32, 24.5],
    outline: [ellipse(32, 9.5, 12, 3), 'M20 9.5 L20.4 17 C21 26 25.5 30.5 32 30.5 C38.5 30.5 43 26 43.6 17 L44 9.5', 'M32 30.5 L32 48.5', FOOT],
    detail: [front(20.4, 43.6, 16.5)],
  },
  // A V-shaped cocktail glass.
  martini: {
    label: 'Martini glass',
    rim: [32, 11.5, 20.5, 5.1],
    inside: [30, 24],
    outline: [ellipse(32, 11.5, 20.5, 5.1), 'M11.5 11.5 L32 34 L52.5 11.5', 'M32 34 L32 48.5', FOOT],
    detail: [front(17, 47, 17.5)],
  },
  // A tall, fairly wide glass.
  highball: {
    label: 'Highball',
    rim: [32, 12, 13.5, 3.4],
    inside: [32, 32],
    outline: [ellipse(32, 12, 13.5, 3.4), `M18.5 12 L20.3 50.5 ${front(20.3, 43.7, 50.5).replace(/^M\S+ \S+ /, '')} L45.5 12`, front(20.1, 43.9, 45.5)],
    detail: [front(18.8, 45.2, 19)],
    bubbles: [[27, 42, 2.1], [36.5, 36.5, 2.4], [29, 30, 1.8], [35.5, 24.5, 1.6]],
  },
  // A tall, narrow glass with rising bubbles.
  collins: {
    label: 'Collins glass',
    rim: [32, 10, 10, 2.5],
    inside: [32, 32],
    outline: [ellipse(32, 10, 10, 2.5), `M22 10 L23.2 52 ${front(23.2, 40.8, 52).replace(/^M\S+ \S+ /, '')} L42 10`, front(23.1, 40.9, 47.5)],
    detail: [front(22.2, 41.8, 17), ellipse(29.6, 26, 1.6, 1.6), ellipse(35.1, 32.5, 1.6, 1.6), ellipse(29.1, 38.5, 1.6, 1.6)],
  },
  // A hammered copper Moscow Mule mug: barrel body, rolled lip, thin wire handle with a scroll.
  mug: {
    label: 'Copper mug',
    rim: [28, 13, 13, 3.25],
    inside: [28, 30],
    outline: [
      ellipse(28, 13, 13, 3.25),
      `M15 13 C10 22 10 42 16.5 49.5 ${front(16.5, 39.5, 49.5).replace(/^M\S+ \S+ /, '')} C46 42 46 22 41 13`,
    ],
    detail: [
      front(14.1, 41.9, 17),
      'M43.6 19.5 L50 18.5 C52.8 18.1 53.4 21.1 51.4 21.7 L50.6 40.5 C50.3 44 47.3 45 44.2 44.2',
      // hammered dimples, staggered
      ...[[19.5, 26], [28, 26], [36.5, 26], [23.75, 33], [32.25, 33], [19.5, 40], [28, 40], [36.5, 40]].map(([x, y]) => `M${x - 2.6} ${y} a2.6 1.3 0 0 0 5.2 0`),
    ],
  },
  // A wine glass for spritzes: a tall rounded bowl on a long stem.
  wine: {
    label: 'Wine glass',
    rim: [32, 8.5, 12.5, 3.1],
    inside: [32, 22],
    outline: [
      ellipse(32, 8.5, 12.5, 3.1),
      'M19.5 8.5 C18 17 18.5 24.5 22 28.5 C24.5 31.3 28 32.5 32 32.5 C36 32.5 39.5 31.3 42 28.5 C45.5 24.5 46 17 44.5 8.5',
      'M32 32.5 L32 48.5',
      FOOT,
    ],
    detail: [front(18.9, 45.1, 17)],
    bubbles: [[27, 26.5, 1.9], [36.5, 24, 2.1], [31, 20.5, 1.5]],
  },
  // A footed Irish coffee glass: a tall tulip bowl, a C handle and a short stem on a wide foot.
  // It sits low in the box to leave room for steam above the rim.
  irish_coffee: {
    label: 'Irish coffee glass',
    rim: [28, 17, 10.5, 2.6],
    inside: [28, 31],
    outline: [
      ellipse(28, 17, 10.5, 2.6),
      'M17.5 17 C17.5 23 18.6 28 19.6 32 C20.9 37.3 23.8 41 28 41 C32.2 41 35.1 37.3 36.4 32 C37.4 28 38.5 23 38.5 17',
      'M38.2 21.5 C45.2 20.5 48.5 23.5 48.5 28.5 C48.5 33.5 44.8 37 35.9 36.3',
      'M28 41 L28 47.5',
      ellipse(28, 50.5, 9, 2.25),
    ],
    detail: [front(17.6, 38.4, 22)],
  },
  // A brandy snifter: wide bowl, narrow rim, short stem.
  snifter: {
    label: 'Snifter',
    rim: [32, 9.5, 11, 2.75],
    inside: [32, 36],
    outline: [
      ellipse(32, 9.5, 11, 2.75),
      'M21 9.5 C15.5 15.5 11.5 23 11.5 29.5 C11.5 37.5 20 42.5 32 42.5 C44 42.5 52.5 37.5 52.5 29.5 C52.5 23 48.5 15.5 43 9.5',
      'M32 42.5 L32 48.5',
      ellipse(32, 51, 11, 2.75),
    ],
    detail: [front(11.6, 52.4, 31)],
  },
  // A stemmed sour glass with a layer of foam (its surface is the inner ellipse).
  sour: {
    label: 'Sour glass',
    rim: [32, 9, 12.5, 3.1],
    inside: [32, 26],
    surface: [32, 16, 12.8, 3.2],
    outline: [
      ellipse(32, 9, 12.5, 3.1),
      'M19.5 9 C19.5 13 18.8 17 19.5 21.5 C20.8 29 25.5 33 32 33 C38.5 33 43.2 29 44.5 21.5 C45.2 17 44.5 13 44.5 9',
      'M32 33 L32 48.5',
      FOOT,
    ],
    detail: [ellipse(32, 16, 12.8, 3.2), front(19.6, 44.4, 21.5)],
  },
};

/** A pointed oval (a leaf or a strip of peel) from p1 to p2, bulging w either side. */
function lens([x1, y1], [x2, y2], w) {
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const len = Math.hypot(x2 - x1, y2 - y1);
  const [nx, ny] = [(-(y2 - y1) / len) * w, ((x2 - x1) / len) * w];
  return `M${r2(x1)} ${r2(y1)} Q${r2(mx + nx)} ${r2(my + ny)} ${r2(x2)} ${r2(y2)} Q${r2(mx - nx)} ${r2(my - ny)} ${r2(x1)} ${r2(y1)} Z`;
}

/** Garnishes, drawn relative to the glass. Each returns detail-weight paths ({ d, w } for another weight). */
export const GARNISHES = {
  // A strip of peel draped over the right of the rim.
  peel: {
    label: 'Citrus twist',
    draw: ({ rim: [cx, cy, rx] }) => {
      const x = cx + rx;
      return [`M${x - 12} ${cy - 1} C${x - 7} ${cy - 8} ${x + 3} ${cy - 7} ${x + 3.5} ${cy + 9} C${x + 0.5} ${cy + 1} ${x - 5} ${cy - 3} ${x - 12} ${cy - 1} Z`];
    },
  },
  // A citrus wheel standing on the right of the rim.
  wheel: {
    label: 'Citrus wheel',
    draw: ({ rim: [cx, cy, rx] }) => {
      const x = cx + rx - 1;
      const y = Math.max(cy - 3, 7.5);
      const spokes = [90, 30, 150].map((a) => {
        const dx = 4 * Math.cos((a * Math.PI) / 180);
        const dy = 4 * Math.sin((a * Math.PI) / 180);
        return `M${r2(x - dx)} ${r2(y - dy)} L${r2(x + dx)} ${r2(y + dy)}`;
      });
      return [ellipse(x, y, 6.5, 6.5), ...spokes];
    },
  },
  // A lime wedge perched on the left of the rim.
  wedge: {
    label: 'Lime wedge',
    draw: ({ rim: [cx, cy, rx] }) => {
      const x = cx - rx + 2.5;
      const y = cy - 1;
      return [`M${x - 7} ${y} A7 7 0 0 1 ${x + 7} ${y} Z`, `M${x - 4.3} ${y} A4.3 4.3 0 0 1 ${x + 4.3} ${y}`];
    },
  },
  // A cherry dropped into the drink, stem up.
  cherry: {
    label: 'Cherry',
    draw: ({ inside: [x, y] }) => [ellipse(x, y, 3.4, 3.4), `M${x} ${y - 3.4} C${x} ${y - 8} ${x + 2} ${y - 11} ${x + 5.5} ${y - 12.5}`],
  },
  // An olive on a pick, leaning against the rim.
  olive: {
    label: 'Olive on a pick',
    draw: ({ inside: [x, y] }) => [ellipse(x, y, 3.4, 3.4), `M${x + 10} ${y - 19.5} L${x - 2.5} ${y + 4.5}`],
  },
  // A sprig of mint standing up out of the left of the glass.
  mint: {
    label: 'Mint sprig',
    draw: ({ rim: [cx, cy] }) => {
      const x = cx - 4;
      return [
        `M${x} ${cy + 3} L${x} ${cy - 6}`,
        lens([x, cy - 1.5], [x - 7.5, cy - 7], 2.6),
        lens([x, cy - 4.5], [x + 6.5, cy - 10], 2.6),
        lens([x, cy - 6], [x - 2.5, cy - 11.5], 1.9),
      ];
    },
  },
  // A straw leaning out of the right of the glass.
  straw: {
    label: 'Straw',
    draw: ({ rim: [cx, cy] }) => [`M${cx + 9} ${cy - 9.5} L${cx + 4} ${cy + 28}`],
  },
  // Sugar crusted on the front of the rim: a row of crystals just under it.
  sugar_rim: {
    label: 'Sugared rim',
    draw: ({ rim: [cx, cy, rx, ry] }) => [{ d: `M${r2(cx - rx + 1.5)} ${r2(cy + 3.2)} A${r2(rx - 1.5)} ${r2(ry + 0.4)} 0 0 0 ${r2(cx + rx - 1.5)} ${r2(cy + 3.2)}`, w: 2.3, dash: "0 5.2" }],
  },
  // Rising bubbles, for carbonated drinks: placed by the glass, or a small cluster above its inside point.
  bubbles: {
    label: 'Bubbles',
    draw: ({ bubbles, inside: [x, y] }) =>
      (bubbles || [[x - 4, y + 6, 1.5], [x + 3.5, y + 2, 1.7], [x - 1.5, y - 3.5, 1.2]]).map(([bx, by, r]) => ellipse(bx, by, r, r)),
  },
  // Three wavy lines of steam rising from the rim, for hot drinks.
  steam: {
    label: 'Steam',
    draw: ({ rim: [cx, cy] }) =>
      [[cx - 6, cy - 4.5], [cx, cy - 6], [cx + 6, cy - 4.5]].map(
        ([x, y]) => `M${x} ${y} c-2 -1.6 2 -3.2 0 -4.8 c-2 -1.6 2 -3.2 0 -4.8`,
      ),
  },
  // Drops of bitters on the foam.
  bitters: {
    label: 'Bitters drops on foam',
    draw: ({ surface, rim }) => {
      const [cx, cy] = surface || rim;
      return [dot(cx - 5, cy + 0.3), dot(cx, cy + 1), dot(cx + 5, cy + 0.3)];
    },
  },
};

/** An inline <svg> for a glass and its garnish(es), drawn in currentColor. */
export function glassSvg(glass, { garnish = [], cls = 'glass-icon', title = '' } = {}) {
  const g = GLASS_ICONS[glass];
  if (!g) return '';
  const extra = [garnish].flat().filter(Boolean).flatMap((id) => GARNISHES[id]?.draw(g) ?? []);
  const thin = extra.filter((p) => typeof p === 'string');
  const heavy = extra.filter((p) => typeof p === 'object').map((p) => `<path stroke-width="${p.w}"${p.dash ? ` stroke-dasharray="${p.dash}"` : ""} d="${p.d}"/>`).join('');
  const paths = (list, w) => `<g stroke-width="${w}">${list.map((d) => `<path d="${d}"/>`).join('')}</g>`;
  return `<svg class="${cls}" viewBox="0 0 64 64" ${title ? `role="img" aria-label="${title}"` : 'aria-hidden="true"'}><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${paths(g.outline, 3.5)}${paths([...g.detail, ...thin], 2.3)}${heavy}</g></svg>`;
}
