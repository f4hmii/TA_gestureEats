import { useEffect, useState } from 'react';
import { getCurrentWeather, WeatherInfo } from '../api/weather';

const REFRESH_MS = 15 * 60 * 1000; // Open-Meteo memperbarui data tiap 15 menit

/**
 * Cuaca terkini, diperbarui berkala. Bernilai null bila belum/gagal dimuat —
 * mesin rekomendasi tetap jalan dengan kondisi "normal" + waktu.
 */
export const useWeather = (): WeatherInfo | null => {
  const [weather, setWeather] = useState<WeatherInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const w = await getCurrentWeather();
        if (!cancelled) setWeather(w);
      } catch (err) {
        // Data cuaca lama tetap dipakai kalau refresh gagal.
        console.warn('[Weather] Gagal mengambil cuaca:', err);
      }
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return weather;
};
