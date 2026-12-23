import catalog from './foodCatalog.json';

export function normalizeDishName(name: string) {
  return name.trim().replace(/\s*\((regular|large|special|combo|small|medium)\)\s*$/i, '').trim().toLowerCase();
}
const photos = new Map(catalog.map(entry => [entry.name.toLowerCase(), {
  ...entry, url: '/food/' + entry.id + '.jpg'
}]));
export function cuisinePhoto(name: string) {
  return photos.get(normalizeDishName(name)) ?? null;
}
export const foodPhotos = { north: photos.get('veg thali')! };
export const photoCreditsUrl = '/food/credits.html';
