import { useState, useMemo, useCallback, useEffect, useRef, memo } from 'react';
import { AppBar } from '@/components/AppBar';
import { PageTransition } from '@/components/PageTransition';
import { Input } from '@/components/ui/input';
import { useLanguage } from "@/contexts/LanguageContext-new";
import { Equalizer } from '@/components/Equalizer';
import {
    Search, Play, Music2, ExternalLink,
    Heart, Clock, Shuffle, ListMusic, X, CheckCircle2
} from 'lucide-react';
import nasheedsData from '@/data/nasheeds.json';
import { useGlobalNasheed, type NasheedTrack } from '@/lib/global-nasheed';
import { nasheedCache } from '@/lib/nasheed-cache';
import { loadNasheedCatalog, bundledTracks, type CatalogResult } from '@/lib/nasheed-catalog';
import { NasheedAccessDialog } from '@/components/NasheedAccessDialog';
import { CURRENT_APP_VERSION } from '@/lib/constants';

function versionLess(a: string, b: string): boolean {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x < y;
  }
  return false;
}

type Tab = 'all' | 'favorites' | 'recent';

// Normalise artist: fallback generic/empty names to "Unknown Artist"
const GENERIC_ARTIST_NAMES = new Set([
    'nasheed', 'background nasheed', 'beautiful nasheed', 'heart touching nasheed'
]);
function normaliseArtist(raw?: string): string {
    const a = raw?.trim();
    if (!a) return 'Unknown Artist';
    if (GENERIC_ARTIST_NAMES.has(a.toLowerCase())) return 'Unknown Artist';
    return a;
}

// ── Memoised TrackRow: only re-renders when its own props change ──────────────
interface TrackRowProps {
    track: NasheedTrack;
    index: number;
    isCurrentTrack: boolean;
    isCurrentlyPlaying: boolean;
    isFav: boolean;
    isCached: boolean;
    onPlay: (track: NasheedTrack) => void;
    onToggleFav: (id: string) => void;
    onDeleteCache: (url: string) => void;
}

const TrackRow = memo(function TrackRow({
    track, index, isCurrentTrack, isCurrentlyPlaying, isFav, isCached,
    onPlay, onToggleFav, onDeleteCache,
}: TrackRowProps) {
    const { t } = useLanguage();
    return (
        <div
            role="button"
            tabIndex={0}
            className={`group flex items-center gap-3 px-2.5 py-2 rounded-2xl cursor-pointer transition-colors ${
                isCurrentTrack
                    ? 'bg-emerald-500/10 ring-1 ring-emerald-500/25'
                    : 'hover:bg-muted/60 active:opacity-80'
            }`}
            onClick={() => onPlay(track)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPlay(track); } }}
            // contentVisibility lets browser skip off-screen paint/layout
            style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 68px' }}
        >
            {/* Artwork tile with live indicator */}
            <div className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-gradient-to-br from-emerald-500 via-teal-600 to-indigo-700 flex items-center justify-center shadow-sm">
                <Music2 className="w-5 h-5 text-white/85" />
                {isCurrentlyPlaying ? (
                    <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                        <Equalizer
                            bars={3}
                            delayStep={120}
                            durationBase={700}
                            durationStep={100}
                            heightPercent={(i) => 40 + i * 20}
                            className="text-white scale-[0.7]"
                        />
                    </div>
                ) : (
                    <>
                        <span className="absolute top-0.5 left-1 text-[10px] font-bold text-white/70 select-none">
                            {index + 1}
                        </span>
                        {isCurrentTrack && (
                            <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                                <Play className="w-4 h-4 fill-white text-white ml-0.5" />
                            </div>
                        )}
                    </>
                )}
            </div>

            <div className="flex-1 min-w-0">
                <p className={`font-semibold text-[14px] truncate tracking-tight leading-tight ${
                    isCurrentTrack ? 'text-emerald-700 dark:text-emerald-400' : 'text-foreground'
                }`}>
                    {track.title}
                </p>
                <p className="text-[11px] text-muted-foreground/70 truncate font-medium mt-0.5">
                    {normaliseArtist(track.artist)}
                </p>
            </div>

            <div className="flex items-center gap-0.5">
                {isCached && (
                    <button
                        className="w-8 h-8 rounded-full flex items-center justify-center text-emerald-500 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors shrink-0"
                        onClick={(e) => { e.stopPropagation(); onDeleteCache(track.url); }}
                        title={t('removeFromCache')}
                        aria-label={t('removeFromCache')}
                    >
                        <CheckCircle2 className="w-3.5 h-3.5 fill-current" />
                    </button>
                )}
                <button
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                        isFav
                            ? 'text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20'
                            : 'text-muted-foreground/60 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20'
                    }`}
                    onClick={(e) => { e.stopPropagation(); onToggleFav(track.id); }}
                    aria-label={isFav ? t('removeFromFavorites') : t('addToFavorites')}
                >
                    <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                </button>
            </div>
        </div>
    );
});

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function NasheedPlayer() {
    const { t } = useLanguage();
    const [activeTab, setActiveTab] = useState<Tab>('all');
    const [selectedAuthors, setSelectedAuthors] = useState<string[]>([]);
    const [cachedUrls, setCachedUrls] = useState<Set<string>>(new Set());

    // ── Debounced search (300 ms) — avoids expensive filter on every keystroke (INP fix) ──
    const [inputValue, setInputValue] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const handleSearchChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const v = e.target.value;
        setInputValue(v);
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => setSearchQuery(v), 300);
    }, []);
    useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current); }, []);

    const [catalog, setCatalog] = useState<CatalogResult | null>(null);
    useEffect(() => {
        let active = true;
        loadNasheedCatalog().then(result => { if (active) setCatalog(result); });
        return () => { active = false; };
    }, []);

    const allTracks = useMemo(() => catalog?.tracks ?? bundledTracks(), [catalog]);

    const uniqueArtists = useMemo(() =>
        [...new Set(allTracks.map(t => t.artist))].sort(), [allTracks]);

    const {
        isPlaying, currentTrack,
        playTrack, pause,
        favorites, recentlyPlayed,
        toggleFavorite, toggleShuffle, isShuffled,
    } = useGlobalNasheed();

    // ── O(1) Set lookup for favorites ─────────────────────────────────────────
    const favSet = useMemo(() => new Set(favorites), [favorites]);

    // ── Cache status ──────────────────────────────────────────────────────────
    useEffect(() => {
        nasheedCache.getCachedUrls().then(urls => setCachedUrls(new Set(urls)));
    }, [currentTrack?.url]);

    const handleDeleteFromCache = useCallback(async (url: string) => {
        const deleted = await nasheedCache.deleteCached(url);
        if (deleted) setCachedUrls(prev => { const n = new Set(prev); n.delete(url); return n; });
    }, []);

    const handleClearAllCache = useCallback(async () => {
        await nasheedCache.clearAll();
        setCachedUrls(new Set());
    }, []);

    const toggleAuthor = useCallback((author: string) =>
        setSelectedAuthors(prev =>
            prev.includes(author) ? prev.filter(a => a !== author) : [...prev, author]
        ), []);

    const clearAuthors = useCallback(() => setSelectedAuthors([]), []);

    // ── Derived track lists ───────────────────────────────────────────────────
    const filteredAll = useMemo(() => {
        const q = searchQuery.toLowerCase();
        return allTracks.filter(t => {
            const matchesSearch = !q || t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q);
            const matchesAuthor = selectedAuthors.length === 0 || selectedAuthors.includes(t.artist);
            return matchesSearch && matchesAuthor;
        });
    }, [allTracks, searchQuery, selectedAuthors]);

    const favoriteTracks = useMemo(() => {
        const q = searchQuery.toLowerCase();
        return favorites
            .map(id => allTracks.find(t => t.id === id))
            .filter((t): t is NasheedTrack => !!t)
            .filter(t => {
                const matchesSearch = !q || t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q);
                const matchesAuthor = selectedAuthors.length === 0 || selectedAuthors.includes(t.artist);
                return matchesSearch && matchesAuthor;
            });
    }, [allTracks, favorites, searchQuery, selectedAuthors]);

    const recentTracks = useMemo(() => {
        const q = searchQuery.toLowerCase();
        return recentlyPlayed
            .map(id => allTracks.find(t => t.id === id))
            .filter((t): t is NasheedTrack => !!t)
            .filter(t => {
                const matchesSearch = !q || t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q);
                const matchesAuthor = selectedAuthors.length === 0 || selectedAuthors.includes(t.artist);
                return matchesSearch && matchesAuthor;
            });
    }, [allTracks, recentlyPlayed, searchQuery, selectedAuthors]);

    const displayedTracks = activeTab === 'all' ? filteredAll
        : activeTab === 'favorites' ? favoriteTracks
        : recentTracks;

    // Mount a page at a time — 400 rows at once bloats DOM and INP on phones.
    const [visibleCount, setVisibleCount] = useState(80);
    useEffect(() => setVisibleCount(80), [activeTab, searchQuery, selectedAuthors]);
    const visibleTracks = displayedTracks.slice(0, visibleCount);

    // ── Play action ───────────────────────────────────────────────────────────
    const handlePlay = useCallback((track: NasheedTrack) => {
        if (currentTrack?.id === track.id && isPlaying) {
            pause();
        } else {
            playTrack(track, displayedTracks);
        }
    }, [currentTrack, isPlaying, playTrack, pause, displayedTracks]);

    const handlePlayAll = useCallback(() => {
        if (filteredAll.length > 0) playTrack(filteredAll[0], filteredAll);
    }, [filteredAll, playTrack]);

    const tabs: { id: Tab; label: string; icon: typeof Music2; count: number }[] = [
        { id: 'all', label: t('all'), icon: ListMusic, count: allTracks.length },
        { id: 'favorites', label: t('favoritesTab'), icon: Heart, count: favorites.length },
        { id: 'recent', label: t('recentTab'), icon: Clock, count: recentlyPlayed.length },
    ];

    return (
        <PageTransition>
            <div className="min-h-screen bg-gradient-to-b from-emerald-500/5 via-background to-background pb-48">
                <AppBar title={t("islamicNasheeds") || "Islamic Nasheeds"} showBack={true} />

                <NasheedAccessDialog
                    notice={
                        catalog?.minAppVersion && versionLess(CURRENT_APP_VERSION, catalog.minAppVersion)
                            ? t('nasheedUpdateRequired')
                            : catalog?.notice ?? null
                    }
                />

                <div className="px-4 pt-4 pb-6 space-y-5">
                    {/* ── Hero ────────────────────────────────────────────── */}
                    <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-emerald-600 via-teal-600 to-indigo-700 text-white shadow-2xl">
                        <div className="absolute -top-16 -right-10 w-56 h-56 rounded-full bg-white/10 blur-3xl pointer-events-none" />
                        <div className="absolute -bottom-20 -left-10 w-52 h-52 rounded-full bg-emerald-300/10 blur-3xl pointer-events-none" />
                        <div className="relative z-10 p-6">
                            <div className="flex items-start justify-between">
                                <div className="w-14 h-14 rounded-2xl bg-white/15 border border-white/20 backdrop-blur flex items-center justify-center shadow-inner">
                                    <Music2 className="w-7 h-7" />
                                </div>
                                <span className="flex items-center gap-1.5 rounded-full bg-white/15 border border-white/20 px-3 py-1 text-xs font-bold backdrop-blur">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                                    {allTracks.length} {t('nasheedTracks')}
                                </span>
                            </div>

                            <div className="mt-8">
                                <p className="text-[11px] font-black uppercase tracking-[0.25em] text-white/60">
                                    {t('islamicNasheeds')}
                                </p>
                                <h2 className="text-3xl font-black tracking-tight mt-1 leading-tight">{t('nasheedCopyright')}</h2>
                                <p className="text-sm text-white/70 mt-2 max-w-sm leading-relaxed">{t('nasheedDesc')}</p>
                            </div>

                            <div className="mt-6 flex items-center gap-3">
                                <button
                                    onClick={handlePlayAll}
                                    className="h-11 px-7 rounded-full bg-white text-emerald-900 font-bold text-sm shadow-lg active:scale-[0.97] transition-transform flex items-center gap-2"
                                >
                                    <Play className="w-4 h-4 fill-current" />
                                    {t('playAll')}
                                </button>
                                <button
                                    onClick={toggleShuffle}
                                    aria-label="Shuffle"
                                    className={`w-11 h-11 rounded-full flex items-center justify-center border backdrop-blur transition-colors ${
                                        isShuffled
                                            ? 'bg-white text-emerald-900 border-white'
                                            : 'bg-white/15 text-white border-white/25 hover:bg-white/25'
                                    }`}
                                >
                                    <Shuffle className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </section>

                    {/* ── Attribution ────────────────────────────────────── */}
                    <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 border border-emerald-200 dark:border-emerald-900">
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 leading-tight" dir="auto">
                            {t('licensedFrom')} <strong>NoCopyrightNasheeds</strong><br />
                            <span className="text-emerald-800 dark:text-emerald-300">NCN Community License</span>
                        </p>
                        <a
                            href={nasheedsData?.attribution?.website ?? '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 text-xs bg-emerald-600 active:bg-emerald-700 px-3 py-1.5 rounded-full text-white font-semibold shrink-0 transition-colors"
                        >
                            {t('visitLabel')} <ExternalLink className="w-3 h-3" />
                        </a>
                    </div>

                    {/* ── Search ─────────────────────────────────────────── */}
                    <div className="relative">
                        <Search className="absolute start-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                        <Input
                            placeholder={t('searchNasheeds')}
                            className="ps-11 h-12 bg-card/80 border-border/60 rounded-full text-[15px] shadow-sm focus-visible:ring-emerald-500/40"
                            value={inputValue}
                            onChange={handleSearchChange}
                        />
                    </div>

                    {/* ── Cached status ──────────────────────────────────── */}
                    {cachedUrls.size > 0 && (
                        <div className="flex items-center justify-between text-[11px] font-semibold px-1">
                            <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {cachedUrls.size} cached for offline
                            </span>
                            <button
                                onClick={handleClearAllCache}
                                className="text-muted-foreground hover:text-rose-500 transition-colors"
                            >
                                {t('clearCache')}
                            </button>
                        </div>
                    )}

                    {/* ── Artist chips ───────────────────────────────────── */}
                    {uniqueArtists.length > 0 && (
                        <div className="flex items-center gap-2">
                            <div className="flex-1 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
                                <div className="flex gap-2 pb-0.5">
                                    {uniqueArtists.map(author => {
                                        const isSelected = selectedAuthors.includes(author);
                                        return (
                                            <button
                                                key={author}
                                                onClick={() => toggleAuthor(author)}
                                                className={`whitespace-nowrap px-3.5 py-1.5 rounded-full text-[11px] font-bold border shrink-0 transition-colors ${
                                                    isSelected
                                                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                                        : 'bg-card/80 text-muted-foreground border-border/60 hover:border-emerald-500/50'
                                                }`}
                                            >
                                                {author}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            {selectedAuthors.length > 0 && (
                                <button
                                    onClick={clearAuthors}
                                    className="shrink-0 p-1.5 rounded-full bg-muted hover:bg-muted/70 transition-colors"
                                    aria-label={t('clearFilters')}
                                >
                                    <X className="w-3.5 h-3.5 text-muted-foreground" />
                                </button>
                            )}
                        </div>
                    )}

                    {/* ── Segmented tabs ─────────────────────────────────── */}
                    <div className="flex gap-1 bg-muted/50 p-1 rounded-full">
                        {tabs.map(tab => {
                            const Icon = tab.icon;
                            const isActive = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-full text-sm font-bold flex-1 transition-all ${
                                        isActive
                                            ? 'bg-background text-emerald-700 shadow-sm'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    <Icon className={`w-3.5 h-3.5 ${tab.id === 'favorites' && isActive ? 'fill-current' : ''}`} />
                                    <span className="truncate">{tab.label}</span>
                                    {tab.count > 0 && (
                                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${isActive ? 'bg-emerald-100 text-emerald-800 dark:bg-white/25 dark:text-white' : 'bg-background/70 text-foreground'}`}>
                                            {tab.count > 99 ? '99+' : tab.count}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {/* ── List header ────────────────────────────────────── */}
                    <div className="flex items-center justify-between px-1">
                        <h3 className="font-black text-xs text-muted-foreground uppercase tracking-[0.18em]">
                            {activeTab === 'all' ? t('libraryTab') : activeTab === 'favorites' ? t('favoritesTab') : t('recentTab')}
                        </h3>
                        <span className="text-xs text-muted-foreground font-semibold">{displayedTracks.length}</span>
                    </div>

                    {/* ── Track list ─────────────────────────────────────── */}
                    {displayedTracks.length === 0 ? (
                        <div className="text-center py-14 text-muted-foreground">
                            {activeTab === 'favorites' ? (
                                <>
                                    <Heart className="w-10 h-10 mx-auto mb-3 opacity-20" />
                                    <p className="font-semibold text-sm">{t('noFavoritesYetSimple')}</p>
                                    <p className="text-xs mt-1 opacity-60">{t('tapHeartHint')}</p>
                                </>
                            ) : activeTab === 'recent' ? (
                                <>
                                    <Clock className="w-10 h-10 mx-auto mb-3 opacity-20" />
                                    <p className="font-semibold text-sm">{t('nothingPlayed')}</p>
                                    <p className="text-xs mt-1 opacity-60">{t('historyHint')}</p>
                                </>
                            ) : (
                                <>
                                    <Music2 className="w-10 h-10 mx-auto mb-3 opacity-20" />
                                    <p className="text-sm">{t('noNasheedMatch')}</p>
                                </>
                            )}
                        </div>
                    ) : (
                        <div className="flex flex-col gap-0.5" style={{ contain: 'layout style' }}>
                            {visibleTracks.map((track, index) => (
                                <TrackRow
                                    key={track.id}
                                    track={track}
                                    index={index}
                                    isCurrentTrack={currentTrack?.id === track.id}
                                    isCurrentlyPlaying={currentTrack?.id === track.id && isPlaying}
                                    isFav={favSet.has(track.id)}
                                    isCached={cachedUrls.has(track.url)}
                                    onPlay={handlePlay}
                                    onToggleFav={toggleFavorite}
                                    onDeleteCache={handleDeleteFromCache}
                                />
                            ))}
                        </div>
                    )}

                    {displayedTracks.length > visibleCount && (
                        <button
                            onClick={() => setVisibleCount(c => c + 80)}
                            className="w-full h-11 rounded-full bg-card border border-border text-sm font-bold text-foreground hover:border-emerald-500/50 transition-colors"
                        >
                            {t('loadMore')} ({displayedTracks.length - visibleCount})
                        </button>
                    )}
                </div>
            </div>
        </PageTransition>
    );
}
