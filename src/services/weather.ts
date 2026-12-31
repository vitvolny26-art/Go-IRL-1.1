import { formatEventTime } from "../eventTime";

export type WeatherHour = {
  time: string;
  icon: string;
  temperature: number;
  rain: number;
  wind: number;
};

export type WeatherResult = {
  icon: string;
  text: string;
  temperature: number;
  rain: number;
  wind: number;
  hours: WeatherHour[];
};

type OpenMeteoHourly = {
  time?: string[];
  temperature_2m?: number[];
  precipitation_probability?: number[];
  wind_speed_10m?: number[];
  weather_code?: number[];
};

type OpenMeteoResponse = {
  hourly?: OpenMeteoHourly;
};

const geoCache = new Map<string, Promise<{ lat: number; lon: number } | null>>();
const weatherCache = new Map<string, Promise<WeatherResult | null>>();

export const weatherIconFromCode = (code: number) => {
  if (code === 0) return "☀️";
  if ([1, 2, 3].includes(code)) return "⛅";
  if ([45, 48].includes(code)) return "🌫️";
  if ([51, 53, 55, 56, 57].includes(code)) return "🌦️";
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "🌧️";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "❄️";
  if ([95, 96, 99].includes(code)) return "⛈️";
  return "🌤️";
};

const toIsoHour = (date: string, time: string) => {
  const normalizedTime = formatEventTime(time) || "12:00";
  return `${date}T${normalizedTime}`;
};

const addMinutesToIsoHour = (date: string, time: string, minutes: number) => {
  const normalizedTime = formatEventTime(time) || "12:00";
  const next = new Date(`${date}T${normalizedTime}:00`);
  next.setMinutes(next.getMinutes() + minutes);
  next.setMinutes(0, 0, 0);
  return next.getTime();
};

const weatherHourFromData = (data: OpenMeteoResponse, times: string[], index: number): WeatherHour | null => {
  const time = times[index];
  if (!time) return null;

  const temperature = Math.round(data.hourly?.temperature_2m?.[index] ?? Number.NaN);
  if (Number.isNaN(temperature)) return null;

  return {
    time,
    icon: weatherIconFromCode(Number(data.hourly?.weather_code?.[index] || 0)),
    temperature,
    rain: Number(data.hourly?.precipitation_probability?.[index] ?? 0),
    wind: Math.round(data.hourly?.wind_speed_10m?.[index] ?? 0),
  };
};

const detailHoursForEventWindow = (data: OpenMeteoResponse, times: string[], input: { date: string; time: string; durationMinutes?: number }) => {
  const startMs = addMinutesToIsoHour(input.date, input.time, -120);
  const endMs = addMinutesToIsoHour(input.date, input.time, (input.durationMinutes || 90) + 120);
  const hours: WeatherHour[] = [];

  times.forEach((time, index) => {
    const currentMs = new Date(time).getTime();
    if (currentMs < startMs || currentMs > endMs) return;

    const hour = weatherHourFromData(data, times, index);
    if (hour) hours.push(hour);
  });

  return hours;
};

const daysFromNow = (date: string) => {
  const target = new Date(`${date}T12:00:00`).getTime();
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Math.round((target - today.getTime()) / 86400000);
};

async function geocode(address: string, city: string) {
  const query = [address, city, "Czech Republic"].filter(Boolean).join(", ");
  if (!geoCache.has(query)) {
    geoCache.set(query, fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`, {
      headers: { Accept: "application/json" },
    }).then(async (res) => {
      if (!res.ok) return null;
      const data = await res.json() as Array<{ lat?: string; lon?: string }>;
      const first = data[0];
      if (!first) return null;
      return { lat: Number(first.lat), lon: Number(first.lon) };
    }).catch(() => null).then((found) => {
      if (!found) geoCache.delete(query);
      return found;
    }));
  }
  return geoCache.get(query)!;
}

export async function getEventWeather(input: {
  date: string;
  time: string;
  address?: string;
  city: string;
  durationMinutes?: number;
}): Promise<WeatherResult | null> {
  const offset = daysFromNow(input.date);
  if (offset < 0 || offset > 7) return null;

  const cacheKey = `${input.date}|${input.time}|${input.durationMinutes || 90}|${input.address || ""}|${input.city}`;
  if (weatherCache.has(cacheKey)) return weatherCache.get(cacheKey)!;

  const promise = (async () => {
    // Club and hall names are often unknown to the map; the city forecast is close enough.
    const coords = await geocode(input.address || "", input.city)
      || (input.address ? await geocode("", input.city) : null);
    if (!coords) return null;

    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", String(coords.lat));
    url.searchParams.set("longitude", String(coords.lon));
    url.searchParams.set("hourly", "temperature_2m,precipitation_probability,wind_speed_10m,weather_code");
    url.searchParams.set("timezone", "Europe/Prague");
    url.searchParams.set("forecast_days", "8");

    const response = await fetch(url);
    if (!response.ok) return null;

    const data = await response.json() as OpenMeteoResponse;
    const times = data.hourly?.time || [];
    if (!times.length) return null;

    const target = toIsoHour(input.date, input.time);
    let index = times.indexOf(target);

    if (index < 0) {
      const targetMs = new Date(target).getTime();
      index = times.reduce((best, value, current) => {
        const bestDiff = Math.abs(new Date(times[best]).getTime() - targetMs);
        const currentDiff = Math.abs(new Date(value).getTime() - targetMs);
        return currentDiff < bestDiff ? current : best;
      }, 0);
    }

    const temp = Math.round(data.hourly?.temperature_2m?.[index] ?? Number.NaN);
    const rain = data.hourly?.precipitation_probability?.[index];
    const wind = Math.round(data.hourly?.wind_speed_10m?.[index] ?? 0);
    const code = Number(data.hourly?.weather_code?.[index] || 0);

    if (Number.isNaN(temp)) return null;

    const hours = detailHoursForEventWindow(data, times, input);

    return {
      icon: weatherIconFromCode(code),
      text: `${weatherIconFromCode(code)} ${temp}°C · ☔ ${rain ?? 0}% · 💨 ${wind || 0} km/h`,
      temperature: temp,
      rain: rain ?? 0,
      wind: wind || 0,
      hours,
    };
  })().catch(() => null);

  weatherCache.set(cacheKey, promise);
  // Remember forecasts, not failures: the next opening may succeed.
  void promise.then((result) => { if (!result) weatherCache.delete(cacheKey); });
  return promise;
}
