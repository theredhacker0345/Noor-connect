import { BookOpen, ExternalLink, HeartHandshake, Languages, Mail, MessageCircle, Music2 } from 'lucide-react';
import { useI18n } from '@/hooks/useI18n';

/** /settings/contribute — how creators and supporters can help Noor Connect. */
export function ContributePage() {
  const { t } = useI18n();
  const ways = [
    { icon: Music2, label: t('contributeNasheeds'), tone: 'text-emerald-600 bg-emerald-500/10' },
    { icon: Languages, label: t('contributeTranslations'), tone: 'text-sky-600 bg-sky-500/10' },
    { icon: BookOpen, label: t('contributeDevelopment'), tone: 'text-amber-600 bg-amber-500/10' },
  ];

  return (
    <div className="space-y-4">
      <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-500/10 to-teal-500/5 border border-emerald-500/20 space-y-3">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20 shrink-0">
            <HeartHandshake className="w-6 h-6 text-emerald-600" />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">{t('sectionContributeTitle')}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('sectionContributeSubtitle')}</p>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-foreground/75" dir="auto">{t('contributeIntro')}</p>
      </div>

      <div className="p-5 bg-card border border-border rounded-2xl space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {ways.map(({ icon: Icon, label, tone }) => (
            <div key={label} className="flex flex-col items-center gap-2 p-3 rounded-xl bg-muted/30 text-center">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${tone}`}>
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-bold leading-tight" dir="auto">{label}</span>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground leading-relaxed" dir="auto">{t('contributeCredit')}</p>
      </div>

      <div className="p-5 bg-card border border-border rounded-2xl space-y-3">
        <h4 className="font-bold text-sm text-foreground">{t('contributeCta')}</h4>
        <button
          className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-all active:scale-[0.98]"
          onClick={() => window.open('https://wa.me/923352706540', '_blank')}
        >
          <MessageCircle className="w-4 h-4" />
          {t('letsTalkWhatsapp')}
        </button>
        <button
          className="w-full min-h-11 flex items-center gap-2.5 text-left text-xs text-slate-500 dark:text-slate-400 hover:text-emerald-600 transition-colors p-2.5 rounded-xl border border-slate-200 dark:border-slate-800"
          onClick={() => { window.location.href = 'mailto:arifubaid0345@gmail.com'; }}
        >
          <Mail className="w-4 h-4 text-emerald-600 shrink-0" />
          <span><span className="font-semibold text-slate-800 dark:text-slate-200">Gmail</span> — arifubaid0345@gmail.com</span>
        </button>
        <button
          className="w-full h-10 flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-emerald-500/10 hover:text-emerald-700 transition-all active:scale-[0.98]"
          onClick={() => window.open('https://ubaid-ur-rehmanportfolio.vercel.app/', '_blank')}
        >
          <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
          {t('viewMyWork')}
        </button>
      </div>
    </div>
  );
}
