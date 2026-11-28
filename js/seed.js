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
