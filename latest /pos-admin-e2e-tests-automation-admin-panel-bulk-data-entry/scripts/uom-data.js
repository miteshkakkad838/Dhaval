// scripts/uom-data.js
// The Unit of Measure vocabulary seeded into QA, and the derivatives hung off it.
//
// Chosen to fit what this tenant actually sells. The catalogue we have been
// building is apparel and accessories — Colour/Size/Style templates with shoe
// sizes, and a tag vocabulary full of cashmere, denim, silk, leather and
// jacquard — so the units cover garments and footwear (counts and packs),
// the fabric and trim that make them (rolls, bolts, cones, spools, yards,
// metres), the weights a textile or jewellery line is priced by, and the small
// volume/area units an accessories or fragrance range needs.
//
// `decimal` sets "Allow Decimal Quantity?": ON for continuous measures you can
// genuinely sell a fraction of (2.5 metres of lining), OFF for discrete things
// you cannot (half a carton).
//
// THAT FLAG ALSO GOVERNS THE DERIVATIVES. A unit with decimals OFF refuses any
// fractional derivative Quantity ("The ratio field must be an integer."), while
// a unit with decimals ON accepts one. So a derivative like Swatch → 0.25
// Square Foot only works if Swatch itself allows decimals. Confirmed both ways
// on QA — it is correct behaviour, just undocumented in the UI.
//
// Derivatives express "one <UOM> is <qty> <name>", which is the relationship the
// existing data models — e.g. Kilogram → Gram 1000.
//
// On `type`: the app offers Ratio and Flat, marks the field required, and
// stores both identically (derivative_type 1 and 2) without documenting any
// difference anywhere in the UI. The convention used here is Ratio for a true
// unit conversion and Flat for a fixed pack count. If the product means
// something else by Flat, these rows are the ones to revisit.
//
// Quantity limit: the server accepts at most SEVEN integer digits (9999999.99
// is fine, 99999999 is refused) despite its message saying "9 digits".

const UOMS = [
  // ─── Counts and packaging ────────────────────────────────────────────────
  { name: 'Dozen',        decimal: false, derivatives: [{ name: 'Pieces', qty: 12 }] },
  { name: 'Half Dozen',   decimal: false, derivatives: [{ name: 'Pieces', qty: 6 }] },
  { name: 'Gross',        decimal: false, derivatives: [{ name: 'Dozen', qty: 12 }, { name: 'Pieces', qty: 144 }] },
  { name: 'Box',          decimal: false, derivatives: [{ name: 'Pieces', qty: 24, type: 'Flat' }] },
  { name: 'Case',         decimal: false, derivatives: [{ name: 'Box', qty: 6 }, { name: 'Pieces', qty: 144 }] },
  { name: 'Crate',        decimal: false, derivatives: [{ name: 'Box', qty: 12 }] },
  { name: 'Pallet',       decimal: false, derivatives: [{ name: 'Carton', qty: 48 }] },
  { name: 'Bundle',       decimal: false, derivatives: [{ name: 'Pieces', qty: 10, type: 'Flat' }] },
  { name: 'Bale',         decimal: false, derivatives: [{ name: 'Kilogram', qty: 180 }] },
  { name: 'Tray',         decimal: false, derivatives: [{ name: 'Pieces', qty: 20, type: 'Flat' }] },
  { name: 'Kit',          decimal: false, derivatives: [{ name: 'Pieces', qty: 5, type: 'Flat' }] },
  { name: 'Sachet',       decimal: false, derivatives: [{ name: 'Millilitre', qty: 10, type: 'Flat' }] },
  { name: 'Bag',          decimal: false, derivatives: [{ name: 'Kilogram', qty: 25 }] },
  { name: 'Sleeve',       decimal: false, derivatives: [{ name: 'Pieces', qty: 10, type: 'Flat' }] },
  { name: 'Twin Pack',    decimal: false, derivatives: [{ name: 'Pieces', qty: 2, type: 'Flat' }] },

  // ─── Fabric, trim and haberdashery ───────────────────────────────────────
  { name: 'Roll',         decimal: false, derivatives: [{ name: 'Metre', qty: 50 }] },
  { name: 'Bolt',         decimal: false, derivatives: [{ name: 'Yard', qty: 40 }] },
  { name: 'Cone',         decimal: false, derivatives: [{ name: 'Metre', qty: 5000 }] },
  { name: 'Spool',        decimal: false, derivatives: [{ name: 'Metre', qty: 200 }] },
  { name: 'Skein',        decimal: false, derivatives: [{ name: 'Metre', qty: 100 }] },
  { name: 'Hank',         decimal: false, derivatives: [{ name: 'Metre', qty: 85 }] },
  // decimals ON because its derivative is a quarter of a square foot — see the
  // note above; with the flag off the server refuses 0.25 outright.
  { name: 'Swatch',       decimal: true,  derivatives: [{ name: 'Square Foot', qty: 0.25 }] },
  { name: 'Panel',        decimal: false, derivatives: [{ name: 'Square Metre', qty: 2 }] },
  { name: 'Sheet',        decimal: false, derivatives: [] },
  { name: 'Strip',        decimal: false, derivatives: [{ name: 'Pieces', qty: 10, type: 'Flat' }] },
  { name: 'Card',         decimal: false, derivatives: [{ name: 'Pieces', qty: 12, type: 'Flat' }] },
  { name: 'Ream',         decimal: false, derivatives: [{ name: 'Sheet', qty: 500 }] },

  // ─── Length ──────────────────────────────────────────────────────────────
  { name: 'Metre',        decimal: true,  derivatives: [{ name: 'Centimetre', qty: 100 }, { name: 'Millimetre', qty: 1000 }] },
  { name: 'Centimetre',   decimal: true,  derivatives: [{ name: 'Millimetre', qty: 10 }] },
  { name: 'Millimetre',   decimal: true,  derivatives: [] },
  { name: 'Kilometre',    decimal: true,  derivatives: [{ name: 'Metre', qty: 1000 }] },
  { name: 'Yard',         decimal: true,  derivatives: [{ name: 'Foot', qty: 3 }, { name: 'Inch', qty: 36 }] },
  { name: 'Foot',         decimal: true,  derivatives: [{ name: 'Inch', qty: 12 }] },
  { name: 'Inch',         decimal: true,  derivatives: [] },

  // ─── Weight ──────────────────────────────────────────────────────────────
  { name: 'Kilogram',     decimal: true,  derivatives: [{ name: 'Gram', qty: 1000 }] },
  { name: 'Gram',         decimal: true,  derivatives: [{ name: 'Milligram', qty: 1000 }] },
  { name: 'Milligram',    decimal: true,  derivatives: [] },
  { name: 'Tonne',        decimal: true,  derivatives: [{ name: 'Kilogram', qty: 1000 }] },
  { name: 'Quintal',      decimal: true,  derivatives: [{ name: 'Kilogram', qty: 100 }] },
  { name: 'Pound',        decimal: true,  derivatives: [{ name: 'Ounce', qty: 16 }] },
  { name: 'Ounce',        decimal: true,  derivatives: [{ name: 'Gram', qty: 28.35 }] },
  { name: 'Carat',        decimal: true,  derivatives: [{ name: 'Milligram', qty: 200 }] },

  // ─── Volume ──────────────────────────────────────────────────────────────
  { name: 'Litre',        decimal: true,  derivatives: [{ name: 'Millilitre', qty: 1000 }] },
  { name: 'Millilitre',   decimal: true,  derivatives: [] },
  { name: 'Fluid Ounce',  decimal: true,  derivatives: [{ name: 'Millilitre', qty: 29.57 }] },
  { name: 'Gallon',       decimal: true,  derivatives: [{ name: 'Litre', qty: 3.79 }] },
  { name: 'Bottle',       decimal: false, derivatives: [{ name: 'Millilitre', qty: 750, type: 'Flat' }] },

  // ─── Area ────────────────────────────────────────────────────────────────
  { name: 'Square Metre', decimal: true,  derivatives: [{ name: 'Square Foot', qty: 10.76 }] },
  { name: 'Square Foot',  decimal: true,  derivatives: [] },
  { name: 'Square Yard',  decimal: true,  derivatives: [{ name: 'Square Foot', qty: 9 }] },
];

// Derivatives for the five units QA already had. Pack and Carton had none at
// all; Pieces, Set and Pair carry placeholder rows ("1", "2", "Three") left by
// earlier manual testing, which these sit alongside rather than replace.
const EXISTING_UOM_DERIVATIVES = {
  Pair:   [{ name: 'Pieces', qty: 2 }],
  Pack:   [{ name: 'Pieces', qty: 6, type: 'Flat' }],
  Carton: [{ name: 'Pack', qty: 12 }, { name: 'Pieces', qty: 72 }],
  Set:    [{ name: 'Pieces', qty: 3, type: 'Flat' }],
};

module.exports = { UOMS, EXISTING_UOM_DERIVATIVES };
