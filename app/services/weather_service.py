from datetime import datetime
from zoneinfo import ZoneInfo

import requests


class WeatherService:
    """Fetch current conditions and today's rain outlook from Open-Meteo."""

    LATITUDE = 16.79
    LONGITUDE = 96.17
    LOCATION = "Mingalartaungnyunt, Yangon"
    TIMEZONE = "Asia/Yangon"
    API_URL = "https://api.open-meteo.com/v1/forecast"

    WEATHER_CODES = {
        0: "Clear sky",
        1: "Mainly clear",
        2: "Partly cloudy",
        3: "Overcast",
        45: "Fog",
        48: "Depositing rime fog",
        51: "Light drizzle",
        53: "Moderate drizzle",
        55: "Dense drizzle",
        56: "Light freezing drizzle",
        57: "Dense freezing drizzle",
        61: "Slight rain",
        63: "Moderate rain",
        65: "Heavy rain",
        66: "Light freezing rain",
        67: "Heavy freezing rain",
        71: "Slight snow",
        73: "Moderate snow",
        75: "Heavy snow",
        77: "Snow grains",
        80: "Slight rain showers",
        81: "Moderate rain showers",
        82: "Violent rain showers",
        85: "Slight snow showers",
        86: "Heavy snow showers",
        95: "Thunderstorm",
        96: "Thunderstorm with slight hail",
        99: "Thunderstorm with heavy hail",
    }

    @classmethod
    def get_current_weather(cls):
        params = {
            "latitude": cls.LATITUDE,
            "longitude": cls.LONGITUDE,
            "current": (
                "temperature_2m,relative_humidity_2m,apparent_temperature,"
                "is_day,precipitation,rain,weather_code,wind_speed_10m"
            ),
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
            "forecast_days": 1,
            "timezone": cls.TIMEZONE,
        }
        response = requests.get(cls.API_URL, params=params, timeout=8)
        response.raise_for_status()
        payload = response.json()

        current = payload.get("current") or {}
        daily = payload.get("daily") or {}
        if not current or current.get("temperature_2m") is None:
            raise RuntimeError("Weather data is temporarily unavailable.")

        local_now = datetime.now(ZoneInfo(cls.TIMEZONE))
        time_label = local_now.strftime("%I:%M %p").lstrip("0")
        code = current.get("weather_code")
        condition = cls.WEATHER_CODES.get(code, "Unknown conditions")

        def first_value(key):
            values = daily.get(key) or []
            return values[0] if values else None

        rain_chance = first_value("precipitation_probability_max")
        high = first_value("temperature_2m_max")
        low = first_value("temperature_2m_min")

        rain_text = (
            f"{rain_chance}% chance of rain today"
            if rain_chance is not None
            else "Rain probability is unavailable"
        )
        range_text = (
            f"Today's high is {round(high)} degrees and low is {round(low)} degrees"
            if high is not None and low is not None
            else "Today's high and low are unavailable"
        )

        speech = (
            f"Current weather in {cls.LOCATION}, at {time_label}. "
            f"{condition}. Temperature {round(current['temperature_2m'])} degrees Celsius, "
            f"feels like {round(current.get('apparent_temperature', current['temperature_2m']))} degrees. "
            f"{rain_text}. Humidity {current.get('relative_humidity_2m', 'unknown')} percent. "
            f"Wind speed {round(current.get('wind_speed_10m', 0))} kilometres per hour. "
            f"{range_text}."
        )

        display = (
            f"**Current weather — {cls.LOCATION}**\n\n"
            f"- **Conditions:** {condition}\n"
            f"- **Temperature:** {round(current['temperature_2m'])}°C "
            f"(feels like {round(current.get('apparent_temperature', current['temperature_2m']))}°C)\n"
            f"- **Today's rain chance:** {rain_chance if rain_chance is not None else 'Unavailable'}"
            f"{'%' if rain_chance is not None else ''}\n"
            f"- **Humidity:** {current.get('relative_humidity_2m', 'Unavailable')}%"
            f"\n- **Wind:** {round(current.get('wind_speed_10m', 0))} km/h\n"
            f"- **Today's temperature range:** "
            f"{round(low)}°C – {round(high)}°C"
            if high is not None and low is not None
            else f"**Current weather — {cls.LOCATION}**\n\n"
                 f"- **Conditions:** {condition}\n"
                 f"- **Temperature:** {round(current['temperature_2m'])}°C\n"
                 f"- **Today's rain chance:** {rain_chance if rain_chance is not None else 'Unavailable'}"
                 f"{'%' if rain_chance is not None else ''}\n"
                 f"- **Humidity:** {current.get('relative_humidity_2m', 'Unavailable')}%\n"
                 f"- **Wind:** {round(current.get('wind_speed_10m', 0))} km/h"
        )
        display += f"\n- **Local time:** {time_label}"

        return {
            "location": cls.LOCATION,
            "condition": condition,
            "temperature_c": current["temperature_2m"],
            "feels_like_c": current.get("apparent_temperature"),
            "humidity_percent": current.get("relative_humidity_2m"),
            "wind_kmh": current.get("wind_speed_10m"),
            "rain_probability_percent": rain_chance,
            "high_c": high,
            "low_c": low,
            "local_time": time_label,
            "response": display,
            "speech": speech,
        }
