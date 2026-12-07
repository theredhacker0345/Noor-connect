import IslamicStreamPlayer from '@/components/IslamicStreamPlayer';
import { Radio, Wifi, Shield, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '@/hooks/useI18n';

export default function LiveStreams() {
  const { t } = useI18n();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-2xl mx-auto px-4 py-6 pb-28 space-y-5">

        {/* Page Header */}
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/")} className="rounded-full">
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex-1">
            <h1 className="text-2xl font-black text-foreground tracking-tight">{t('liveTransmission')}</h1>
            <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest">{t('makkahMadinah')}</p>
          </div>
        </div>

        {/* Player */}
        <IslamicStreamPlayer />

        {/* Info cards */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-border/50 bg-card/60 backdrop-blur-sm p-4 space-y-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 flex items-center justify-center">
              <Wifi className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-xs font-bold text-foreground">{t('liveSources')}</p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t('liveSourcesDesc')}
            </p>
          </div>

          <div className="rounded-2xl border border-border/50 bg-card/60 backdrop-blur-sm p-4 space-y-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 flex items-center justify-center">
              <Shield className="w-4 h-4 text-indigo-600" />
            </div>
            <p className="text-xs font-bold text-foreground">{t('autoFallback')}</p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t('autoFallbackDesc')}
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-muted-foreground/50 leading-relaxed">
          {t('streamFailHint')}
        </p>

      </div>
    </div>
  );
}
