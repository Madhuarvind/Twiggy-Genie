export function normalizeDishName(name: string) {
  return name.trim().replace(/\s*\((regular|large|special|combo|small|medium)\)\s*$/i, '').trim().toLowerCase();
}

export interface FoodPhoto {
  id: string;
  url: string;
  label: string;
  vegSafe: boolean;
}

const AI_PHOTOS: Record<string, FoodPhoto> = {
  thali: { id: 'hero-thali', url: '/food/ai/hero-thali.webp', label: 'Royal Indian Thali', vegSafe: true },
  dosa: { id: 'masala-dosa', url: '/food/ai/masala-dosa.webp', label: 'Masala Dosa', vegSafe: true },
  paneer: { id: 'paneer-butter-masala', url: '/food/ai/paneer-butter-masala.webp', label: 'Paneer Butter Masala', vegSafe: true },
  biryani: { id: 'biryani', url: '/food/ai/biryani.webp', label: 'Dum Biryani', vegSafe: true },
  idli: { id: 'idli-vada', url: '/food/ai/idli-vada.webp', label: 'Idli & Medu Vada', vegSafe: true },
  chilli: { id: 'chilli-paneer', url: '/food/ai/chilli-paneer.webp', label: 'Chilli Paneer', vegSafe: true },
  noodles: { id: 'hakka-noodles', url: '/food/ai/hakka-noodles.webp', label: 'Veg Hakka Noodles', vegSafe: true },
  pavbhaji: { id: 'pav-bhaji', url: '/food/ai/pav-bhaji.webp', label: 'Pav Bhaji', vegSafe: true },
  butterchicken: { id: 'butter-chicken', url: '/food/ai/butter-chicken.webp', label: 'Butter Chicken', vegSafe: false },
  gulab: { id: 'gulab-jamun', url: '/food/ai/gulab-jamun.webp', label: 'Gulab Jamun', vegSafe: true },
  samosa: { id: 'samosa-chaat', url: '/food/ai/samosa-chaat.webp', label: 'Crispy Samosas', vegSafe: true },
  salad: { id: 'healthy-salad', url: '/food/ai/healthy-salad.webp', label: 'Healthy Salad Bowl', vegSafe: true },
};

const MATCH_RULES: Array<[RegExp, keyof typeof AI_PHOTOS]> = [
  [/butter\s*chicken|chettinad|rogan|kathi|grilled\s*chicken|fish|prawn|crab|mutton|chicken/i, 'butterchicken'],
  [/chilli\s*paneer|manchurian/i, 'chilli'],
  [/hakka|noodles|schezwan|fried\s*rice|kung\s*pao|chinese/i, 'noodles'],
  [/biryani|pulao|lemon\s*rice|jeera\s*rice/i, 'biryani'],
  [/dosa|uttapam/i, 'dosa'],
  [/idli|vada|upma/i, 'idli'],
  [/paneer\s*tikka\s*salad|quinoa|salad|sprouts|healthy|millet|khichdi/i, 'salad'],
  [/paneer|kadai|dal\s*makhani|chole/i, 'paneer'],
  [/pav\s*bhaji|vada\s*pav|dabeli|pani\s*puri|bhel|samosa|chaat|street\s*food/i, 'pavbhaji'],
  [/gulab|rasmalai|brownie|custard|chikki|dessert|sweet/i, 'gulab'],
  [/south\s*indian/i, 'dosa'],
  [/north\s*indian/i, 'thali'],
  [/seafood/i, 'butterchicken'],
];

/**
 * Diet-aware representative studio food photo selector.
 * Never returns a meat/seafood image for a veg/jain dish, and prefers
 * appropriate nonveg imagery for nonveg dishes instead of veg thali.
 */
export function cuisinePhoto(name: string, cuisine?: string, vegType?: string): FoodPhoto {
  const isStrictVeg = vegType === 'veg' || vegType === 'jain';
  const isNonVeg = vegType === 'nonveg';
  const hay = `${name} ${cuisine || ''}`;

  for (const [re, key] of MATCH_RULES) {
    if (re.test(hay)) {
      const candidate = AI_PHOTOS[key];
      if (isStrictVeg && !candidate.vegSafe) {
        return AI_PHOTOS.paneer;
      }
      if (isNonVeg && key === 'biryani') {
        return AI_PHOTOS.butterchicken;
      }
      return candidate;
    }
  }

  return isNonVeg ? AI_PHOTOS.butterchicken : AI_PHOTOS.thali;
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
