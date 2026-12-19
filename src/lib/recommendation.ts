/**
 * Mesin rekomendasi menu berbasis aturan (rule-based).
 *
 * 1. Rekomendasi cuaca   : skor tiap menu dari kecocokan "tag" menu dengan kondisi cuaca
 *                          (hujan / dingin / panas / normal) + sedikit bobot waktu (pagi/siang/malam).
 * 2. Rekomendasi pendamping: melihat isi keranjang (sudah ada makanan berat? minuman? camilan?)
 *                          lalu menyarankan pelengkap yang belum ada, disesuaikan cuaca.
 *
 * Tag menu diturunkan dari nama + kategori lewat kata kunci, sehingga menu baru dari server
 * otomatis ikut dinilai tanpa perlu konfigurasi tambahan.
 */
import { Product } from '../types/api';
import { WeatherCondition, WeatherInfo } from '../api/weather';

export type MenuTag =
  | 'minuman' | 'minumanPanas' | 'minumanDingin' | 'kopi' | 'teh' | 'coklat' | 'segar'
  | 'eskrim' | 'makananBerat' | 'berkuah' | 'camilan' | 'pedas';

export interface Recommendation {
  item: Product;
  reason: string;
  score: number;
}

type TimeOfDay = 'pagi' | 'siang' | 'sore' | 'malam';

// ---------- Tagging ----------

const has = (text: string, re: RegExp) => re.test(text);

export const getMenuTags = (item: Product): Set<MenuTag> => {
  const name = ` ${item.name.toLowerCase()} `;
  const cat = (item.category || '').toLowerCase();
  const tags = new Set<MenuTag>();

  const isIceCream = has(name, /es krim|ice ?cream|gelato|\bcone\b|sundae/);
  const isDrinkCat = has(cat, /minum|drink|beverage/);

  if (isIceCream) {
    tags.add('eskrim');
  } else if (isDrinkCat || has(name, /\b(es|teh|tea|kopi|coffee|jus|juice|susu|milk|coklat|cokelat|soda)\b/) && !has(cat, /makan|food/)) {
    tags.add('minuman');
    if (has(name, /\b(hot|panas|hangat|jahe|wedang|bandrek|americano|tubruk)\b/)) tags.add('minumanPanas');
    if (has(name, /\b(es|ice|iced|jus|juice|float|sparkling|soda|coke|cold|dingin)\b/)) tags.add('minumanDingin');
    if (has(name, /kopi|coffee|americano|latte|espresso|cappuccino|mocha/)) tags.add('kopi');
    if (has(name, /\b(teh|tea)\b|lemon tea|thai tea/)) tags.add('teh');
    if (has(name, /coklat|cokelat|chocolate/)) tags.add('coklat');
    if (has(name, /jus|juice|jeruk|lemon|stroberi|strawberry|mangga|alpukat|buah|sparkling|soda/)) tags.add('segar');
  } else {
    // Makanan: bedakan makanan berat vs camilan.
    if (has(name, /nasi|mie|indomie|bento|bakso|soto|ramen|rice|kwetiau|bihun|lontong/)) tags.add('makananBerat');
    else tags.add('camilan');
    if (has(name, /rebus|kuah|bakso|soto|\bsop\b|\bsup\b|soup|ramen|dokdok|dok dok/)) tags.add('berkuah');
  }

  if (has(name, /pedas|spicy|hot lava|sambal|geprek|balado|level|seblak/)) tags.add('pedas');
  return tags;
};

// ---------- Konteks waktu & cuaca ----------

const getTimeOfDay = (date: Date): TimeOfDay => {
  const h = date.getHours();
  if (h < 11) return 'pagi';
  if (h < 15) return 'siang';
  if (h < 18) return 'sore';
  return 'malam';
};

/** Bobot tag per kondisi cuaca. Nilai negatif = kurang cocok. */
const WEATHER_WEIGHTS: Record<WeatherCondition, Partial<Record<MenuTag, number>>> = {
  hujan:  { minumanPanas: 5, berkuah: 5, coklat: 2, kopi: 2, camilan: 2, makananBerat: 1, minumanDingin: -3, eskrim: -4 },
  dingin: { minumanPanas: 5, berkuah: 4, coklat: 2, kopi: 2, makananBerat: 1, camilan: 1, minumanDingin: -2, eskrim: -3 },
  panas:  { minumanDingin: 5, eskrim: 5, segar: 3, teh: 1, minumanPanas: -3, berkuah: -2 },
  normal: { makananBerat: 2, minumanDingin: 2, camilan: 1, kopi: 1, teh: 1 },
};

const TIME_WEIGHTS: Record<TimeOfDay, Partial<Record<MenuTag, number>>> = {
  pagi:  { kopi: 2, teh: 1, camilan: 1 },
  siang: { makananBerat: 2, minumanDingin: 1 },
  sore:  { camilan: 2, kopi: 1, eskrim: 1 },
  malam: { makananBerat: 1, berkuah: 1, minumanPanas: 1 },
};

/** Alasan singkat yang ditampilkan di kartu menu, dicari dari tag terkuat. */
const WEATHER_REASONS: Record<WeatherCondition, Array<[MenuTag, string]>> = {
  hujan:  [['minumanPanas', 'Hangat saat hujan'], ['berkuah', 'Kuah hangat pas hujan'], ['coklat', 'Teman santai saat hujan'], ['kopi', 'Teman santai saat hujan'], ['camilan', 'Camilan saat hujan'], ['makananBerat', 'Mengenyangkan saat hujan']],
  dingin: [['minumanPanas', 'Penghangat badan'], ['berkuah', 'Kuah hangat di cuaca sejuk'], ['coklat', 'Hangat di cuaca sejuk'], ['kopi', 'Hangat di cuaca sejuk'], ['makananBerat', 'Mengenyangkan']],
  panas:  [['eskrim', 'Segar di cuaca panas'], ['minumanDingin', 'Pelepas dahaga'], ['segar', 'Segar di cuaca panas'], ['teh', 'Pelepas dahaga']],
  normal: [['makananBerat', 'Pilihan favorit'], ['minumanDingin', 'Segar & ringan'], ['kopi', 'Teman bersantai'], ['camilan', 'Camilan santai'], ['minumanPanas', 'Teman bersantai']],
};

/** Tag yang bertentangan dengan cuaca — menu dengan tag ini tidak direkomendasikan. */
const CONFLICTING_TAGS: Record<WeatherCondition, MenuTag[]> = {
  hujan: ['minumanDingin', 'eskrim'],
  dingin: ['minumanDingin', 'eskrim'],
  panas: ['minumanPanas'],
  normal: [],
};

const conflictsWith = (tags: Set<MenuTag>, condition: WeatherCondition) =>
  CONFLICTING_TAGS[condition].some(t => tags.has(t));

const scoreTags = (tags: Set<MenuTag>, weights: Partial<Record<MenuTag, number>>) => {
  let s = 0;
  tags.forEach(t => { s += weights[t] ?? 0; });
  return s;
};

const byScore = (a: Recommendation, b: Recommendation) =>
  b.score - a.score || a.item.name.localeCompare(b.item.name);

// ---------- 1. Rekomendasi berdasarkan cuaca ----------

export const getWeatherRecommendations = (
  menu: Product[],
  weather: WeatherInfo | null,
  isAvailable: (p: Product) => boolean,
  now: Date = new Date(),
  limit = 6,
): Recommendation[] => {
  const condition: WeatherCondition = weather?.condition ?? 'normal';
  const time = getTimeOfDay(now);
  const reasons = WEATHER_REASONS[condition];

  const scored = menu.filter(isAvailable).filter(item => !conflictsWith(getMenuTags(item), condition)).map(item => {
    const tags = getMenuTags(item);
    const score = scoreTags(tags, WEATHER_WEIGHTS[condition]) + scoreTags(tags, TIME_WEIGHTS[time]) * 0.5;
    const reason = reasons.find(([t]) => tags.has(t))?.[1] ?? 'Pilihan favorit';
    return { item, reason, score };
  }).filter(r => r.score > 0).sort(byScore);

  // Jaga variasi: usahakan ada makanan & minuman, bukan semuanya minuman.
  const drinks = scored.filter(r => getMenuTags(r.item).has('minuman') || getMenuTags(r.item).has('eskrim'));
  const foods = scored.filter(r => !drinks.includes(r));
  const result: Recommendation[] = [];
  while (result.length < limit && (drinks.length || foods.length)) {
    const next = (result.length % 2 === 0 ? drinks.shift() ?? foods.shift() : foods.shift() ?? drinks.shift())!;
    result.push(next);
  }
  return result.sort(byScore);
};

// ---------- 2. Rekomendasi pendamping berdasarkan isi keranjang ----------

export const getPairingRecommendations = (
  cart: Array<Product & { quantity: number }>,
  menu: Product[],
  weather: WeatherInfo | null,
  isAvailable: (p: Product) => boolean,
  limit = 4,
): Recommendation[] => {
  if (cart.length === 0) return [];

  const condition: WeatherCondition = weather?.condition ?? 'normal';
  const inCart = new Set(cart.map(c => String(c.id)));
  const cartTags = cart.map(c => ({ item: c, tags: getMenuTags(c) }));
  const any = (t: MenuTag) => cartTags.some(c => c.tags.has(t));
  const firstWith = (t: MenuTag) => cartTags.find(c => c.tags.has(t))?.item.name.trim();

  const hasMain = any('makananBerat');
  const hasSnack = any('camilan');
  const hasDrink = any('minuman');
  const hasDessert = any('eskrim');
  const hasSpicy = any('pedas');
  const hasCoffee = any('kopi');
  const wantsWarm = condition === 'hujan' || condition === 'dingin';

  const candidates = menu.filter(p => isAvailable(p) && !inCart.has(String(p.id)));
  const results = new Map<string, Recommendation>();
  const offer = (item: Product, score: number, reason: string) => {
    const key = String(item.id);
    const prev = results.get(key);
    if (!prev || prev.score < score) results.set(key, { item, score, reason });
  };

  for (const item of candidates) {
    const tags = getMenuTags(item);
    const weatherBonus = scoreTags(tags, WEATHER_WEIGHTS[condition]) * 0.3;

    // Makanan tanpa minuman → tawarkan minuman yang cocok dengan cuaca / rasa pedas.
    if ((hasMain || hasSnack) && !hasDrink && tags.has('minuman')) {
      if (hasSpicy && (tags.has('minumanDingin') || tags.has('teh'))) {
        offer(item, 10 + weatherBonus, 'Penyegar makanan pedas');
      } else if (wantsWarm && tags.has('minumanPanas')) {
        offer(item, 9 + weatherBonus, condition === 'hujan' ? 'Minuman hangat saat hujan' : 'Penghangat di cuaca sejuk');
      } else if (!wantsWarm && tags.has('minumanDingin')) {
        offer(item, 9 + weatherBonus, `Segar setelah ${firstWith('makananBerat') ?? 'makan'}`);
      } else if (!conflictsWith(tags, condition)) {
        offer(item, 6 + weatherBonus, `Pelengkap ${firstWith('makananBerat') ?? firstWith('camilan')}`);
      }
    }

    // Makanan berat tanpa camilan → tawarkan camilan.
    if (hasMain && !hasSnack && tags.has('camilan')) {
      offer(item, 7 + weatherBonus, `Camilan pendamping ${firstWith('makananBerat')}`);
    }

    // Hanya minuman → tawarkan camilan (kopi paling cocok dengan roti/gorengan) atau makanan berat.
    if (hasDrink && !hasMain && !hasSnack) {
      if (tags.has('camilan')) offer(item, (hasCoffee ? 9 : 8) + weatherBonus, `Teman minum ${firstWith('minuman')}`);
      else if (tags.has('makananBerat')) offer(item, 5 + weatherBonus, 'Sekalian makan berat?');
    }

    // Sudah makan & minum, cuaca panas → tawarkan es krim sebagai penutup.
    if (hasMain && hasDrink && !hasDessert && tags.has('eskrim') && !conflictsWith(tags, condition)) {
      offer(item, (condition === 'panas' ? 8 : 4) + weatherBonus, 'Penutup yang manis');
    }
  }

  return Array.from(results.values()).filter(r => r.score > 0).sort(byScore).slice(0, limit);
};

// ---------- Teks banner cuaca ----------

export const getWeatherHeadline = (weather: WeatherInfo | null): string => {
  switch (weather?.condition) {
    case 'hujan':  return 'Lagi hujan, yang hangat-hangat pas banget nih!';
    case 'dingin': return 'Udara lagi sejuk, cocok yang hangat dan berkuah.';
    case 'panas':  return 'Cuaca lagi panas, saatnya yang dingin dan segar!';
    case 'normal': return 'Cuaca lagi enak, ini pilihan pas buat kamu.';
    default:       return 'Pilihan menu pas buat kamu saat ini.';
  }
};
