/**
 * Cuaca terkini lokasi kiosk dari Open-Meteo (gratis, tanpa API key).
 * Lokasi bisa diatur lewat .env: VITE_WEATHER_LAT, VITE_WEATHER_LON, VITE_WEATHER_LOCATION.
 * Default: area Telkom University, Bandung.
 */

export type WeatherCondition = 'hujan' | 'dingin' | 'panas' | 'normal';

export interface WeatherInfo {
  temperature: number;      // °C
  weatherCode: number;      // kode WMO
  isDay: boolean;
  condition: WeatherCondition;
  label: string;            // contoh: "Gerimis", "Cerah", "Berawan"
  location: string;
  fetchedAt: Date;
}

const LAT = Number(import.meta.env.VITE_WEATHER_LAT) || -6.9733;
const LON = Number(import.meta.env.VITE_WEATHER_LON) || 107.6303;
export const WEATHER_LOCATION: string = import.meta.env.VITE_WEATHER_LOCATION || 'Bandung';

// Ambang suhu (°C) — disesuaikan dengan iklim Bandung yang relatif sejuk.
export const HOT_THRESHOLD = 28;
export const COLD_THRESHOLD = 22;

/** Kode WMO → label cuaca berbahasa Indonesia. */
export const weatherCodeLabel = (code: number): string => {
  if (code === 0) return 'Cerah';
  if (code <= 2) return 'Cerah Berawan';
  if (code === 3) return 'Berawan';
  if (code === 45 || code === 48) return 'Berkabut';
  if (code >= 51 && code <= 57) return 'Gerimis';
  if (code >= 61 && code <= 67) return 'Hujan';
  if (code >= 80 && code <= 82) return 'Hujan Lokal';
  if (code >= 95) return 'Badai Petir';
  return 'Berawan';
};

export const isRainCode = (code: number): boolean =>
  (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;

/** Klasifikasi cuaca → kondisi yang dipakai mesin rekomendasi. Hujan diprioritaskan di atas suhu. */
export const classifyWeather = (temperature: number, weatherCode: number, precipitation = 0): WeatherCondition => {
  if (isRainCode(weatherCode) || precipitation >= 0.2) return 'hujan';
  if (temperature >= HOT_THRESHOLD) return 'panas';
  if (temperature < COLD_THRESHOLD) return 'dingin';
  return 'normal';
};

export const getCurrentWeather = async (): Promise<WeatherInfo> => {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
    `&current=temperature_2m,precipitation,weather_code,is_day&timezone=Asia%2FJakarta`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weather HTTP ${res.status}`);
  const data = await res.json();
  const cur = data?.current;
  if (!cur || typeof cur.temperature_2m !== 'number') throw new Error('Format respons cuaca tidak dikenali');

  const temperature = cur.temperature_2m as number;
  const weatherCode = Number(cur.weather_code) || 0;
  return {
    temperature,
    weatherCode,
    isDay: cur.is_day === 1,
    condition: classifyWeather(temperature, weatherCode, Number(cur.precipitation) || 0),
    label: weatherCodeLabel(weatherCode),
    location: WEATHER_LOCATION,
    fetchedAt: new Date(),
  };
};
