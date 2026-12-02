import { describe, expect, it } from 'vitest';
import { calculatePrayerTimes } from './prayer-calculator';

describe('offline prayer times', () => {
  it('computes an ordered prayer day for Makkah', () => {
    const times = calculatePrayerTimes(
      21.4225, 39.8262, new Date(2026, 0, 1, 12), 'MuslimWorldLeague'
    );
    for (const key of ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const) {
      expect(times[key]).toBeInstanceOf(Date);
      expect(Number.isNaN(times[key].getTime())).toBe(false);
    }
    expect(times.fajr.getTime()).toBeLessThan(times.sunrise.getTime());
    expect(times.sunrise.getTime()).toBeLessThan(times.dhuhr.getTime());
    expect(times.dhuhr.getTime()).toBeLessThan(times.asr.getTime());
    expect(times.asr.getTime()).toBeLessThan(times.maghrib.getTime());
    expect(times.maghrib.getTime()).toBeLessThan(times.isha.getTime());
  });

  it('changes Asr with the madhab stored in settings', () => {
    localStorage.setItem('madhab', 'shafi');
    const shafi = calculatePrayerTimes(51.5, -0.12, new Date(2026, 5, 1, 12), 'MuslimWorldLeague');
    localStorage.setItem('madhab', 'hanafi');
    const hanafi = calculatePrayerTimes(51.5, -0.12, new Date(2026, 5, 1, 12), 'MuslimWorldLeague');
    localStorage.removeItem('madhab');
    expect(hanafi.asr.getTime()).toBeGreaterThan(shafi.asr.getTime());
  });
});
