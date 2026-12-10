import { useMemo, useState, useEffect, memo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { goBackOrFallback } from "@/lib/navigation";
import { AppBar } from "@/components/AppBar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar, Moon, Sun, CheckCircle, TrendingUp, AlertCircle, ArrowLeft, MapPin, Clock, RefreshCw, Flame, Check, BookOpen, Minus, Plus, Star, Heart, Gift, Trophy, Droplet, Sparkles } from "lucide-react";
import { LayoutManager } from "@/components/LayoutManager";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useLocationState } from "@/lib/location-state";
import { AladhanAPI } from "@/lib/aladhan-api";
import { getEffectiveAladhanMethodId } from "@/lib/prayer-method-resolver";
import { IslamicRamadanAPI } from "@/lib/islamic-fasting-api";
import { useIslamicCalendar } from "@/hooks/useIslamicCalendar";
import { RamadanNotifications } from "@/lib/ramadan-notifications";
import { useLanguage } from "@/contexts/LanguageContext-new";

const RAMADAN_STORAGE = 'ramadan-data';

interface RamadanData {
  fastingDays: string[]; // Array of date strings
  quranProgress: number; // Pages read (out of 604)
  dailyQuranGoal: number;
  startDate: string; // Ramadan start date
  tarawihPrayers: string[]; // Tarawih nights completed
  charityAmount: number; // Total charity given
  goodDeeds: number; // Daily good deeds counter
  eidCountdown: number; // Days until Eid
  waterRemindersEnabled: boolean; // Water reminders after Iftar
  /** Hijri year this one-time plan was set up for; shows the button again next year. */
  planYear?: number;
}

interface NextEventCountdownProps {
  enabled: boolean;
  suhoorTime: string;
  iftarTime: string;
  onEventChange: (evt: { name: string; time: string; countdown: string } | null) => void;
}

/**
 * Self-contained countdown ticker.
 *
 * Owns its own 1/sec setInterval and only mutates `nextEvent`.  Previously
 * `RamadanMode` itself was re-rendering its ENTIRE body (cards, progress
 * bars, framer-motion variants, etc.) every second just because a 4-digit
 * number changed.  Memoizing this component isolates the 1/sec state
 * updates to just the countdown text — not the entire 12-card page.
 */
const NextEventCountdownTicker = memo(function NextEventCountdownTicker({
  enabled,
  suhoorTime,
  iftarTime,
  onEventChange,
}: NextEventCountdownProps) {
  useEffect(() => {
    if (!enabled || !suhoorTime || !iftarTime) return;

    const parseTimeToDate = (timeStr: string): Date => {
      const cleaned = timeStr.replace(/\s*\(.*?\)\s*/g, '').trim();
      const [time, period] = cleaned.split(' ');
      const [hours, minutes] = time.split(':').map(Number);
      const date = new Date();
      let hour24 = hours;
      if (period === 'PM' && hours !== 12) hour24 += 12;
      if (period === 'AM' && hours === 12) hour24 = 0;
      if (isNaN(hour24) || isNaN(minutes)) return date;
      date.setHours(hour24, minutes, 0, 0);
      return date;
    };

    const update = () => {
      const now = new Date();
      const suhoor = parseTimeToDate(suhoorTime);
      const iftar = parseTimeToDate(iftarTime);

      let next: { name: string; time: string; countdown: string } | null = null;

      if (suhoor > now) {
        const diff = suhoor.getTime() - now.getTime();
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        next = {
          name: 'Suhoor Ends',
          time: suhoorTime,
          countdown: hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`,
        };
      } else if (iftar > now) {
        const diff = iftar.getTime() - now.getTime();
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        next = {
          name: 'Iftar Time',
          time: iftarTime,
          countdown: hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`,
        };
      }

      onEventChange(next);
    };

    update();
    const handle = setInterval(update, 1000);
    return () => clearInterval(handle);
  }, [enabled, suhoorTime, iftarTime, onEventChange]);

  return null;
});

export default function RamadanMode() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [suhoorTime, setSuhoorTime] = useState<string>("");
  const [iftarTime, setIftarTime] = useState<string>("");
  const [nextEvent, setNextEvent] = useState<{ name: string; time: string; countdown: string } | null>(null);
  const [loadingTimes, setLoadingTimes] = useState(true);
  const [apiSource, setApiSource] = useState<'islamic' | 'aladhan' | 'fallback'>('islamic');

  const [fastingDuration, setFastingDuration] = useState<string>("");
  const [hijriDate, setHijriDate] = useState<string>("");
  const [dailyDua, setDailyDua] = useState<{ title: string; arabic: string; translation: string; transliteration: string; reference: string } | null>(null);
  const [dailyHadith, setDailyHadith] = useState<{ arabic: string; english: string; source: string; grade: string } | null>(null);
  const [ramadanYear, setRamadanYear] = useState<number>(1447);
  
  // Use Islamic calendar hook for accurate Ramadan detection
  const {
    isRamadan, ramadanDay, daysUntilRamadan,
    isLoading: islamicLoading, error: islamicError, islamicInfo,
    hijriDate: localHijriDate,
  } = useIslamicCalendar();

  const localHijriYear = localHijriDate ? parseInt(localHijriDate.split(' ').pop() || '', 10) : 0;

  // The Islamic API may answer late (or not at all). Keep the Hijri line in
  // sync with the locally calculated calendar whenever we are not using the
  // dedicated Ramadan API's own readable date.
  useEffect(() => {
    if (localHijriDate && apiSource !== 'islamic') setHijriDate(localHijriDate);
  }, [localHijriDate, apiSource]);
  
  const [data, setData] = useState<RamadanData>({
    fastingDays: [],
    quranProgress: 0,
    dailyQuranGoal: 20,
    startDate: new Date().toISOString(),
    tarawihPrayers: [],
    charityAmount: 0,
    goodDeeds: 0,
    eidCountdown: 30,
    waterRemindersEnabled: true,
    planYear: 0
  });
  const [currentDay, setCurrentDay] = useState(1);
  const [todayFasted, setTodayFasted] = useState(false);

  // Global location state
  const location = useLocationState();

  useEffect(() => {
    // Load saved data
    const saved = localStorage.getItem(RAMADAN_STORAGE);
    if (saved) {
      const parsed = JSON.parse(saved) as RamadanData;
      setData(parsed);

      // Update current Ramadan day from hook
      if (isRamadan && ramadanDay > 0) {
        setCurrentDay(ramadanDay);
      }

      // Check if today is fasted
      setTodayFasted(parsed.fastingDays.includes(new Date().toDateString()));
    }

    // Load dynamic prayer times
    loadRamadanTimes();
  }, []);

  const loadRamadanTimes = async () => {
    setLoadingTimes(true);
    try {
      // Try Islamic Ramadan API first
      try {
        const ramadanData = await IslamicRamadanAPI.getTodaysRamadanTimes(
          location.latitude,
          location.longitude,
          3 // Muslim World League method
        );

        if (ramadanData.fastingTime && ramadanData.fullData.status === 'success') {
          const todayFasting = ramadanData.fastingTime;
          setSuhoorTime(todayFasting.time.sahur);
          setIftarTime(todayFasting.time.iftar);
          setFastingDuration(calculateDuration(todayFasting.time.sahur, todayFasting.time.iftar));
          setHijriDate(todayFasting.hijri_readable);
          setRamadanYear(ramadanData.fullData.ramadan_year);
          setApiSource('islamic');

          // Set daily dua and hadith if available
          if (ramadanData.fullData.resource) {
            setDailyDua(ramadanData.fullData.resource.dua);
            setDailyHadith(ramadanData.fullData.resource.hadith);
          }

          // Get countdown to next event
          await updateNextEventCountdown(todayFasting.time.sahur, todayFasting.time.iftar);

          // Schedule Ramadan notifications if it's Ramadan
          if (isRamadan && ramadanDay > 0) {
            const ramadanNotifications = RamadanNotifications.getInstance();
            await ramadanNotifications.scheduleDailyRamadanNotifications(
              todayFasting.time.sahur,
              todayFasting.time.iftar,
              "22:00", // Default Isha time
              location.locationName,
              ramadanDay,
              data.waterRemindersEnabled
            );
          }
          return;
        }
      } catch (islamicError) {
        console.warn('Islamic Ramadan API failed, falling back to Aladhan API:', islamicError);
      }

      // Fallback to Aladhan API. If the Ramadan API failed, keep the year in
      // sync with the locally calculated Hijri calendar instead of the 1447
      // placeholder.
      if (localHijriYear) setRamadanYear(localHijriYear);
      setApiSource('aladhan');
      const hasValidCache = AladhanAPI.isCachedDataValid();

      if (!hasValidCache) {
        await AladhanAPI.fetchMonthlyCalendar(
          location.latitude,
          location.longitude,
          undefined,
          undefined,
          3 // Muslim World League method
        );
      }

      const result = await AladhanAPI.getTodaysPrayerTimes(location.latitude, location.longitude, 3);
      const timings = result.timings;

      setSuhoorTime(formatTime(timings.Imsak || timings.Fajr));
      setIftarTime(formatTime(timings.Maghrib));
      setFastingDuration(calculateDuration(timings.Imsak || timings.Fajr, timings.Maghrib));
      const hijri = islamicInfo?.currentDate?.hijri;
      setHijriDate(
        hijri ? `${hijri.day} ${hijri.month.en} ${hijri.year}`
          : localHijriDate || t('calculating')
      );
      setDailyDua(null);
      setDailyHadith(null);

      // Get countdown to next event (same effective calculation method as the app)
      const countdown = await AladhanAPI.getNextEventCountdown(
        location.latitude,
        location.longitude,
        getEffectiveAladhanMethodId(location.latitude, location.longitude),
        true // Ramadan mode
      );
      setNextEvent(countdown);

      // Schedule Ramadan notifications if it's Ramadan
      if (isRamadan && ramadanDay > 0) {
        const ramadanNotifications = RamadanNotifications.getInstance();
        await ramadanNotifications.scheduleDailyRamadanNotifications(
          timings.Fajr,
          timings.Maghrib,
          timings.Isha,
          location.locationName,
          ramadanDay,
          data.waterRemindersEnabled
        );
      }

    } catch (error) {
      console.error('All APIs failed, using offline calculation:', error);
      setApiSource('fallback');
      
      // Ultimate fallback to offline calculation
      const { calculatePrayerTimes } = await import('@/lib/prayer-calculator');
      const times = calculatePrayerTimes(location.latitude, location.longitude, new Date());

      setSuhoorTime(formatTimeFromDate(times.fajr));
      setIftarTime(formatTimeFromDate(times.maghrib));
      setFastingDuration(calculateDurationFromDates(times.fajr, times.maghrib));
      setHijriDate(localHijriDate || t('offlineMode'));
      if (localHijriYear) setRamadanYear(localHijriYear);
      setDailyDua(null);
      setDailyHadith(null);
    } finally {
      setLoadingTimes(false);
    }
  };

  // Helper function to update next event countdown
  const updateNextEventCountdown = async (suhoor: string, iftar: string) => {
    try {
      const now = new Date();
      const suhoorTime = parseTimeToDate(suhoor);
      const iftarTime = parseTimeToDate(iftar);

      let nextEvent: { name: string; time: string; countdown: string } | null = null;

      // Check if Suhoor is next
      if (suhoorTime > now) {
        const diff = suhoorTime.getTime() - now.getTime();
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        nextEvent = {
          name: 'Suhoor Ends',
          time: suhoor,
          countdown: hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
        };
      }
      // Check if Iftar is next
      else if (iftarTime > now) {
        const diff = iftarTime.getTime() - now.getTime();
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        nextEvent = {
          name: 'Iftar Time',
          time: iftar,
          countdown: hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
        };
      }

      setNextEvent(nextEvent);
    } catch (error) {
      console.error('Failed to update countdown:', error);
    }
  };

  // Helper function to parse time string to Date
  const parseTimeToDate = (timeStr: string): Date => {
    const cleaned = timeStr.replace(/\s*\(.*?\)\s*/g, '').trim();
    const [time, period] = cleaned.split(' ');
    const [hours, minutes] = time.split(':').map(Number);
    
    const date = new Date();
    let hour24 = hours;
    
    if (period === 'PM' && hours !== 12) hour24 += 12;
    if (period === 'AM' && hours === 12) hour24 = 0;
    
    if (isNaN(hour24) || isNaN(minutes)) return date;
    date.setHours(hour24, minutes, 0, 0);
    return date;
  };

  // Helper function to calculate duration between time strings
  const calculateDuration = (suhoorStr: string, iftarStr: string): string => {
    try {
      const suhoor = parseTimeToDate(suhoorStr);
      const iftar = parseTimeToDate(iftarStr);
      
      let diff = iftar.getTime() - suhoor.getTime();
      if (diff < 0) diff += 24 * 60 * 60 * 1000; // Add 24 hours if next day
      
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      
      return `${hours}h ${minutes}m`;
    } catch {
      return "Calculating...";
    }
  };

  // Helper function to calculate duration between Date objects
  const calculateDurationFromDates = (suhoor: Date, iftar: Date): string => {
    try {
      let diff = iftar.getTime() - suhoor.getTime();
      if (diff < 0) diff += 24 * 60 * 60 * 1000; // Add 24 hours if next day
      
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      
      return `${hours}h ${minutes}m`;
    } catch {
      return "Calculating...";
    }
  };

  // Helper function to format time from API
  const formatTime = (timeStr: string): string => {
    const cleaned = timeStr.replace(/\s*\(.*?\)\s*/g, '').trim();
    const [hours, minutes] = cleaned.split(':').map(Number);
    const date = new Date();
    if (isNaN(hours) || isNaN(minutes)) return '--:--';
    date.setHours(hours, minutes, 0, 0);

    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  // Helper function to format Date to time string
  const formatTimeFromDate = (date: Date): string => {
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  };

  // Initialize prayer times when location changes
  useEffect(() => {
    if (location.latitude && location.longitude) {
      loadRamadanTimes();
    }
  }, [location.latitude, location.longitude]);

  // Stable reference passed to <NextEventCountdownTicker />.
  // Because setNextEvent is a state setter (already identity-stable in React),
  // useCallback with empty deps produces a fixed prop for the memoized ticker
  // so its useEffect never re-subscribes unless inputs actually change.
  const handleNextEventChange = useCallback(
    (evt: { name: string; time: string; countdown: string } | null) => {
      setNextEvent(evt);
    },
    [],
  );

  const saveData = (newData: RamadanData) => {
    setData(newData);
    localStorage.setItem(RAMADAN_STORAGE, JSON.stringify(newData));
  };

  const planReady = localHijriYear > 0 && data.planYear === localHijriYear;

  /** One tap one day before Ramadan: fix the Khatm goal and enable reminders.
   *  The button hides until the same Hijri date in the following year. */
  const setupRamadanPlan = () => {
    const goal = Math.ceil(604 / 30);
    saveData({
      ...data,
      dailyQuranGoal: goal,
      waterRemindersEnabled: true,
      planYear: localHijriYear,
    });
    toast({ title: t('planSetupDone'), description: t('planSetupDesc') });
  };

  const toggleTodayFast = () => {
    const today = new Date().toDateString();
    let newFastingDays = [...data.fastingDays];

    if (todayFasted) {
      newFastingDays = newFastingDays.filter(d => d !== today);
      setTodayFasted(false);
    } else {
      newFastingDays.push(today);
      setTodayFasted(true);
    }

    saveData({ ...data, fastingDays: newFastingDays });
    toast({ title: todayFasted ? "Fast unmarked" : "Fast recorded! Mubarak!" });
  };

  const updateQuranProgress = (delta: number) => {
    const newProgress = Math.max(0, Math.min(604, data.quranProgress + delta));
    saveData({ ...data, quranProgress: newProgress });
  };

  const toggleTarawih = () => {
    const tonight = new Date().toDateString();
    let newTarawihPrayers = [...data.tarawihPrayers];

    if (newTarawihPrayers.includes(tonight)) {
      newTarawihPrayers = newTarawihPrayers.filter(d => d !== tonight);
      toast({ title: "Tarawih prayer unmarked" });
    } else {
      newTarawihPrayers.push(tonight);
      toast({ title: "Tarawih prayer recorded! May Allah accept it!" });
    }

    saveData({ ...data, tarawihPrayers: newTarawihPrayers });
  };

  const addCharity = (amount: number) => {
    const newAmount = Math.max(0, data.charityAmount + amount);
    saveData({ ...data, charityAmount: newAmount });
    if (amount > 0) {
      toast({ title: `Charity added: $${amount}`, description: "May Allah multiply your reward!" });
    }
  };

  const addGoodDeed = () => {
    const newCount = data.goodDeeds + 1;
    saveData({ ...data, goodDeeds: newCount });
    toast({ title: "Good deed recorded!", description: "Every good deed is multiplied in Ramadan!" });
  };

  const toggleWaterReminders = () => {
    const newEnabled = !data.waterRemindersEnabled;
    saveData({ ...data, waterRemindersEnabled: newEnabled });
    toast({ 
      title: newEnabled ? "Water reminders enabled!" : "Water reminders disabled",
      description: newEnabled 
        ? "You'll receive water reminders after Iftar to stay hydrated."
        : "Water reminders have been turned off."
    });
  };

  const calculateEidCountdown = () => {
    if (!isRamadan) return data.eidCountdown;
    const remainingDays = 30 - ramadanDay;
    return Math.max(0, remainingDays);
  };

  const quranPercentage = (data.quranProgress / 604) * 100;
  const juzCompleted = Math.floor(data.quranProgress / 20);
  const fastingPercentage = (data.fastingDays.length / 30) * 100;

  const resetRamadan = () => {
    const newData: RamadanData = {
      fastingDays: [],
      quranProgress: 0,
      dailyQuranGoal: 20,
      startDate: new Date().toISOString(),
      tarawihPrayers: [],
      charityAmount: 0,
      goodDeeds: 0,
      eidCountdown: 30,
      waterRemindersEnabled: data.waterRemindersEnabled
    };
    saveData(newData);
    setCurrentDay(1);
    setTodayFasted(false);
    toast({ title: "Ramadan tracker reset" });
  };

  // Prefer the live locally-calculated value when the copied state is still a
  // placeholder — the Ramadan API can answer after this page has rendered.
  // Prefer the app's locally calculated Hijri date: the Ramadan API sometimes
  // reports an older year and its text is not localised.
  const displayedHijri = localHijriDate || hijriDate;
  const displayedRamadanYear = localHijriYear || ramadanYear;

  return (
    <LayoutManager>
      <div className="min-h-screen bg-background">
        <AppBar title={t("ramadanMode") || "Ramadan Mode"} />

        <div className="max-w-lg mx-auto p-4 space-y-4">
          {/* Header */}
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => goBackOrFallback(navigate, '/dashboard')} className="rounded-full">
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div className="flex-1">
              <h1 className="text-xl font-bold font-arabic">رمضان مبارك</h1>
              <p className="text-sm text-muted-foreground">{t('ramadanMubarak')}</p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-primary">{t('day')} {currentDay}</p>
              <p className="text-xs text-muted-foreground">{t('ofLabel')} 30</p>
            </div>
          </div>

          {/* Ramadan Status */}
          {!islamicLoading && (
            <>
              <Card className={`p-4 ${isRamadan || (!isRamadan && daysUntilRamadan >= 1 && daysUntilRamadan <= 30) ? 'bg-gradient-to-br from-green-500/20 to-green-600/5 border-green-500/20' : 'bg-muted/30'}`}>
                <div className="text-center space-y-2">
                                    
                  {isRamadan ? (
                    <>
                      <div className="flex items-center justify-center gap-2">
                        <Moon className="w-5 h-5 text-green-500" />
                        <p className="font-semibold text-green-600 dark:text-green-400">{t('ramadanActive')}</p>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {t('day')} {ramadanDay} {t('ofLabel')} 30
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {localHijriDate || `${islamicInfo?.currentDate.hijri.day ?? ''} ${islamicInfo?.currentDate.hijri.month.en ?? ''} ${islamicInfo?.currentDate.hijri.year ?? ''}`}
                      </p>
                    </>
                  ) : daysUntilRamadan >= 1 && daysUntilRamadan <= 30 ? (
                    <>
                      <div className="flex items-center justify-center gap-2">
                        <Moon className="w-5 h-5 text-green-500" />
                        <p className="font-semibold text-green-600 dark:text-green-400">
                          {t('ramadan')} {t('beginsIn')} {daysUntilRamadan} {t(daysUntilRamadan === 1 ? 'day' : 'days')}
                        </p>
                      </div>
                      {islamicInfo && (
                        <p className="text-xs text-muted-foreground">
                          {t('currentLabel')} {localHijriDate || `${islamicInfo.currentDate.hijri.day} ${islamicInfo.currentDate.hijri.month.en}`}
                        </p>
                      )}
                      <div className="pt-2 space-y-1.5 text-left">
                        <p className="text-xs font-medium text-muted-foreground">{t('getReady')}</p>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Moon className="w-3.5 h-3.5 text-green-500 shrink-0" />
                          <span>{t('adjustSleepHint')}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <BookOpen className="w-3.5 h-3.5 text-green-500 shrink-0" />
                          <span>{t('quranGoal')} ({data.dailyQuranGoal} {t('pagesPerDay')})</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Heart className="w-3.5 h-3.5 text-green-500 shrink-0" />
                          <span>{t('fitranaHint')}</span>
                        </div>
                        {daysUntilRamadan === 1 && !planReady && (
                          <Button onClick={setupRamadanPlan} className="w-full mt-3 rounded-xl">
                            {t('setupRamadanPlan')}
                          </Button>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-center gap-2">
                        <Calendar className="w-5 h-5 text-muted-foreground" />
                        <p className="font-semibold text-muted-foreground">{t('ramadanNotStarted')}</p>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {daysUntilRamadan > 0
                          ? `${t('ramadan')} ${t('beginsIn')} ${daysUntilRamadan} ${t('days')}`
                          : t('checkCalendar')}
                      </p>
                      {islamicInfo && (
                        <p className="text-xs text-muted-foreground">
                          {t('currentLabel')} {localHijriDate || `${islamicInfo.currentDate.hijri.day} ${islamicInfo.currentDate.hijri.month.en}`}
                        </p>
                      )}
                      {islamicInfo?.hijriMonth === 12 && (
                        <div className="flex items-center justify-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-yellow-500" />
                          <p className="text-xs text-yellow-600 dark:text-yellow-400">{t('eidAdhaSoon')}</p>
                        </div>
                      )}
                    </>
                  )}
                  {islamicError && (
                    <p className="text-xs text-red-500">
                      {t('calendarUnavailable')}
                    </p>
                  )}
                </div>
              </Card>

              {/* Last Ten Nights — Laylat al-Qadr focus */}
              {isRamadan && ramadanDay >= 21 && (
                <Card className="p-4 bg-gradient-to-br from-violet-500/20 to-primary/5 border-violet-500/30">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-5 h-5 text-violet-500" />
                      <p className="font-semibold text-violet-700 dark:text-violet-300">{t('lastTenNights')}</p>
                    </div>
                    <p className="text-2xl font-bold text-violet-700 dark:text-violet-300">
                      {t('nightOfTen').replace('{n}', String(ramadanDay - 20))}
                    </p>
                    <p className="text-sm text-muted-foreground">{t('seekLaylatAlQadr')}</p>
                  </div>
                </Card>
              )}

              {/* Eid Countdown */}
              {isRamadan && (
                <Card className="p-4 bg-gradient-to-br from-yellow-500/20 to-orange-600/5 border-yellow-500/20">
                  <div className="text-center space-y-2">
                    <div className="flex items-center justify-center gap-2">
                      <Gift className="w-5 h-5 text-yellow-500" />
                      <p className="font-semibold text-yellow-600 dark:text-yellow-400">{t('eidCountdown')}</p>
                    </div>
                    <p className="text-3xl font-bold text-yellow-600 dark:text-yellow-400">
                      {calculateEidCountdown()}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      days until Eid al-Fitr
                    </p>
                    <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
                      <Star className="w-3 h-3" />
                      <span>{t('prepareCelebration')}</span>
                      <Star className="w-3 h-3" />
                    </div>
                  </div>
                </Card>
              )}
            </>
          )}

          {/* Location Info */}
          <Card className="p-3 bg-muted/30">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <MapPin className="w-4 h-4" />
              <span>{t('locationLabel')} {location.locationName}</span>
            </div>
          </Card>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Card className="p-4 bg-gradient-to-br from-blue-500/20 to-blue-600/5 border-blue-500/20">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-blue-500/20 flex items-center justify-center">
                    <Moon className="w-6 h-6 text-blue-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">{t('suhoorEnds')}</p>
                    <p className="text-xl font-bold">
                      {loadingTimes ? "--:--" : suhoorTime || "--:--"}
                    </p>
                  </div>
                </div>
              </Card>

              <Card className="p-4 bg-gradient-to-br from-orange-500/20 to-orange-600/5 border-orange-500/20">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-orange-500/20 flex items-center justify-center">
                    <Sun className="w-6 h-6 text-orange-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">{t('iftarTime')}</p>
                    <p className="text-xl font-bold">
                      {loadingTimes ? "--:--" : iftarTime || "--:--"}
                    </p>
                  </div>
                </div>
              </Card>
            </div>

            {/* Fasting Duration */}
            {fastingDuration && (
              <Card className="p-3 bg-muted/30">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-muted-foreground" />
                    <span className="text-sm font-medium">{t('fastingDuration')}</span>
                  </div>
                  <span className="text-sm font-bold text-primary">{fastingDuration}</span>
                </div>
              </Card>
            )}

            {/* Hijri Date */}
            {displayedHijri && (
              <Card className="p-3 bg-muted/30">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-muted-foreground" />
                    <span className="text-sm font-medium">{t('hijriDate')}</span>
                  </div>
                  <span className="text-sm text-muted-foreground">{displayedHijri}</span>
                </div>
              </Card>
            )}

            {/* API Source Indicator */}
            <Card className="p-3 bg-muted/30">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${
                    apiSource === 'islamic' ? 'bg-green-500' : 
                    apiSource === 'aladhan' ? 'bg-blue-500' : 'bg-orange-500'
                  }`} />
                  <span className="text-sm font-medium">{t('dataSource')}</span>
                </div>
                <div className="text-right">
                  <span className={`text-xs capitalize block ${
                    apiSource === 'islamic' ? 'text-green-600' : 
                    apiSource === 'aladhan' ? 'text-blue-600' : 'text-orange-600'
                  }`}>
                    {apiSource === 'islamic' ? t('islamicApi') : 
                     apiSource === 'aladhan' ? t('aladhanApi') : t('offlineMode')}
                  </span>
                  {displayedRamadanYear && (
                    <span className="text-xs text-muted-foreground block">
                      {t('ramadan')} {displayedRamadanYear} {t('hijriEra')}
                    </span>
                  )}
                </div>
              </div>
            </Card>

            {/* Next Event Countdown */}
            {nextEvent && (
              <Card className="p-4 bg-gradient-to-r from-primary/10 to-primary/5 border-primary/20">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center">
                      <Clock className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-primary">{nextEvent.name === 'Iftar' ? t('iftar') : t('suhoorEnds')}</p>
                      <p className="text-xs text-muted-foreground">{t('inCountdownLabel')} {nextEvent.countdown}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold text-primary">{nextEvent.time}</p>
                  </div>
                </div>
              </Card>
            )}

            {/* Refresh Button */}
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                IslamicRamadanAPI.clearCache();
                AladhanAPI.clearCachedData();
                loadRamadanTimes();
              }}
              disabled={loadingTimes}
            >
              {loadingTimes ? (
                <>
                  <RefreshCw className="w-4 h-4 ms-2 animate-spin" />
                  Updating Times...
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4 ms-2" />
                  {t('refreshRamadanTimes')}
                </>
              )}
            </Button>
          </div>

          {/* Fasting Tracker */}
          <Card className="p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flame className="w-5 h-5 text-primary" />
                <span className="font-medium">{t('fastingProgress')}</span>
              </div>
              <span className="text-sm text-muted-foreground">{data.fastingDays.length}/30 {t('days')}</span>
            </div>

            <Progress value={fastingPercentage} className="h-3" />

            <div className="grid grid-cols-10 gap-1">
              {Array.from({ length: 30 }).map((_, i) => {
                const dayDate = new Date(data.startDate);
                dayDate.setDate(dayDate.getDate() + i);
                const isFasted = data.fastingDays.includes(dayDate.toDateString());
                const isToday = i + 1 === currentDay;

                return (
                  <div
                    key={i}
                    className={`aspect-square rounded flex items-center justify-center text-xs font-medium ${isFasted
                      ? 'bg-green-500 text-white'
                      : isToday
                        ? 'bg-primary/20 text-primary border-2 border-primary'
                        : 'bg-muted'
                      }`}
                  >
                    {i + 1}
                  </div>
                );
              })}
            </div>

            <Button
              className="w-full"
              variant={todayFasted ? "outline" : "default"}
              onClick={toggleTodayFast}
            >
              {todayFasted ? (
                <>
                  <Check className="w-4 h-4 ms-2" />
                  Today Fasted ✓
                </>
              ) : (
                t('markTodayFasted')
              )}
            </Button>
          </Card>

          {/* Daily Dua */}
          {dailyDua && (
            <Card className="p-4 space-y-4 bg-gradient-to-br from-green-500/10 to-green-600/5 border-green-500/20">
              <div className="flex items-center gap-2 mb-3">
                <BookOpen className="w-5 h-5 text-green-600" />
                <span className="font-medium text-green-600">{t('dailyDua')}</span>
              </div>
              
              <div className="space-y-3">
                <div>
                  <h4 className="text-sm font-semibold text-green-700 mb-2">{dailyDua.title}</h4>
                  <p className="text-right text-lg arabic-text leading-loose mb-2" dir="rtl">
                    {dailyDua.arabic}
                  </p>
                </div>
                
                <div className="text-xs text-muted-foreground space-y-1">
                  <p><strong>{t('transliterationLabel')}</strong> {dailyDua.transliteration}</p>
                  <p><strong>{t('translationLabel2')}</strong> {dailyDua.translation}</p>
                  <p><strong>{t('referenceLabel')}</strong> {dailyDua.reference}</p>
                </div>
              </div>
            </Card>
          )}

          {/* Daily Hadith */}
          {dailyHadith && (
            <Card className="p-4 space-y-4 bg-gradient-to-br from-blue-500/10 to-blue-600/5 border-blue-500/20">
              <div className="flex items-center gap-2 mb-3">
                <BookOpen className="w-5 h-5 text-blue-600" />
                <span className="font-medium text-blue-600">{t('dailyHadith')}</span>
              </div>
              
              <div className="space-y-3">
                <div>
                  <p className="text-right text-lg arabic-text leading-loose mb-2" dir="rtl">
                    {dailyHadith.arabic}
                  </p>
                </div>
                
                <div className="text-xs text-muted-foreground space-y-1">
                  <p><strong>{t('englishLabel')}</strong> {dailyHadith.english}</p>
                  <p><strong>{t('sourceLabel')}</strong> {dailyHadith.source}</p>
                  <p><strong>{t('gradeLabel')}</strong> {dailyHadith.grade}</p>
                </div>
              </div>
            </Card>
          )}
          <Card className="p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Star className="w-5 h-5 text-primary" />
                <span className="font-medium">{t('tarawihPrayers')}</span>
              </div>
              <span className="text-sm text-muted-foreground">{data.tarawihPrayers.length}/30 {t('nights')}</span>
            </div>

            <Progress value={(data.tarawihPrayers.length / 30) * 100} className="h-3" />

            <div className="grid grid-cols-10 gap-1">
              {Array.from({ length: 30 }).map((_, i) => {
                const nightDate = new Date(data.startDate);
                nightDate.setDate(nightDate.getDate() + i);
                const isCompleted = data.tarawihPrayers.includes(nightDate.toDateString());
                const isTonight = i + 1 === currentDay;

                return (
                  <div
                    key={i}
                    className={`aspect-square rounded flex items-center justify-center text-xs font-medium ${isCompleted
                      ? 'bg-purple-500 text-white'
                      : isTonight
                        ? 'bg-primary/20 text-primary border-2 border-primary'
                        : 'bg-muted'
                      }`}
                  >
                    {i + 1}
                  </div>
                );
              })}
            </div>

            <Button
              className="w-full"
              variant={data.tarawihPrayers.includes(new Date().toDateString()) ? "outline" : "default"}
              onClick={toggleTarawih}
            >
              {data.tarawihPrayers.includes(new Date().toDateString()) ? (
                <>
                  <Check className="w-4 h-4 ms-2" />
                  Tonight Tarawih ✓
                </>
              ) : (
                <>
                  <Star className="w-4 h-4 ms-2" />
                  {t('markTonightTarawih')}
                </>
              )}
            </Button>
          </Card>

          {/* Water Reminders Settings */}
          <Card className="p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Droplet className="w-5 h-5 text-blue-500" />
                <span className="font-medium">{t('waterReminders')}</span>
              </div>
              <Switch
                checked={data.waterRemindersEnabled}
                onCheckedChange={toggleWaterReminders}
              />
            </div>
            
            <div className="text-sm text-muted-foreground space-y-2">
              <p>💧 <strong>{t('afterIftar')}</strong></p>
              <ul className="ms-4 space-y-1 text-xs">
                {['water15','water30','water45','water60','water90','water120','water150','water180'].map(k => <li key={k}>• {t(k)}</li>)}
              </ul>

              <p className="mt-3">🌙 <strong>{t('beforeSuhoor')}</strong></p>
              <ul className="ms-4 space-y-1 text-xs">
                <li>• {t('waterSuhoor')}</li>
              </ul>

              <p className="mt-3 text-xs text-muted-foreground">
                {t('waterHint')}
              </p>
            </div>
          </Card>

          {/* Charity & Good Deeds */}
          <div className="grid grid-cols-2 gap-3">
            <Card className="p-4 bg-gradient-to-br from-green-500/20 to-green-600/5 border-green-500/20">
              <div className="flex items-center gap-2 mb-3">
                <Heart className="w-5 h-5 text-green-500" />
                <span className="font-medium text-green-600 dark:text-green-400">{t('charityLabel')}</span>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-green-600 dark:text-green-400">${data.charityAmount}</p>
                <p className="text-xs text-muted-foreground mb-3">{t('totalGiven')}</p>
                <div className="flex gap-1">
                  <Button variant="outline" size="sm" onClick={() => addCharity(-10)} disabled={data.charityAmount < 10}>
                    -$10
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => addCharity(10)}>
                    +$10
                  </Button>
                </div>
              </div>
            </Card>

            <Card className="p-4 bg-gradient-to-br from-blue-500/20 to-blue-600/5 border-blue-500/20">
              <div className="flex items-center gap-2 mb-3">
                <Trophy className="w-5 h-5 text-blue-500" />
                <span className="font-medium text-blue-600 dark:text-blue-400">{t('goodDeeds')}</span>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{data.goodDeeds}</p>
                <p className="text-xs text-muted-foreground mb-3">{t('thisRamadan')}</p>
                <Button variant="outline" size="sm" onClick={addGoodDeed} className="w-full">
                  {t('addDeed')}
                </Button>
              </div>
            </Card>
          </div>
          <Card className="p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-primary" />
                <span className="font-medium">{t('ramadanNotifQuranTitle')}</span>
              </div>
              <span className="text-sm text-muted-foreground">Juz {juzCompleted}/30</span>
            </div>

            <Progress value={quranPercentage} className="h-3" />

            <div className="flex items-center justify-between">
              <div>
                <p className="text-3xl font-bold text-primary">{data.quranProgress}</p>
                <p className="text-xs text-muted-foreground">{t('pagesRead')}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => updateQuranProgress(-1)}
                  disabled={data.quranProgress <= 0}
                >
                  <Minus className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => updateQuranProgress(1)}
                >
                  <Plus className="w-4 h-4" />
                </Button>
                <Button
                  variant="default"
                  onClick={() => updateQuranProgress(data.dailyQuranGoal)}
                >
                  +{data.dailyQuranGoal}
                </Button>
              </div>
            </div>

            <p className="text-xs text-muted-foreground text-center">
              {t('dailyGoalLabel')} {data.dailyQuranGoal} {t('pagesLabel')} ({t('pagesPerDay')} {t('toFinish')})
            </p>
          </Card>

          {/* Ramadan Progress Summary */}
          <Card className="p-4 bg-gradient-to-br from-primary/10 to-primary/5 border-primary/20">
            <div className="flex items-center gap-2 mb-4">
              <Trophy className="w-5 h-5 text-primary" />
              <span className="font-medium text-primary">{t('ramadanProgress')}</span>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div className="text-center">
                <div className="text-2xl font-bold text-green-500">
                  {Math.round((data.fastingDays.length / 30) * 100)}%
                </div>
                <p className="text-xs text-muted-foreground">{t('fastingLabel')}</p>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-purple-500">
                  {Math.round((data.tarawihPrayers.length / 30) * 100)}%
                </div>
                <p className="text-xs text-muted-foreground">{t('tarawihLabel')}</p>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-blue-500">
                  {Math.round(quranPercentage)}%
                </div>
                <p className="text-xs text-muted-foreground">{t('quran')}</p>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-yellow-500">
                  {data.goodDeeds}
                </div>
                <p className="text-xs text-muted-foreground">{t('goodDeeds')}</p>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-primary/20">
              <p className="text-center text-sm text-muted-foreground">
                "Whoever fasts Ramadan out of faith and hope for reward, their past sins will be forgiven."
              </p>
              <p className="text-center text-xs text-muted-foreground mt-1">
                - Prophet Muhammad ﷺ
              </p>
            </div>
          </Card>
          <Card className="p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-primary" />
              <span className="font-medium">{t('ramadanCalendar')}</span>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, i) => (
                <div key={i} className="text-xs text-muted-foreground font-medium py-1">{day}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {/* Calculate starting day offset */}
              {Array.from({ length: new Date(data.startDate).getDay() }).map((_, i) => (
                <div key={`empty-${i}`} className="aspect-square" />
              ))}
              {Array.from({ length: 30 }).map((_, i) => {
                const dayDate = new Date(data.startDate);
                dayDate.setDate(dayDate.getDate() + i);
                const isFasted = data.fastingDays.includes(dayDate.toDateString());
                const isToday = i + 1 === currentDay;

                return (
                  <div
                    key={i}
                    className={`aspect-square rounded-full flex items-center justify-center text-xs ${isFasted
                      ? 'bg-green-500 text-white'
                      : isToday
                        ? 'bg-primary text-primary-foreground'
                        : i + 1 < currentDay
                          ? 'bg-muted text-muted-foreground'
                          : 'text-foreground'
                      }`}
                  >
                    {i + 1}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Reset */}
          <Button variant="outline" className="w-full" onClick={resetRamadan}>
            Reset Ramadan Tracker
          </Button>
        </div>
      </div>

      {/*
        Memoized 1/sec countdown ticker.  Lives in its own component so its
        setInterval-triggered setState only re-renders the countdown bits of
        the page (the card that shows "Next Event: 3h 22m"), NOT the 12+
        framer-motion cards that make up the rest of RamadanMode.
      */}
      <NextEventCountdownTicker
        enabled={isRamadan}
        suhoorTime={suhoorTime}
        iftarTime={iftarTime}
        onEventChange={handleNextEventChange}
      />
    </LayoutManager>
  );
}
