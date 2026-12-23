// Each image is illustrative of a named dish, not a photo from a specific restaurant.
const photo = (id: string, file: string, credit: string, license = "CC BY-SA 4.0") => ({
  id, file, credit, license,
  url: "/food/" + id + ".jpg",
  remote: "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(file) + "?width=960",
});
export const foodPhotos = {
  north: photo("thali", "Indian Thali 2024.jpg", "03Ani03"),
  dabeli: photo("dabeli", "Dabeli.jpg", "Noopur28", "CC BY-SA 3.0"),
  pani: photo("pani-puri", "PaaniPuri.jpg", "Foody1989"),
  rasmalai: photo("rasmalai", "Ras-Malai.jpg", "ramantalkin"),
  dosa: photo("masala-dosa", "Masala-dosa.jpg", "Essh2981"),
};
export function cuisinePhoto(name: string, _cuisine: string, vegType: string) {
  if (vegType !== "veg") return null;
  const text = name.toLowerCase();
  if (/dabeli/.test(text)) return foodPhotos.dabeli;
  if (/pani puri/.test(text)) return foodPhotos.pani;
  if (/rasmalai/.test(text)) return foodPhotos.rasmalai;
  if (/masala dosa/.test(text)) return foodPhotos.dosa;
  if (/veg thali/.test(text)) return foodPhotos.north;
  return null;
}
export const photoCreditUrl = (file: string) => "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(file);
