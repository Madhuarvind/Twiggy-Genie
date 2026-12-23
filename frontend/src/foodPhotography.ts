export function normalizeDishName(name: string) {
  return name.trim().replace(/\s*\((regular|large|special|combo|small|medium)\)\s*$/i, '').trim().toLowerCase();
}

export interface FoodPhoto {
  id: string;
  url: string;
  label: string;
}

const AI_PHOTOS: Record<string, FoodPhoto> = {
  thali: { id: 'hero-thali', url: '/food/ai/hero-thali.jpg', label: 'Royal Indian Thali' },
  dosa: { id: 'masala-dosa', url: '/food/ai/masala-dosa.jpg', label: 'Masala Dosa' },
  paneer: { id: 'paneer-butter-masala', url: '/food/ai/paneer-butter-masala.jpg', label: 'Paneer Butter Masala' },
  biryani: { id: 'biryani', url: '/food/ai/biryani.jpg', label: 'Dum Biryani' },
  idli: { id: 'idli-vada', url: '/food/ai/idli-vada.jpg', label: 'Idli & Medu Vada' },
  chilli: { id: 'chilli-paneer', url: '/food/ai/chilli-paneer.jpg', label: 'Chilli Paneer' },
  noodles: { id: 'hakka-noodles', url: '/food/ai/hakka-noodles.jpg', label: 'Veg Hakka Noodles' },
  pavbhaji: { id: 'pav-bhaji', url: '/food/ai/pav-bhaji.jpg', label: 'Pav Bhaji' },
  butterchicken: { id: 'butter-chicken', url: '/food/ai/butter-chicken.jpg', label: 'Butter Chicken' },
  gulab: { id: 'gulab-jamun', url: '/food/ai/gulab-jamun.jpg', label: 'Gulab Jamun' },
  samosa: { id: 'samosa-chaat', url: '/food/ai/samosa-chaat.jpg', label: 'Crispy Samosas' },
  salad: { id: 'healthy-salad', url: '/food/ai/healthy-salad.jpg', label: 'Healthy Salad Bowl' },
};

const MATCH_RULES: Array<[RegExp, keyof typeof AI_PHOTOS]> = [
  [/chilli\s*paneer|manchurian/i, 'chilli'],
  [/hakka|noodles|schezwan|fried\s*rice|kung\s*pao|chinese/i, 'noodles'],
  [/biryani|pulao|lemon\s*rice|jeera\s*rice/i, 'biryani'],
  [/dosa|uttapam/i, 'dosa'],
  [/idli|vada|upma/i, 'idli'],
  [/butter\s*chicken|chettinad|rogan|kathi|grilled\s*chicken|fish|prawn|crab|mutton/i, 'butterchicken'],
  [/paneer\s*tikka\s*salad|quinoa|salad|sprouts|healthy|millet|khichdi/i, 'salad'],
  [/paneer|kadai|dal\s*makhani|chole/i, 'paneer'],
  [/pav\s*bhaji|vada\s*pav|dabeli|pani\s*puri|bhel|samosa|chaat|street\s*food/i, 'pavbhaji'],
  [/gulab|rasmalai|brownie|custard|chikki|dessert|sweet/i, 'gulab'],
  [/south\s*indian/i, 'dosa'],
  [/north\s*indian/i, 'thali'],
  [/seafood/i, 'butterchicken'],
];

export function cuisinePhoto(name: string, cuisine?: string): FoodPhoto {
  const hay = `${name} ${cuisine || ''}`;
  for (const [re, key] of MATCH_RULES) {
    if (re.test(hay)) return AI_PHOTOS[key];
  }
  return AI_PHOTOS.thali;
}

export const foodPhotos = {
  north: AI_PHOTOS.thali,
  dosa: AI_PHOTOS.dosa,
  paneer: AI_PHOTOS.paneer,
  biryani: AI_PHOTOS.biryani,
  samosa: AI_PHOTOS.samosa,
  dessert: AI_PHOTOS.gulab,
};

export const photoCreditsUrl = '/food/credits.html';
