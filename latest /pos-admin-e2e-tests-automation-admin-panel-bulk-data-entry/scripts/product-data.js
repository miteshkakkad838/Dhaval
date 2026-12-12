// scripts/product-data.js
//
// Builds the master-product / product-variant catalogue seeded into QA.
//
// EVERYTHING HERE IS DERIVED FROM DATA ALREADY IN THE SYSTEM. Nothing is
// invented that the tenant does not already hold:
//   * the 7 variant templates seeded in Session 7 (Color, Size, Style and the
//     three pairs) plus the pre-existing Color & Size & Style;
//   * the three template attributes and their options seeded in Session 8 —
//     Colors (382), Sizes (224), Styles (207);
//   * the 155 departments from Session 10;
//   * the 1066 tags from Session 11;
//   * the 55 units of measure from Session 12;
//   * the brands, vendors and categories that were already in QA.
//
// COVERAGE RULE: every option of every attribute must appear on at least one
// variant. The single-attribute templates carry the whole option list each
// (Color -> all 382 colours, Size -> all 224 sizes, Style -> all 207 styles),
// so full coverage is guaranteed by construction and does not depend on how the
// multi-attribute allocations happen to cycle.
//
// Variant counts are capped by what is actually unique: a Color-template
// product variant is defined by its colour alone, so there can only ever be 382
// distinct ones. The remainder of the 5000 therefore goes to the multi-attribute
// templates, where the combination space is large.

const ATTR = { Colors: 70, Sizes: 71, Styles: 72 };

// Which attributes each template renders on the variant form — read from the
// live forms, not assumed from the names.
const TEMPLATES = [
  { name: 'Color',                id: 216, attrs: ['Colors'] },
  { name: 'Size',                 id: 217, attrs: ['Sizes'] },
  { name: 'Style',                id: 218, attrs: ['Styles'] },
  { name: 'Color & Size',         id: 219, attrs: ['Colors', 'Sizes'] },
  { name: 'Color & Style',        id: 220, attrs: ['Colors', 'Styles'] },
  { name: 'Size & Style',         id: 221, attrs: ['Sizes', 'Styles'] },
  { name: 'Color & Size & Style', id: 32,  attrs: ['Colors', 'Styles', 'Sizes'] },
];

// How the 5000 variants are split. The three single-attribute templates take
// their full option list (382 + 224 + 207 = 813 — the most that can exist
// without duplicate combinations); the rest is spread over the four
// multi-attribute templates.
const ALLOCATION = {
  'Color': 382,
  'Size': 224,
  'Style': 207,
  'Color & Size': 1050,
  'Color & Style': 1050,
  'Size & Style': 1037,
  'Color & Size & Style': 1050,
};

const VARIANTS_PER_MASTER = 20;

// ─── Product vocabulary, by department family ────────────────────────────────
// `uom` is the unit that family actually sells in; `tagHints` are matched
// against the seeded tag vocabulary at build time.
const FAMILIES = {
  'Womens': {
    category: "Women's Apparel",
    uom: 'Pieces',
    nouns: ['Midi Dress', 'Wrap Dress', 'Slip Dress', 'Silk Blouse', 'Poplin Shirt', 'Cashmere Cardigan',
      'Merino Knit', 'Trench Coat', 'Quilted Jacket', 'Tailored Trousers', 'Wide Leg Trousers',
      'Pleated Skirt', 'Denim Jacket', 'Straight Jeans', 'Linen Jumpsuit', 'Evening Gown',
      'Wool Blazer', 'Knit Vest', 'Satin Camisole', 'Puffer Coat'],
    tagHints: ['silk', 'cashmere', 'linen', 'denim', 'wool', 'slim-fit', 'oversized', 'womens-dress'],
  },
  'Mens': {
    category: "Men's Apparel",
    uom: 'Pieces',
    nouns: ['Oxford Shirt', 'Linen Shirt', 'Polo Shirt', 'Crew Neck Knit', 'Merino Jumper', 'Overshirt',
      'Quilted Gilet', 'Wool Overcoat', 'Chino Trousers', 'Slim Jeans', 'Cargo Trousers',
      'Tailored Suit', 'Dinner Jacket', 'Hooded Sweatshirt', 'Rugby Shirt', 'Field Jacket',
      'Corduroy Trousers', 'Flannel Shirt'],
    tagHints: ['cotton', 'wool', 'denim', 'slim-fit', 'mens-jacket', 'formal', 'casual'],
  },
  'Kids': {
    category: "Women's Apparel",
    uom: 'Pieces',
    nouns: ['Play Dress', 'School Shirt', 'Dungarees', 'Jersey Tee', 'Fleece Hoodie', 'Rain Jacket',
      'Knit Cardigan', 'Jogger Set', 'Pinafore'],
    tagHints: ['cotton', 'machine-wash', 'organic', 'kids'],
  },
  'Footwear': {
    category: 'Footwear',
    uom: 'Pair',
    nouns: ['Leather Trainers', 'Running Shoes', 'Chelsea Boots', 'Ankle Boots', 'Penny Loafers',
      'Heeled Sandals', 'Ballet Flats', 'Court Shoes', 'Hiking Boots', 'Espadrilles', 'Slide Sandals'],
    tagHints: ['leather', 'suede', 'waterproof', 'casual-trainers', 'footwear'],
  },
  'Accessories': {
    category: 'Bags & Accessories',
    uom: 'Pieces',
    nouns: ['Silk Scarf', 'Wool Beanie', 'Leather Belt', 'Cashmere Gloves', 'Sunglasses',
      'Patterned Tie', 'Knit Snood', 'Bucket Hat', 'Leather Wallet', 'Hair Accessory'],
    tagHints: ['silk', 'leather', 'cashmere', 'accessories'],
  },
  'Bags': {
    category: 'Bags & Accessories',
    uom: 'Pieces',
    nouns: ['Leather Tote', 'Shoulder Bag', 'Crossbody Bag', 'Backpack', 'Clutch Bag',
      'Weekend Holdall', 'Bucket Bag', 'Laptop Case'],
    tagHints: ['leather', 'canvas', 'bags'],
  },
  'Jewellery': {
    category: 'Bags & Accessories',
    uom: 'Pieces',
    nouns: ['Signet Ring', 'Pendant Necklace', 'Hoop Earrings', 'Tennis Bracelet', 'Charm Bracelet',
      'Stud Earrings', 'Statement Cuff', 'Layered Chain'],
    tagHints: ['gold', 'silver', 'jewellery', 'investment-piece'],
  },
  'Watches': {
    category: 'Luxury Watches',
    uom: 'Pieces',
    nouns: ['Chronograph Watch', 'Automatic Watch', 'Dress Watch', 'Dive Watch', 'Smart Watch', 'Field Watch'],
    tagHints: ['luxury', 'investment-piece', 'watches'],
  },
  'Beauty': {
    category: 'Perfumes & Fragrances',
    uom: 'Bottle',
    nouns: ['Eau de Parfum', 'Hydrating Serum', 'Lip Colour', 'Cleansing Balm', 'Body Lotion',
      'Hand Cream', 'Face Mask', 'Nail Lacquer', 'Hair Oil'],
    tagHints: ['fragrance', 'beauty', 'vegan', 'cruelty-free'],
  },
  'Sports': {
    category: "Women's Apparel",
    uom: 'Pieces',
    nouns: ['Running Tee', 'Training Shorts', 'Yoga Leggings', 'Sports Bra', 'Track Jacket',
      'Compression Top', 'Swim Shorts', 'Cycling Jersey', 'Gym Vest', 'Windbreaker', 'Tennis Skirt'],
    tagHints: ['compression-fit', 'moisture-wicking', 'activewear', 'stretch'],
  },
  'Home': {
    category: 'Bags & Accessories',
    uom: 'Set',
    nouns: ['Duvet Set', 'Bath Towel', 'Cushion Cover', 'Throw Blanket', 'Dinner Plate Set',
      'Scented Candle', 'Table Linen', 'Bath Robe', 'Storage Basket', 'Picture Frame'],
    tagHints: ['cotton', 'linen', 'home', 'sustainable'],
  },
  'Seasonal': {
    category: 'Bags & Accessories',
    uom: 'Box',
    nouns: ['Gift Set', 'Festive Jumper', 'Party Dress', 'Advent Calendar', 'Novelty Socks', 'Gift Hamper'],
    tagHints: ['gift', 'festive', 'seasonal', 'limited-edition'],
  },
};

// Departments that are not really merchandise (services, clearance admin) are
// left out: putting variant-heavy products under "Services - Alterations" would
// be data that contradicts itself.
const EXCLUDED_DEPARTMENT_FAMILIES = ['Services', 'Test1'];

// Brands are not interchangeable. A watch house does not sell trainers, and a
// sportswear label does not sell fine jewellery, so each family draws from the
// brands in QA that plausibly supply it rather than from all thirteen.
const BRANDS_BY_FAMILY = {
  Womens:      ['ZARA', 'H and M', 'Gucci', 'louis vuitton'],
  Mens:        ['ZARA', 'H and M', 'Gucci', 'louis vuitton'],
  Kids:        ['ZARA', 'H and M'],
  Footwear:    ['Adidas', 'Gucci', 'ZARA', 'louis vuitton'],
  Accessories: ['Gucci', 'louis vuitton', 'ZARA', 'H and M'],
  Bags:        ['Gucci', 'louis vuitton', 'ZARA'],
  Jewellery:   ['Cartier', 'Gucci', 'louis vuitton'],
  Watches:     ['Rolex', 'Patek Philippe', 'Richard Mille', 'Cartier'],
  Beauty:      ['Gucci', 'louis vuitton', 'ZARA'],
  Sports:      ['Adidas', 'H and M'],
  Home:        ['ZARA', 'H and M'],
  Seasonal:    ['ZARA', 'H and M', 'Gucci'],
};

// The noun has to suit the DEPARTMENT, not just its family — chinos filed under
// "Mens - Swimwear" is exactly the sort of incoherent data this is meant to
// avoid. Keyed on the segment after the dash; families fall back to their own
// list when a segment is not named here.
const NOUNS_BY_SEGMENT = {
  Dresses: ['Midi Dress', 'Wrap Dress', 'Slip Dress', 'Shirt Dress', 'Evening Gown'],
  'Tops & Blouses': ['Silk Blouse', 'Poplin Shirt', 'Satin Camisole', 'Jersey Top'],
  Knitwear: ['Cashmere Cardigan', 'Merino Knit', 'Cable Jumper', 'Knit Vest'],
  Outerwear: ['Trench Coat', 'Quilted Jacket', 'Puffer Coat', 'Wool Overcoat'],
  Trousers: ['Tailored Trousers', 'Wide Leg Trousers', 'Cigarette Trousers'],
  Skirts: ['Pleated Skirt', 'A-Line Skirt', 'Wrap Skirt'],
  Denim: ['Straight Jeans', 'Slim Jeans', 'Denim Jacket', 'Wide Leg Jeans'],
  Jumpsuits: ['Linen Jumpsuit', 'Utility Jumpsuit', 'Tailored Playsuit'],
  Occasionwear: ['Evening Gown', 'Sequin Dress', 'Satin Maxi Dress'],
  'Suits & Tailoring': ['Wool Blazer', 'Tailored Suit', 'Dinner Jacket', 'Suit Trousers'],
  Shirts: ['Oxford Shirt', 'Linen Shirt', 'Flannel Shirt', 'Poplin Shirt'],
  'T-Shirts & Polos': ['Polo Shirt', 'Crew Neck Tee', 'Rugby Shirt'],
  Swimwear: ['Swim Shorts', 'Swim Trunks', 'Board Shorts'],
  Lingerie: ['Silk Chemise', 'Lace Bralette', 'Satin Robe'],
  Trainers: ['Leather Trainers', 'Running Shoes', 'Retro Trainers'],
  Boots: ['Chelsea Boots', 'Ankle Boots', 'Hiking Boots'],
  Sandals: ['Heeled Sandals', 'Slide Sandals', 'Espadrilles'],
  Heels: ['Court Shoes', 'Stiletto Heels', 'Block Heels'],
  Flats: ['Ballet Flats', 'Penny Loafers', 'Driving Shoes'],
  Handbags: ['Leather Tote', 'Top Handle Bag', 'Bucket Bag'],
  'Shoulder Bags': ['Shoulder Bag', 'Hobo Bag'],
  'Tote Bags': ['Leather Tote', 'Canvas Tote'],
  Backpacks: ['Leather Backpack', 'Nylon Backpack'],
  Rings: ['Signet Ring', 'Eternity Ring', 'Cocktail Ring'],
  Necklaces: ['Pendant Necklace', 'Layered Chain'],
  Earrings: ['Hoop Earrings', 'Stud Earrings', 'Drop Earrings'],
  Bracelets: ['Tennis Bracelet', 'Charm Bracelet', 'Statement Cuff'],
  'Luxury Timepieces': ['Automatic Watch', 'Chronograph Watch', 'Dress Watch'],
  'Smart Watches': ['Smart Watch', 'Fitness Watch'],
  'Sports Watches': ['Dive Watch', 'Field Watch', 'Chronograph Watch'],
  Skincare: ['Hydrating Serum', 'Cleansing Balm', 'Face Mask'],
  Makeup: ['Lip Colour', 'Nail Lacquer', 'Cream Blusher'],
  Fragrance: ['Eau de Parfum', 'Eau de Toilette', 'Body Mist'],
  Running: ['Running Tee', 'Running Shorts', 'Windbreaker'],
  'Training & Gym': ['Training Shorts', 'Gym Vest', 'Compression Top'],
  'Yoga & Pilates': ['Yoga Leggings', 'Sports Bra', 'Studio Top'],
  Bedding: ['Duvet Set', 'Pillowcase Pair', 'Fitted Sheet'],
  'Bath & Towels': ['Bath Towel', 'Bath Robe', 'Hand Towel'],
  Scarves: ['Silk Scarf', 'Wool Scarf', 'Knit Snood'],
  'Hats & Caps': ['Wool Beanie', 'Bucket Hat', 'Baseball Cap'],
  Gloves: ['Cashmere Gloves', 'Leather Gloves'],
  Belts: ['Leather Belt', 'Woven Belt'],
  Sunglasses: ['Aviator Sunglasses', 'Round Sunglasses'],
};

// Units that suit a particular segment better than its family default.
const UOM_BY_SEGMENT = {
  Gloves: 'Pair', Socks: 'Pair', Bedding: 'Set', 'Bath & Towels': 'Pieces',
  Fragrance: 'Bottle', Skincare: 'Bottle', Makeup: 'Pieces',
  'Kitchen & Dining': 'Set',
};

/** Deterministic RNG so a re-run reproduces the same catalogue. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Build the whole plan.
 * @param ref the reference data read from the live create page
 *            {variantTemplates, brands, categories, departments, vendors, unitOfMeasures, tags, attributes}
 */
function buildCatalogue(ref, { total = 5000, seed = 20260924 } = {}) {
  const rand = rng(seed);
  const pick = (arr) => arr[Math.floor(rand() * arr.length) % arr.length];

  const byName = (list, name) => list.find((x) => x.name === name);
  const optionsOf = (attrName) => {
    const a = ref.attributes.find((x) => x.name === attrName);
    return (a.options || []).map((o) => o.value);
  };
  const OPTIONS = { Colors: optionsOf('Colors'), Sizes: optionsOf('Sizes'), Styles: optionsOf('Styles') };

  // ─── tags: resolve the hint words against the real vocabulary ───
  const tagIndex = new Map(ref.tags.map((t) => [t.name.toLowerCase(), t]));
  const resolveTags = (hints) => {
    const out = [];
    for (const h of hints) {
      const exact = tagIndex.get(h.toLowerCase());
      if (exact) { out.push(exact); continue; }
      const near = ref.tags.find((t) => t.name.toLowerCase().includes(h.toLowerCase()));
      if (near) out.push(near);
    }
    return out;
  };

  // ─── departments grouped into the families we have vocabulary for ───
  const deptsByFamily = {};
  for (const d of ref.departments) {
    const fam = (d.name.split(' - ')[0] || d.name).trim();
    if (EXCLUDED_DEPARTMENT_FAMILIES.includes(fam)) continue;
    if (!FAMILIES[fam]) continue;
    (deptsByFamily[fam] = deptsByFamily[fam] || []).push(d);
  }
  const families = Object.keys(deptsByFamily);
  if (!families.length) throw new Error('no departments matched the product vocabulary');

  // ─── how many variants each template gets ───
  const alloc = { ...ALLOCATION };
  const allocTotal = Object.values(alloc).reduce((a, b) => a + b, 0);
  if (allocTotal !== total) {
    // keep the single-attribute caps, absorb the difference in the biggest pool
    alloc['Color & Size & Style'] += total - allocTotal;
  }

  const masterProducts = [];
  let famCursor = 0;
  let upcSeq = 0;
  const usedUpc = new Set();
  const newUpc = () => {
    let u;
    do {
      upcSeq += 1;
      u = `QA${String(upcSeq).padStart(6, '0')}${Math.floor(rand() * 9000 + 1000)}`;
    } while (usedUpc.has(u));
    usedUpc.add(u);
    return u;
  };

  for (const tpl of TEMPLATES) {
    const want = alloc[tpl.name];
    if (!want) continue;

    // cycle each attribute independently; offsets are co-prime-ish so
    // combinations stay distinct across the run
    const lists = tpl.attrs.map((a) => OPTIONS[a]);
    let made = 0;
    let i = 0;
    while (made < want) {
      const fam = families[famCursor % families.length];
      famCursor += 1;
      const spec = FAMILIES[fam];
      const dept = pick(deptsByFamily[fam]);
      const segment = (dept.name.split(' - ')[1] || '').trim();

      // brand, noun and unit all follow the department rather than chance
      const brandPool = (BRANDS_BY_FAMILY[fam] || [])
        .map((n) => byName(ref.brands, n)).filter(Boolean);
      const brand = brandPool.length ? pick(brandPool) : pick(ref.brands);
      const nounPool = NOUNS_BY_SEGMENT[segment] || spec.nouns;
      const noun = nounPool[(made + i) % nounPool.length];
      const uomName = UOM_BY_SEGMENT[segment] || spec.uom;
      const uom = byName(ref.unitOfMeasures, uomName)
        || byName(ref.unitOfMeasures, spec.uom)
        || byName(ref.unitOfMeasures, 'Pieces');
      const vendor = pick(ref.vendors);
      const category = byName(ref.categories, spec.category) || ref.categories[0];

      const batch = Math.min(VARIANTS_PER_MASTER, want - made);
      const variants = [];
      for (let k = 0; k < batch; k += 1) {
        const values = tpl.attrs.map((attrName, ai) => ({
          id: ATTR[attrName],
          name: attrName,
          selected_value: lists[ai][(i + k * (ai + 1)) % lists[ai].length],
        }));
        // Tags vary per variant: the family's own hints, plus something drawn
        // from the product noun and a rotating general tag, so the 1066-strong
        // vocabulary is actually exercised instead of four tags repeating.
        const famTags = resolveTags(spec.tagHints);
        const nounTags = resolveTags(noun.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
        const spare = ref.tags[(upcSeq * 7 + k * 13) % ref.tags.length];
        const chosen = [];
        for (const t of [...famTags.slice(k % Math.max(1, famTags.length)), ...famTags, ...nounTags, spare]) {
          if (t && !chosen.some((c) => c.id === t.id)) chosen.push(t);
          if (chosen.length === 5) break;
        }
        const tags = chosen;
        variants.push({
          upc: newUpc(),
          values,
          tagIds: tags.map((t) => t.id),
          tagNames: tags.map((t) => t.name),
          retailPrice: Math.round((20 + rand() * 480) * 100) / 100,
        });
      }
      i += batch;
      made += batch;

      masterProducts.push({
        name: `${brand.name} ${noun} ${tpl.name.replace(/ & /g, '')}-${String(masterProducts.length + 1).padStart(4, '0')}`,
        template: { id: tpl.id, name: tpl.name },
        brandId: brand.id, brandName: brand.name,
        departmentId: dept.id, departmentName: dept.name,
        categoryId: category.id, categoryName: category.name,
        vendorId: vendor.id, vendorName: vendor.name,
        uomId: uom.id, uomName: uom.name,
        family: fam,
        variants,
      });
    }
  }

  const variantTotal = masterProducts.reduce((n, m) => n + m.variants.length, 0);

  // ─── coverage check, computed not assumed ───
  const seen = { Colors: new Set(), Sizes: new Set(), Styles: new Set() };
  for (const mp of masterProducts) {
    for (const v of mp.variants) {
      for (const val of v.values) seen[val.name].add(val.selected_value);
    }
  }
  const coverage = Object.fromEntries(Object.keys(OPTIONS).map((k) => {
    const missing = OPTIONS[k].filter((o) => !seen[k].has(o));
    return [k, { total: OPTIONS[k].length, used: seen[k].size, missing }];
  }));

  return { masterProducts, variantTotal, coverage, allocation: alloc, templates: TEMPLATES };
}

module.exports = { buildCatalogue, TEMPLATES, ATTR, ALLOCATION, FAMILIES, VARIANTS_PER_MASTER };
