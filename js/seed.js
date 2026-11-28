/* Starting categories for Dinner Ideas. Lyndsey can add, rename or delete them in the app. */
const SEED = {
  groups: [
    { id: 'main', name: 'Main ingredient' },
    { id: 'filipino', name: 'Filipino' },
    { id: 'style', name: 'Style & diet' },
    { id: 'custom', name: 'My categories' }
  ],
  categories: [
    ['main', 'Chicken'], ['main', 'Beef'], ['main', 'Pork'], ['main', 'Lamb'], ['main', 'Mince'],
    ['main', 'Seafood'], ['main', 'Vegetable'], ['main', 'Eggs'], ['main', 'Sausages'],
    ['filipino', 'Adobo'], ['filipino', 'Sinigang & soups'], ['filipino', 'Pancit & noodles'],
    ['filipino', 'Silog & rice'], ['filipino', 'Inihaw (grilled)'], ['filipino', 'Lumpia & fried'],
    ['style', 'Pasta'], ['style', 'Curry'], ['style', 'Stir-fry'], ['style', 'Slow cooker'],
    ['style', 'Roast'], ['style', 'BBQ'], ['style', 'Pies & bakes'], ['style', 'Soup & stew'],
    ['style', 'Salad'], ['style', 'Keto'], ['style', 'Quick (30 min or less)']
  ]
};

/* Starting "Items we need" staples. Everything here can be renamed, moved or deleted in the app. */
SEED.staples = [
  { name: 'Cleaning', subs: [
    ['Kitchen', ['Dishwasher tablets', 'Dishwashing liquid', 'Sponges', 'Paper towel', 'Bin liners', 'Cling wrap', 'Foil']],
    ['Laundry', ['Laundry liquid', 'Fabric softener', 'Stain remover']],
    ['Toilet/Bath', ['Toilet paper', 'Toilet cleaner', 'Hand soap', 'Shampoo', 'Conditioner', 'Toothpaste']],
    ['General', ['Spray & wipe', 'Glass cleaner', 'Floor cleaner', 'Tissues']]
  ] },
  { name: 'Food', subs: [
    ['Pantry', ['Rice', 'Pasta', 'Flour', 'Sugar', 'Cooking oil', 'Soy sauce', 'Vinegar', 'Tinned tomatoes', 'Cereal', 'Coffee', 'Tea']],
    ['Lunchbox', ['Bread', 'Wraps', 'Muesli bars', 'Crackers', 'Fruit cups', 'Yoghurt pouches', 'Chips']]
  ] }
];

/* Starting Wish list & Inventory categories. Types are used to group and sort; fields are the details asked for. */
SEED.wish = [
  { name: 'BAGS', types: ['Crossbody bags', 'Shoulder bags', 'Tote bags', 'Backpack bags', 'Clutches / Pouches', 'Luggage/Travel Bags'], fields: ['Brand', 'Colour', 'Size', 'Material'] },
  { name: 'PERFUME', types: [], fields: ['Brand', 'Colour', 'Size'] },
  { name: 'SHOES', types: ['Sneakers', 'Loafers', 'Flats', 'Formal', 'Sandals/Slippers'], fields: ['Brand', 'Colour', 'Size'] },
  { name: 'WATER BOTTLE / TUMBLER', types: [], fields: ['Brand', 'Colour', 'Size'] },
  { name: 'OTHERS', types: [], fields: ['Brand', 'Colour', 'Size'] }
];
