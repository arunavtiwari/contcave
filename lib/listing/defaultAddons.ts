import type { Addon } from "@/types/addon";

const DEFAULT_ADDON_IMAGES: Array<[name: string, imageUrl: string]> = [
  ["Continuous LED Light", "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcT8pTbwJTrpJNf3KUcESm46obA40CUCpIuk7w&s"],
  ["Softboxes (Various Sizes)", "https://m.media-amazon.com/images/I/61LJtcA46FL._AC_UF1000,1000_QL80_.jpg"],
  ["Video Light", "https://m.media-amazon.com/images/I/71lP-jgy6sS.jpg"],
  ["Scrim/Skimmer", "https://m.media-amazon.com/images/I/81BWcQPjf3L._AC_UF1000,1000_QL80_.jpg"],
  ["RGB Stick", "https://m.media-amazon.com/images/I/51G22DNXzGL._AC_UF350,350_QL80_.jpg"],
  ["Barn Door & Snoot", "https://m.media-amazon.com/images/I/41y0lXbWhfL._AC_SR290,290_.jpg"],
  ["Honeycomb grid", "https://encrypted-tbn3.gstatic.com/shopping?q=tbn:ANd9GcQNA0xQCxxJ9X4kfkPBdA4xm4n1YAgefsEmd2Jo_B8HRCYWCQA5ptuMmIcXgEL55jRaj7bPvZPL65Z8pruQIXTpwA5b_id6h9GCyUA85jvuYtbvU2Rf5JOMeno"],
  ["Snoots & Reflectors", "https://m.media-amazon.com/images/I/81YrJ4hbMzL.__AC_SX300_SY300_QL70_FMwebp_.jpg"],
  ["Beaufy dish", "https://m.media-amazon.com/images/I/41nMA8420bL._SX300_SY300_QL70_FMwebp_.jpg"],
  ["Greenscreen", "https://m.media-amazon.com/images/I/31tiHJOlflL._SX300_SY300_QL70_FMwebp_.jpg"],
  ["Boom Stands", "https://m.media-amazon.com/images/I/61qFp4fAnlL._SY879_.jpg"],
  ["Light-stands", "https://m.media-amazon.com/images/I/51zhVVMvqsL._SX679_.jpg"],
  ["Reflectors (5 in 1)", "https://m.media-amazon.com/images/I/41znc7vqQ+L._AC_UF1000,1000_QL80_.jpg"],
];

export const DEFAULT_ADDONS: Addon[] = DEFAULT_ADDON_IMAGES.map(([name, imageUrl]) => ({ name, price: 0, qty: 0, imageUrl }));
