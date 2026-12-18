import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Heart, Play, Plus, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { usePlayer } from '../context/PlayerContext';
import { AlbumArt } from '../components/AlbumArt';
import { EmptyStateCard } from '../components/MotionPrimitives';
import { EXPR_META, type Playlist, type Song } from '../types';

function fmtDur(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function FavouritesPage() {
  const { playSong, toggleFavourite, favouriteIds } = usePlayer();
  const [songs, setSongs] = useState<Song[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [pickSong, setPickSong] = useState<Song | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Song[]>('/api/favourites').then(setSongs).catch(() => {});
  }, [favouriteIds]);

  useEffect(() => {
    apiFetch<Playlist[]>('/api/playlists').then(setPlaylists).catch(() => {});
  }, []);

  const addToPlaylist = async (plId: number, songId: number) => {
    await apiFetch(`/api/playlists/${plId}/tracks`, { method: 'POST', body: JSON.stringify({ song_id: songId }) });
    setPickSong(null);
    setToast('Added to playlist.');
  };

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between gap-4 pb-5 hairline-b">
        <div>
          <div className="eyebrow mb-1">Saved</div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">Favourites</h1>
        </div>
        {songs.length > 0 && (
          <button onClick={() => playSong(songs[0], songs)} className="btn-primary text-xs shrink-0">
            <Play className="w-3.5 h-3.5 fill-current" /> Play all <span className="font-mono tabular-nums">({songs.length})</span>
          </button>
        )}
      </div>

      {toast && (
        <div className="py-2.5 px-4 rounded-full bg-[var(--bg-wash)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs">
          {toast}
        </div>
      )}

      {songs.length === 0 ? (
        <EmptyStateCard
          icon={<Heart className="w-6 h-6" strokeWidth={1.5} />}
          title="No favourites yet"
          description="No favourites yet. Tap the heart on any track to keep it here."
          action={
            <Link to="/recommendations" className="btn-primary text-xs">
              <Sparkles className="w-3.5 h-3.5" strokeWidth={1.65} /> Explore picks
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {songs.map((s) => {
            const meta = EXPR_META[s.primary_expression];
            return (
              <motion.div
                key={s.id}
                layout="position"
                className="flex flex-col gap-3 group"
              >
                <AlbumArt expression={s.primary_expression} genreName={s.genre_name} seed={s.catalog_index} size="lg" className="w-full h-40">
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    onClick={() => playSong(s, songs)}
                    className="h-10 w-10 rounded-full bg-white/90 backdrop-blur flex items-center justify-center shadow-sm opacity-90 group-hover:opacity-100 transition-opacity"
                    style={{ color: '#121317' }}
                    aria-label={`Play ${s.title}`}
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" style={{ color: '#121317' }} />
                  </motion.button>
                </AlbumArt>
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-[var(--text-primary)] truncate">{s.title}</div>
                  <div className="text-xs text-[var(--text-secondary)] truncate">{s.artist_name} · {s.genre_name}</div>
                </div>
                <div className="flex items-center justify-between pt-2 hairline-b pb-2">
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${meta.bg}`}>{meta.label}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">{fmtDur(s.duration_sec)}</span>
                    <button onClick={() => setPickSong(s)} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]" title="Add to playlist">
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.6} />
                    </button>
                    <button onClick={() => toggleFavourite(s)} className="p-1 text-[#7DA4C9]" title="Remove favourite">
                      <Heart className="w-3.5 h-3.5 fill-current" strokeWidth={1.6} />
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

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
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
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
