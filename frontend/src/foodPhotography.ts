// Representative cuisine photography, not photographs of individual catalogue items.
const commons = (file: string) => "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(file) + "?width=640";
export const foodPhotos = {
 south: {url: commons("Idli Dosa with sambar.jpg"), credit:"Anugya..Chidar", file:"Idli Dosa with sambar.jpg", license:"CC BY-SA 4.0"},
 north: {url:commons("Makke ki Roti with dal fry and paneer tikka masala.jpg"),credit:"Pullak Parag Khetan",file:"Makke ki Roti with dal fry and paneer tikka masala.jpg",license:"CC BY-SA 4.0"},
 rice: {url:commons("Vegetablebiryani.jpg"),credit:"ShimaP",file:"Vegetablebiryani.jpg",license:"CC0"},
 salad: {url:commons("Vegetable Salad with Peas.jpg"),credit:"Sumasa",file:"Vegetable Salad with Peas.jpg",license:"CC BY-SA 4.0"},
};
export function cuisinePhoto(name: string, cuisine: string, vegType: string) {
 const text = (name + " " + cuisine).toLowerCase();
 if (vegType !== "veg") return null;
 if (/biryani/.test(text)) return foodPhotos.rice;
 if (/dosa|idli|south indian/.test(text)) return foodPhotos.south;
 if (/salad|healthy/.test(text)) return foodPhotos.salad;
 if (/north indian|paneer|roti|dal/.test(text)) return foodPhotos.north;
 return null;
}
export const photoCreditUrl = (file: string) => "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(file);
