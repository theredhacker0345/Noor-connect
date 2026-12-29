import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'C:/Users/Ubaid/Downloads/projects/noor connect/Noor-connect';
const OUT_ASSETS = path.join(ROOT, 'assets/screenshots');
const OUT_FASTLANE = path.join(ROOT, 'fastlane/metadata/android/en-US/images/phoneScreenshots');
const BASE = 'http://127.0.0.1:8080';

const shots = [
  ['1_home.png', '/', 3500],
  ['2_quran.png', '/quran', 3500],
  ['3_qibla.png', '/qibla', 3000],
  ['4_hadith.png', '/hadith-collections', 3500],
  ['5_quiz.png', '/quiz', 3500],
  ['6_services.png', '/services', 3000],
  ['7_settings.png', '/profile', 3500],
  ['8_prayer-stats.png', '/prayer-stats', 3500],
  ['9_radio.png', '/quran-radio', 3500],
  ['10_ramadan.png', '/ramadan', 3500],
  ['11_nasheeds.png', '/nasheeds', 4000],
];

const browser = await chromium.launch({
  executablePath: `${process.env.LOCALAPPDATA}/ms-playwright/chromium-1259/chrome-win64/chrome.exe`,
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  colorScheme: 'dark',
  geolocation: { latitude: 51.5074, longitude: -0.1278 },
  permissions: ['geolocation'],
});

const locationRecord = {
  city: 'London',
  country: 'United Kingdom',
  latitude: 51.5074456,
  longitude: -0.1277653,
  locationName: 'London, United Kingdom',
  source: 'manual',
  timeZone: 'Europe/London',
  timestamp: new Date().toISOString(),
};

await context.addInitScript((loc) => {
  try {
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('app-language', 'en');
    localStorage.setItem('location-storage', JSON.stringify(loc));
  } catch {}
}, locationRecord);

const page = await context.newPage();

// Warm-up: dismiss the Android banner once and make sure dark theme is applied.
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3500);
try {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /maybe later/i.test(x.textContent || ''));
    if (b) b.click();
  });
} catch {}
await page.waitForTimeout(800);

fs.mkdirSync(OUT_ASSETS, { recursive: true });
fs.mkdirSync(OUT_FASTLANE, { recursive: true });

for (const [name, route, settle] of shots) {
  await page.goto(BASE + route, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(settle);
  // Dismiss the "Get the Android App" prompt if it appears on this route.
  try {
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /maybe later/i.test(x.textContent || ''));
      if (b) b.click();
    });
  } catch {}
  await page.waitForTimeout(400);
  const file = path.join(OUT_ASSETS, name);
  await page.screenshot({ path: file, type: 'png' });
  fs.copyFileSync(file, path.join(OUT_FASTLANE, name));
  console.log('captured', name, route);
}

await browser.close();
