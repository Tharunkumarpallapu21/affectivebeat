import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Info, Play, Plus, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { useSession } from '../context/SessionContext';
import { AlbumArt } from '../components/AlbumArt';
import { SongRow } from '../components/SongRow';
import { EXPR_META, EXPRESSIONS, type Expression, type Genre, type Playlist, type Song } from '../types';

export function RecommendationsPage() {
  const { preferences, refreshPreferences } = useAuth();
  const { playSong, autoQueueByMood, setAutoQueueByMood, replaceUpcomingQueue } = usePlayer();
  const { latest, params, runStep, setManualOverride, setManualPrefOnly } = useSession();
  const [genres, setGenres] = useState<Genre[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [exprFilter, setExprFilter] = useState<Expression | 'all'>('all');
  const [genreFilter, setGenreFilter] = useState<number | 'all'>('all');
  const [toast, setToast] = useState<string | null>(null);
  const [pickSong, setPickSong] = useState<Song | null>(null);
  const [openWhy, setOpenWhy] = useState<number | null>(null);

  useEffect(() => {
    apiFetch<Genre[]>('/api/catalog/genres').then(setGenres).catch(() => {});
    apiFetch<Playlist[]>('/api/playlists').then(setPlaylists).catch(() => {});
  }, []);

  useEffect(() => {
    const qs = new URLSearchParams({ limit: '60' });
    if (exprFilter !== 'all') qs.set('expression', exprFilter);
    if (genreFilter !== 'all') qs.set('genre_id', String(genreFilter));
    apiFetch<Song[]>(`/api/catalog/songs?${qs}`).then(setSongs).catch(() => {});
  }, [exprFilter, genreFilter]);

  const handleRankMood = async (expr: Expression) => {
    setManualPrefOnly(false);
    setManualOverride(expr);
    const res = await runStep({ input_source: 'manual', available: false, override_expression: expr, override_preference_only: false });
    await refreshPreferences();
    if (autoQueueByMood && res) {
      replaceUpcomingQueue(res.recommendations.map((r) => r.song));
      setToast(`Updated your upcoming queue for ${expr} without cutting the current song.`);
    } else {
      setToast(`Refreshed Top-5 picks for ${expr}.`);
    }
  };

  const addToPlaylist = async (playlistId: number, songId: number) => {
    await apiFetch(`/api/playlists/${playlistId}/tracks`, {
      method: 'POST',
      body: JSON.stringify({ song_id: songId }),
    });
    setPickSong(null);
    setToast('Added to playlist.');
  };

  return (
    <div className="space-y-10">
      {/* Open editorial header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 hairline-b">
        <div className="space-y-1">
          <div className="eyebrow">Picks For You</div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">Recommendations</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Blends your current mood with your genre taste (<span className="font-mono tabular-nums text-xs">λ={params.lam.toFixed(2)}</span>).
          </p>
        </div>
        <label className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-wash)] text-xs font-medium text-[var(--text-primary)] cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={autoQueueByMood}
            onChange={(e) => {
              setAutoQueueByMood(e.target.checked);
              if (e.target.checked && latest) {
                replaceUpcomingQueue(latest.recommendations.map((r) => r.song));
                setToast('Auto-Queue on — upcoming songs update when your mood shifts.');
              }
            }}
            className="w-4 h-4 accent-[#0D7490] rounded"
          />
          Auto-Queue by Mood
        </label>
      </div>

      {/* Mood Pills */}
      <div className="flex flex-wrap gap-2">
        {EXPRESSIONS.map((e) => (
          <motion.button
            key={e}
            whileTap={{ scale: 0.97 }}
            onClick={() => handleRankMood(e)}
            className="btn-secondary text-xs py-1.5"
          >
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: EXPR_META[e].color }} />
            {EXPR_META[e].label}
          </motion.button>
        ))}
      </div>

      {toast && (
        <div className="py-2.5 px-4 rounded-full bg-[var(--bg-wash)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs flex justify-between items-center">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] ml-3">dismiss</button>
        </div>
      )}

      {/* Open Top-5 Grid (zero nested card borders) */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between pb-2 hairline-b">
          <h2 className="text-lg font-semibold tracking-[-0.02em]">Top 5 right now</h2>
          {latest && (
            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
              age {latest.state_age}/{params.horizon} · {latest.latency_ms.toFixed(1)} ms
            </span>
          )}
        </div>

        {latest ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
            {latest.recommendations.map((item) => {
              const m = EXPR_META[item.song.primary_expression];
              const isWhy = openWhy === item.song.id;
              return (
                <motion.div
                  key={item.song.id}
                  layout="position"
                  className="flex flex-col gap-3 min-w-0 group"
                >
                  <div className="relative">
                    <AlbumArt
                      expression={item.song.primary_expression}
                      genreName={item.song.genre_name}
                      seed={item.song.catalog_index}
                      size="lg"
                      className="w-full h-36"
                    >
                      <motion.button
                        whileTap={{ scale: 0.92 }}
                        onClick={() => playSong(item.song, latest.recommendations.map((r) => r.song))}
                        className="h-10 w-10 rounded-full bg-white/90 backdrop-blur flex items-center justify-center shadow-sm opacity-90 group-hover:opacity-100 transition-opacity"
                        style={{ color: '#121317' }}
                        aria-label={`Play ${item.song.title}`}
                      >
                        <Play className="w-4 h-4 fill-current ml-0.5" style={{ color: '#121317' }} />
                      </motion.button>
                    </AlbumArt>
                    <span
                      className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-[#0B0C10]/75 backdrop-blur text-[11px] font-mono tabular-nums font-semibold"
                      style={{ color: m.color }}
                    >
                      {item.score.toFixed(3)}
                    </span>
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-semibold text-[var(--text-primary)] truncate">{item.song.title}</div>
                    <div className="text-xs text-[var(--text-secondary)] truncate">{item.song.artist_name} · {item.song.genre_name}</div>
                  </div>

                  <div className="flex items-center justify-between pt-2 hairline-b pb-2">
                    <button
                      onClick={() => setOpenWhy(isWhy ? null : item.song.id)}
                      className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 font-medium"
                    >
                      <Info className="w-3 h-3" strokeWidth={1.6} /> Why this track
                    </button>
                    <button
                      onClick={() => setPickSong(item.song)}
                      className="p-1 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      aria-label="Add to playlist"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                  </div>

                  <AnimatePresence>
                    {isWhy && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="text-[11px] text-[var(--text-secondary)] leading-relaxed overflow-hidden"
                      >
                        <div className="font-mono tabular-nums text-[10px] text-[var(--text-muted)] mb-1">
                          mood {item.context_component.toFixed(3)} + taste {item.preference_component.toFixed(3)}
                        </div>
                        {item.reason}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-[var(--text-muted)] py-6">Nothing picked yet. Tap a mood above or open your camera.</p>
        )}
      </section>

      {/* Open Taste Profile (no card boxes around every genre) */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-3 pb-2 hairline-b">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.02em]">Your genre taste</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Changes only when you tap thumbs up or down (<span className="font-mono tabular-nums">η={params.eta.toFixed(2)}</span>).
            </p>
          </div>
          <button onClick={() => refreshPreferences()} className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 shrink-0">
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.6} /> Refresh
          </button>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5">
          {preferences.map((p) => (
            <div key={p.genre_id} className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-medium text-[var(--text-primary)]">{p.genre_name}</span>
                <span className="font-mono tabular-nums text-[var(--text-muted)]">
                  {p.learned_value.toFixed(2)} <span className="text-[10px]">({p.update_count})</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--track-rail)] relative overflow-hidden">
                <div className="absolute top-0 bottom-0 w-0.5 bg-[var(--text-primary)]/40 z-10" style={{ left: `${p.initial_value * 100}%` }} title="Starting baseline" />
                <div className="h-full rounded-full bg-[var(--mood-accent)] mood-transition" style={{ width: `${p.learned_value * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Open Hairline Catalog Browser */}
      <section className="space-y-4 overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 hairline-b">
          <h2 className="text-lg font-semibold tracking-[-0.02em]">
            Browse library <span className="font-mono tabular-nums text-xs text-[var(--text-muted)] font-normal ml-1">({songs.length})</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            <select value={exprFilter} onChange={(e) => setExprFilter(e.target.value as Expression | 'all')} className="input-light w-auto py-1.5 text-xs">
              <option value="all">All moods</option>
              {EXPRESSIONS.map((e) => <option key={e} value={e}>{EXPR_META[e].label}</option>)}
            </select>
            <select value={genreFilter} onChange={(e) => setGenreFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))} className="input-light w-auto py-1.5 text-xs">
              <option value="all">All genres</option>
              {genres.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </div>
        </div>
        <div className="divide-y divide-[var(--border-hairline)] max-h-[540px] overflow-y-auto pr-1">
          {songs.map((s, idx) => (
            <SongRow key={s.id} song={s} index={idx} queueContext={songs} onAddToPlaylist={(song) => setPickSong(song)} onFeedbackResult={(m) => setToast(m)} />
          ))}
        </div>
      </section>

      <AnimatePresence>
        {pickSong && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
            onClick={() => setPickSong(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-card p-6 w-full max-w-sm space-y-4 shadow-xl"
            >
              <h3 className="font-semibold text-[var(--text-primary)]">Add “{pickSong.title}”</h3>
              <div className="divide-y divide-[var(--border-hairline)] max-h-60 overflow-y-auto">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    onClick={() => addToPlaylist(pl.id, pickSong.id)}
                    className="w-full text-left py-2.5 px-2 rounded-lg hover:bg-[var(--bg-wash)] text-sm flex justify-between"
                  >
                    <span className="font-medium text-[var(--text-primary)]">{pl.name}</span>
                    <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">{pl.tracks.length}</span>
                  </button>
                ))}
              </div>
              <button onClick={() => setPickSong(null)} className="btn-secondary w-full">Cancel</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
