import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, Minus, Target, TrendingUp, Calendar, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { AppBar } from "@/components/AppBar";
import { LayoutManager } from "@/components/LayoutManager";
import { useToast } from "@/hooks/use-toast";
import { goBackOrFallback } from "@/lib/navigation";
import { useLanguage } from "@/contexts/LanguageContext-new";
import { useI18n } from "@/hooks/useI18n";
import { 
  getQazaPrayers, 
  addQazaPrayer, 
  completeQazaPrayer, 
  setQazaCount,
  clearAllQaza,
  addQazaHistoryEntry,
  getQazaHistory,
  getQazaDailyGoal,
  setQazaDailyGoal,
  getTodayQazaCompleted,
  type PrayerName 
} from "@/lib/qaza-tracker";

const PRAYERS: { name: PrayerName; labelKey: string; arabicLabel: string }[] = [
  { name: "fajr", labelKey: "fajr", arabicLabel: "الفجر" },
  { name: "dhuhr", labelKey: "dhuhr", arabicLabel: "الظهر" },
  { name: "asr", labelKey: "asr", arabicLabel: "العصر" },
  { name: "maghrib", labelKey: "maghrib", arabicLabel: "المغرب" },
  { name: "isha", labelKey: "isha", arabicLabel: "العشاء" },
];

interface QazaHistory {
  date: string;
  completed: number;
  prayer: PrayerName;
}

export default function QazaPage() {
  const { t } = useLanguage();
  const { t: ti } = useI18n();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [qazaCounts, setQazaCounts] = useState<Record<PrayerName, number>>(getQazaPrayers());
  const [dailyGoal, setDailyGoal] = useState(getQazaDailyGoal());
  const [todayCompleted, setTodayCompleted] = useState(getTodayQazaCompleted());
  const [history, setHistory] = useState<QazaHistory[]>(getQazaHistory() as QazaHistory[]);
  const [editingPrayer, setEditingPrayer] = useState<PrayerName | null>(null);
  const [editValue, setEditValue] = useState("");

  useEffect(() => {
    loadQazaData();

    const handleQazaUpdate = () => {
      setQazaCounts(getQazaPrayers());
    };
    window.addEventListener('qaza-updated', handleQazaUpdate);
    return () => window.removeEventListener('qaza-updated', handleQazaUpdate);
  }, []);

  const loadQazaData = () => {
    setQazaCounts(getQazaPrayers());
    setDailyGoal(getQazaDailyGoal());
    setHistory(getQazaHistory() as QazaHistory[]);
    setTodayCompleted(getTodayQazaCompleted());
  };

  const totalQaza = Object.values(qazaCounts).reduce((a, b) => a + b, 0);
  const goalProgress = Math.min((todayCompleted / dailyGoal) * 100, 100);

  const handleAdd = (prayer: PrayerName, count: number = 1) => {
    addQazaPrayer(prayer, count);
    setQazaCounts(getQazaPrayers());
    toast({ title: String(ti('addedQaza', { count, prayer: t(prayer) })) });
  };

  const handleComplete = (prayer: PrayerName) => {
    if (qazaCounts[prayer] <= 0) return;
    
    completeQazaPrayer(prayer, 1);
    addQazaHistoryEntry(prayer);
    setQazaCounts(getQazaPrayers());
    setHistory(getQazaHistory() as QazaHistory[]);
    setTodayCompleted(getTodayQazaCompleted());
    toast({ title: String(ti('completedQaza', { prayer: t(prayer) })), description: t('keepUpGoodWork') });
  };

  const handleSetCount = (prayer: PrayerName) => {
    const count = parseInt(editValue);
    if (isNaN(count) || count < 0) {
      toast({ title: t('invalidNumber'), variant: "destructive" });
      return;
    }
    setQazaCount(prayer, count);
    setQazaCounts(getQazaPrayers());
    setEditingPrayer(null);
    setEditValue("");
    toast({ title: String(ti('setQazaTo', { prayer: t(prayer), count })) });
  };

  const handleGoalChange = (goal: number) => {
    setDailyGoal(goal);
    setQazaDailyGoal(goal);
  };

  const handleReset = () => {
    clearAllQaza();
    setQazaCounts(getQazaPrayers());
    setHistory([]);
    setTodayCompleted(0);
    toast({ title: t('allQazaReset'), description: t('startingFresh') });
  };

  // Calculate stats
  const last7Days = history.filter(h => {
    const date = new Date(h.date);
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    return date >= weekAgo;
  });
  const weeklyTotal = last7Days.reduce((sum, h) => sum + h.completed, 0);

  return (
    <LayoutManager>
      <div className="min-h-screen bg-background">
        <AppBar title={t("qazaTracker") || "Qada Tracker"} />
      
      <div className="max-w-lg mx-auto p-4 space-y-4">
        {/* Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => goBackOrFallback(navigate, '/dashboard')} className="rounded-full">
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex-1">
            <h1 className="text-xl font-bold">{t('qazaManagement')}</h1>
            <p className="text-sm text-muted-foreground">{t('trackMissedPrayersDesc')}</p>
          </div>
        </div>

        {/* Stats Overview */}
        <div className="grid grid-cols-3 gap-3">
          <Card className="p-3 text-center">
            <div className="text-2xl font-bold text-primary">{totalQaza}</div>
            <div className="text-xs text-muted-foreground">{t('totalQaza')}</div>
          </Card>
          <Card className="p-3 text-center">
            <div className="text-2xl font-bold text-green-500">{todayCompleted}</div>
            <div className="text-xs text-muted-foreground">{t('today')}</div>
          </Card>
          <Card className="p-3 text-center">
            <div className="text-2xl font-bold text-blue-500">{weeklyTotal}</div>
            <div className="text-xs text-muted-foreground">{t('thisWeek')}</div>
          </Card>
        </div>

        {/* Daily Goal */}
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-primary" />
              <span className="font-medium">{t('dailyGoal')}</span>
            </div>
            <div className="flex items-center gap-2">
              <Button 
                variant="outline" 
                size="icon" 
                className="h-8 w-8"
                onClick={() => handleGoalChange(Math.max(1, dailyGoal - 1))}
              >
                <Minus className="w-4 h-4" />
              </Button>
              <span className="w-8 text-center font-bold">{dailyGoal}</span>
              <Button 
                variant="outline" 
                size="icon" 
                className="h-8 w-8"
                onClick={() => handleGoalChange(dailyGoal + 1)}
              >
                <Plus className="w-4 h-4" />
              </Button>
            </div>
          </div>
          <Progress value={goalProgress} className="h-2" />
          <p className="text-xs text-muted-foreground text-center">
            {String(ti('prayersMadeUpToday', { done: todayCompleted, goal: dailyGoal }))}
          </p>
        </Card>

        {/* Prayer Counts */}
        <div className="space-y-2">
          <h2 className="font-semibold flex items-center gap-2">
            <Calendar className="w-4 h-4" />
            {t('prayersToMakeUp')}
          </h2>
          
          {PRAYERS.map(prayer => (
            <Card key={prayer.name} className="p-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center">
                  <span className="font-arabic text-lg">{prayer.arabicLabel}</span>
                </div>
                <div className="flex-1">
                  <p className="font-medium">{t(prayer.labelKey)}</p>
                  {editingPrayer === prayer.name ? (
                    <div className="flex items-center gap-2 mt-1">
                      <Input
                        type="number"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        className="h-8 w-20"
                        placeholder="0"
                      />
                      <Button size="sm" onClick={() => handleSetCount(prayer.name)}>{t('setLabel')}</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingPrayer(null)}>{t('cancel')}</Button>
                    </div>
                  ) : (
                    <p 
                      className="text-2xl font-bold text-primary cursor-pointer"
                      onClick={() => {
                        setEditingPrayer(prayer.name);
                        setEditValue(qazaCounts[prayer.name].toString());
                      }}
                    >
                      {qazaCounts[prayer.name]}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <Button 
                    variant="outline" 
                    size="icon" 
                    className="h-10 w-10"
                    onClick={() => handleAdd(prayer.name)}
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                  <Button 
                    variant="default" 
                    size="icon" 
                    className="h-10 w-10"
                    onClick={() => handleComplete(prayer.name)}
                    disabled={qazaCounts[prayer.name] <= 0}
                  >
                    <Minus className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>

        {/* Quick Add */}
        <Card className="p-4 space-y-3">
          <h3 className="font-medium flex items-center gap-2">
            <TrendingUp className="w-4 h-4" />
            {t('quickAddBulk')}
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {[1, 5, 10].map(count => (
              <Button 
                key={count}
                variant="outline"
                onClick={() => {
                  PRAYERS.forEach(p => handleAdd(p.name, count));
                }}
              >
                +{count} {t('all')}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground text-center">
            {String(ti('addToEachPrayer', { count: '{count}' }))}
          </p>
        </Card>

        {/* History Summary */}
        <Card className="p-4 space-y-3">
          <h3 className="font-medium">{t('last7Days')}</h3>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 7 }).map((_, i) => {
              const date = new Date();
              date.setDate(date.getDate() - (6 - i));
              const dayHistory = history.filter(h => h.date === date.toDateString());
              const count = dayHistory.reduce((sum, h) => sum + h.completed, 0);
              
              return (
                <div key={i} className="text-center">
                  <div 
                    className={`h-8 rounded flex items-center justify-center text-xs font-medium ${
                      count >= dailyGoal 
                        ? 'bg-green-500 text-white' 
                        : count > 0 
                          ? 'bg-primary/20 text-primary' 
                          : 'bg-muted'
                    }`}
                  >
                    {count}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {date.toLocaleDateString('en', { weekday: 'short' }).charAt(0)}
                  </p>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Reset Button */}
        <Button 
          variant="outline" 
          className="w-full text-destructive"
          onClick={handleReset}
        >
          <RotateCcw className="w-4 h-4 ms-2" />
          {t('resetAllQaza')}
        </Button>
      </div>
    </div>
    </LayoutManager>
  );
}
