import catalog from './foodCatalog.json';

export function normalizeDishName(name: string) {
  return name.trim().replace(/\s*\((regular|large|special|combo|small|medium)\)\s*$/i, '').trim().toLowerCase();
}

const photos = new Map(
  catalog.map((entry) => [
    entry.name.toLowerCase(),
    { ...entry, url: '/food/' + entry.id + '.jpg' },
  ])
);

const CUISINE_FALLBACKS: Array<[RegExp, string]> = [
  [/biryani|pulao/i, 'veg dum biryani'],
  [/dosa|uttapam/i, 'masala dosa'],
  [/idli|vada|sambar|upma/i, 'idli sambar'],
  [/paneer/i, 'paneer butter masala'],
  [/chicken|tandoori|tikka/i, 'butter chicken'],
  [/noodles|manchurian|schezwan|fried rice|chinese/i, 'veg hakka noodles'],
  [/chaat|puri|bhaji|vada pav|dabeli|samosa/i, 'pav bhaji'],
  [/gulab|rasmalai|brownie|custard|halwa|dessert|sweet/i, 'gulab jamun'],
  [/salad|millet|quinoa|healthy/i, 'paneer tikka salad'],
  [/south indian/i, 'masala dosa'],
  [/north indian/i, 'veg thali'],
  [/street food/i, 'pav bhaji'],
  [/seafood|fish|prawn|crab/i, 'fish fry'],
];

export function cuisinePhoto(name: string, cuisine?: string) {
  const exact = photos.get(normalizeDishName(name));
  if (exact) return exact;
  const hay = `${name} ${cuisine || ''}`;
  for (const [re, key] of CUISINE_FALLBACKS) {
    if (re.test(hay)) {
      const match = photos.get(key);
      if (match) return match;
    }
  }
  return photos.get('veg thali') ?? null;
}

export const foodPhotos = {
  north: photos.get('veg thali')!,
  dosa: photos.get('masala dosa')!,
  paneer: photos.get('paneer butter masala')!,
  dessert: photos.get('gulab jamun')!,
};

export const photoCreditsUrl = '/food/credits.html';
