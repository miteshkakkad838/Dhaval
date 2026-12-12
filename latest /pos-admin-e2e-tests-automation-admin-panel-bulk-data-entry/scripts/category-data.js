// scripts/category-data.js
//
// Builds the category taxonomy seeded into QA: a mixed-depth tree of roughly
// 1750 nodes where some branches are three levels deep, some two, and some are
// single top-level categories with no children at all.
//
// THE CONSTRAINT THAT SHAPES EVERYTHING
// A category name must be unique across the WHOLE tree, not just within its
// parent — verified on QA: the same name was accepted under one parent and then
// refused both under a different parent and at top level ("The name has already
// been taken."). So a plain "Shirts" cannot sit under both Mens and Womens.
// Every name here is therefore qualified by its branch — "Mens Shirts",
// "Womens Shirts" — which keeps it unique and still reads naturally in the tree.
//
// Level-3 refinements are drawn from vocabulary already in the system: the
// materials, fits and occasions that make up the seeded tag list and the
// Colors/Sizes/Styles attribute options.

// ─── Level 1 ─────────────────────────────────────────────────────────────────
// `depth` says how far that branch goes: 1 = a top-level category on its own,
// 2 = children but no grandchildren, 3 = the full three levels.
const ROOTS = [
  // ── single-level: these are genuinely flat in a real catalogue ──
  { name: 'Gift Cards', depth: 1 },
  { name: 'Personalisation Services', depth: 1 },
  { name: 'Gift Wrapping', depth: 1 },
  { name: 'Alterations & Repairs', depth: 1 },
  { name: 'Books & Media', depth: 1 },
  { name: 'Stationery & Paper Goods', depth: 1 },
  { name: 'Pet Accessories', depth: 1 },
  { name: 'Lighting', depth: 1 },
  { name: 'Storage Solutions', depth: 1 },
  { name: 'Archive Collection', depth: 1 },
  { name: 'Back to School', depth: 1 },
  { name: 'Clearance Outlet', depth: 1 },

  // ── two-level ──
  { name: 'Hosiery', depth: 2, segments: ['Tights', 'Socks', 'Stockings', 'Ankle Socks', 'Knee Highs', 'Sports Socks', 'Thermal Socks'] },
  { name: 'Sleepwear', depth: 2, segments: ['Pyjamas', 'Nightdresses', 'Robes', 'Loungewear Sets', 'Slippers', 'Sleep Shorts', 'Thermal Sleepwear'] },
  { name: 'Underwear', depth: 2, segments: ['Briefs', 'Boxers', 'Bras', 'Shapewear', 'Vests', 'Thermals', 'Multipacks'] },
  { name: 'Swim & Beach', depth: 2, segments: ['Swimsuits', 'Bikinis', 'Swim Shorts', 'Cover Ups', 'Beach Towels', 'Beach Bags', 'Sarongs'] },
  { name: 'Travel Luggage', depth: 2, segments: ['Cabin Cases', 'Check In Cases', 'Duffle Bags', 'Backpacks', 'Travel Accessories', 'Garment Bags', 'Packing Cubes'] },
  { name: 'Small Leather Goods', depth: 2, segments: ['Wallets', 'Card Holders', 'Coin Purses', 'Key Cases', 'Passport Covers', 'Belts', 'Phone Cases'] },
  { name: 'Cycling', depth: 2, segments: ['Jerseys', 'Bib Shorts', 'Helmets', 'Gloves', 'Shoes', 'Accessories', 'Jackets'] },
  { name: 'Golf', depth: 2, segments: ['Polos', 'Trousers', 'Outerwear', 'Gloves', 'Shoes', 'Headwear', 'Accessories'] },
  { name: 'Tennis', depth: 2, segments: ['Dresses', 'Skirts', 'Tops', 'Shorts', 'Shoes', 'Accessories', 'Warm Ups'] },
  { name: 'Winter Sports', depth: 2, segments: ['Ski Jackets', 'Ski Trousers', 'Base Layers', 'Gloves', 'Goggles', 'Helmets', 'Thermals'] },
  { name: 'Water Sports', depth: 2, segments: ['Wetsuits', 'Rash Guards', 'Board Shorts', 'Aqua Shoes', 'Dry Bags', 'Accessories', 'Swim Caps'] },
  { name: 'Yoga & Wellness', depth: 2, segments: ['Leggings', 'Sports Bras', 'Studio Tops', 'Mats', 'Blocks', 'Straps', 'Wellness Accessories'] },
  { name: 'Maternity', depth: 2, segments: ['Dresses', 'Tops', 'Jeans', 'Leggings', 'Nursing Wear', 'Outerwear', 'Underwear'] },
  { name: 'Bridal', depth: 2, segments: ['Wedding Dresses', 'Bridesmaid', 'Veils', 'Shoes', 'Accessories', 'Lingerie', 'Guest Outfits'] },
  { name: 'Uniforms', depth: 2, segments: ['School Uniform', 'Corporate Wear', 'Hospitality', 'Healthcare', 'Aprons', 'Hi Vis', 'Footwear'] },
  { name: 'Seasonal Festive', depth: 2, segments: ['Festive Knitwear', 'Party Dresses', 'Gifting Sets', 'Decorations', 'Advent', 'Novelty', 'Tableware'] },

  // ── three-level ──
  { name: 'Womens', depth: 3, segments: ['Dresses', 'Tops', 'Blouses', 'Knitwear', 'Cardigans', 'Outerwear', 'Coats', 'Jackets', 'Trousers', 'Skirts'] },
  { name: 'Mens', depth: 3, segments: ['Shirts', 'T Shirts', 'Polos', 'Knitwear', 'Jumpers', 'Outerwear', 'Coats', 'Jackets', 'Trousers', 'Shorts'] },
  { name: 'Girls', depth: 3, segments: ['Dresses', 'Tops', 'Knitwear', 'Outerwear', 'Trousers', 'Skirts', 'Sets'] },
  { name: 'Boys', depth: 3, segments: ['Shirts', 'T Shirts', 'Knitwear', 'Outerwear', 'Trousers', 'Shorts', 'Sets'] },
  { name: 'Baby', depth: 3, segments: ['Bodysuits', 'Sleepsuits', 'Outerwear', 'Knitwear', 'Sets', 'Accessories', 'Footwear'] },
  { name: 'Womens Footwear', depth: 3, segments: ['Heels', 'Flats', 'Boots', 'Trainers', 'Sandals', 'Loafers', 'Mules'] },
  { name: 'Mens Footwear', depth: 3, segments: ['Formal Shoes', 'Boots', 'Trainers', 'Loafers', 'Sandals', 'Deck Shoes', 'Slippers'] },
  { name: 'Kids Footwear', depth: 3, segments: ['School Shoes', 'Trainers', 'Boots', 'Sandals', 'Wellies', 'Slippers', 'First Walkers'] },
  { name: 'Handbags', depth: 3, segments: ['Totes', 'Shoulder Bags', 'Crossbody', 'Clutches', 'Top Handle', 'Bucket Bags', 'Mini Bags'] },
  { name: 'Fine Jewellery', depth: 3, segments: ['Rings', 'Necklaces', 'Earrings', 'Bracelets', 'Pendants', 'Bridal Sets', 'Brooches'] },
  { name: 'Fashion Jewellery', depth: 3, segments: ['Rings', 'Necklaces', 'Earrings', 'Bracelets', 'Anklets', 'Hair Jewellery', 'Body Jewellery'] },
  { name: 'Timepieces', depth: 3, segments: ['Automatic', 'Quartz', 'Chronograph', 'Dress Watches', 'Sports Watches', 'Smart Watches', 'Straps'] },
  { name: 'Skincare', depth: 3, segments: ['Cleansers', 'Serums', 'Moisturisers', 'Masks', 'Eye Care', 'Sun Care', 'Toners'] },
  { name: 'Colour Cosmetics', depth: 3, segments: ['Face', 'Eyes', 'Lips', 'Nails', 'Brushes', 'Palettes', 'Primers'] },
  { name: 'Haircare', depth: 3, segments: ['Shampoo', 'Conditioner', 'Treatments', 'Styling', 'Tools', 'Colour', 'Accessories'] },
  { name: 'Fragrance Collections', depth: 3, segments: ['Eau de Parfum', 'Eau de Toilette', 'Body Mists', 'Candles', 'Diffusers', 'Gift Sets', 'Travel Sprays'] },
  { name: 'Activewear', depth: 3, segments: ['Tops', 'Leggings', 'Shorts', 'Sports Bras', 'Jackets', 'Base Layers', 'Accessories'] },
  { name: 'Outdoor', depth: 3, segments: ['Jackets', 'Fleece', 'Trousers', 'Boots', 'Rucksacks', 'Camping', 'Accessories'] },
  { name: 'Running Gear', depth: 3, segments: ['Shoes', 'Tops', 'Shorts', 'Tights', 'Jackets', 'Socks', 'Accessories'] },
  { name: 'Sports Equipment', depth: 3, segments: ['Fitness', 'Team Sports', 'Racquet Sports', 'Boxing', 'Recovery', 'Nutrition', 'Bags'] },
  { name: 'Denim Collection', depth: 3, segments: ['Skinny', 'Straight', 'Bootcut', 'Wide Leg', 'Mom Jeans', 'Jackets', 'Skirts'] },
  { name: 'Knitwear Collection', depth: 3, segments: ['Jumpers', 'Cardigans', 'Vests', 'Polo Knits', 'Roll Necks', 'Ponchos', 'Sets'] },
  { name: 'Outerwear Collection', depth: 3, segments: ['Trench Coats', 'Puffer Jackets', 'Parkas', 'Macs', 'Gilets', 'Capes', 'Blazers'] },
  { name: 'Tailoring', depth: 3, segments: ['Suits', 'Blazers', 'Waistcoats', 'Suit Trousers', 'Dinner Suits', 'Morning Wear', 'Separates'] },
  { name: 'Occasion Dressing', depth: 3, segments: ['Evening Gowns', 'Cocktail Dresses', 'Jumpsuits', 'Two Pieces', 'Capes', 'Clutches', 'Fascinators'] },
  { name: 'Workwear', depth: 3, segments: ['Shirts', 'Trousers', 'Blazers', 'Dresses', 'Knitwear', 'Shoes', 'Bags'] },
  { name: 'Home Textiles', depth: 3, segments: ['Cushions', 'Throws', 'Curtains', 'Rugs', 'Table Linen', 'Blankets', 'Fabric'] },
  { name: 'Bedding & Linen', depth: 3, segments: ['Duvet Covers', 'Sheets', 'Pillowcases', 'Duvets', 'Pillows', 'Mattress Protectors', 'Sets'] },
  { name: 'Bath Collection', depth: 3, segments: ['Towels', 'Bath Mats', 'Robes', 'Accessories', 'Shower Curtains', 'Storage', 'Sets'] },
  { name: 'Kitchen & Dining', depth: 3, segments: ['Dinnerware', 'Glassware', 'Cutlery', 'Cookware', 'Serveware', 'Textiles', 'Storage'] },
  { name: 'Living & Decor', depth: 3, segments: ['Vases', 'Mirrors', 'Frames', 'Ornaments', 'Wall Art', 'Candles', 'Plants'] },
  { name: 'Toys & Games', depth: 3, segments: ['Soft Toys', 'Puzzles', 'Board Games', 'Building', 'Outdoor Play', 'Arts & Crafts', 'Role Play'] },
];

// Level-3 refinements, drawn from vocabulary the tenant already holds — the
// materials, fits, occasions and seasons that appear in the seeded tag list and
// the Colors/Sizes/Styles attribute options.
const REFINEMENTS = {
  material: ['Cotton', 'Linen', 'Silk', 'Cashmere', 'Wool', 'Denim', 'Leather', 'Velvet', 'Jersey', 'Satin'],
  fit: ['Slim Fit', 'Regular Fit', 'Relaxed Fit', 'Oversized', 'Tailored', 'Cropped', 'Longline'],
  occasion: ['Everyday', 'Formal', 'Evening', 'Resort', 'Workwear', 'Weekend', 'Party'],
  season: ['Spring Summer', 'Autumn Winter', 'Pre Fall', 'Resort Season', 'Core Season'],
  tier: ['Essentials', 'Premium', 'Designer', 'Sustainable', 'Limited Edition'],
};
const REFINEMENT_ORDER = ['material', 'fit', 'occasion', 'season', 'tier'];

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * Build the tree.
 * @param existingNames names already in QA, so nothing collides with them
 * @param target        how many NEW nodes to produce
 */
function buildTaxonomy({ existingNames = [], target = 1750, seed = 20260925 } = {}) {
  const rand = rng(seed);
  const taken = new Set(existingNames.map((n) => n.toLowerCase().trim()));
  const nodes = [];      // flat, parents always before children
  const skipped = [];

  /** Register a node, refusing any name already taken anywhere. */
  const add = (name, level, parentPath) => {
    const key = name.toLowerCase().trim();
    if (taken.has(key)) { skipped.push(name); return null; }
    if (name.length > 255) { skipped.push(name); return null; }
    taken.add(key);
    const node = {
      key: `n${nodes.length}`,
      name,
      level,
      parentKey: parentPath,
      code: null,                            // left blank: optional, and unique-per-code risk
      stockAgeThreshold: 30 + Math.floor(rand() * 90),
      status: true,
      ecommerce: rand() < 0.7,
    };
    nodes.push(node);
    return node;
  };

  // Level 1 and 2 first, so the shape is guaranteed before the level-3 fill.
  const thirdLevelParents = [];
  for (const root of ROOTS) {
    const r = add(root.name, 1, null);
    if (!r) continue;
    if (root.depth === 1) continue;
    for (const seg of root.segments || []) {
      // qualify with the root so the name is unique tree-wide
      const l2Name = `${root.name} ${seg}`;
      const c = add(l2Name, 2, r.key);
      if (c && root.depth === 3) thirdLevelParents.push({ node: c, root });
    }
  }

  // Level 3 fills the remaining budget, spread evenly over the level-2 parents
  // so no branch ends up lopsided.
  //
  // Each parent walks its OWN cursor through the full refinement list. An
  // earlier version picked the word from the round number, which re-proposed
  // (parent, word) pairs it had already used; every repeat was rejected as a
  // duplicate name and counted as a collision, which both under-filled the tree
  // and made it look as though hundreds of names already existed.
  const WORDS = REFINEMENT_ORDER.flatMap((k) => REFINEMENTS[k]);
  const cursor = new Map(thirdLevelParents.map(({ node }) => [node.key, 0]));
  for (let round = 0; nodes.length < target; round += 1) {
    let addedThisRound = 0;
    let anyWordsLeft = false;
    for (const { node: parent } of thirdLevelParents) {
      if (nodes.length >= target) break;
      let c = cursor.get(parent.key);
      if (c >= WORDS.length) continue;          // this parent is exhausted
      anyWordsLeft = true;
      cursor.set(parent.key, c + 1);
      if (add(`${parent.name} ${WORDS[c]}`, 3, parent.key)) addedThisRound += 1;
    }
    if (!anyWordsLeft) break;                   // every combination used up
    if (!addedThisRound && round > WORDS.length) break;
  }

  const byLevel = { 1: 0, 2: 0, 3: 0 };
  for (const n of nodes) byLevel[n.level] += 1;

  // shape summary: how many roots end at each depth
  const rootsByDepth = { 1: 0, 2: 0, 3: 0 };
  for (const r of ROOTS) rootsByDepth[r.depth] += 1;

  return { nodes, byLevel, rootsByDepth, skipped, target };
}

module.exports = { buildTaxonomy, ROOTS, REFINEMENTS };
