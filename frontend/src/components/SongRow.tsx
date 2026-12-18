import React from 'react';
import { motion } from 'framer-motion';
import { Heart, Pause, Play, Plus, ThumbsDown, ThumbsUp } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { EXPR_META, type Song } from '../types';
import { AlbumArt } from './AlbumArt';
import { EASE_OUT, EqualizerBars } from './MotionPrimitives';

interface SongRowProps {
  song: Song;
  rank?: number;
  score?: number;
  reason?: string;
  queueContext?: Song[];
  index?: number;
  onAddToPlaylist?: (song: Song) => void;
  onFeedbackResult?: (msg: string) => void;
}

export function SongRow({
  song,
  rank,
  score,
  reason,
  queueContext,
  index = 0,
  onAddToPlaylist,
  onFeedbackResult,
}: SongRowProps) {
  const { currentSong, isPlaying, favouriteIds, playSong, togglePlay, toggleFavourite, submitFeedback, addToQueue } = usePlayer();
  const active = currentSong?.id === song.id;
  const isFav = favouriteIds.has(song.id);
  const meta = EXPR_META[song.primary_expression];

  const handleRate = async (rating: number, type: 'like' | 'dislike') => {
    const res = await submitFeedback(song, rating, type);
    if (res && onFeedbackResult) {
      onFeedbackResult(
        `${res.genre_name} taste updated: ${res.prev_pref_value.toFixed(3)} → ${res.new_pref_value.toFixed(3)}`,
      );
    }
  };

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: Math.min(index * 0.025, 0.16), ease: EASE_OUT }}
      className={`group py-3 px-2 -mx-2 rounded-xl transition-colors flex flex-col gap-2 min-w-0 max-w-full ${
        active ? 'bg-[var(--bg-wash)]' : 'hover:bg-[var(--bg-wash)]'
      }`}
    >
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 min-w-0">
        <div className="flex items-center gap-3 min-w-0 flex-1 w-full sm:w-auto">
          {rank !== undefined && (
            <div className="w-5 shrink-0 text-center font-mono text-xs font-medium text-[var(--text-muted)] tabular-nums">
              {rank}
            </div>
          )}
          <motion.button
            whileTap={{ scale: 0.94 }}
            onClick={() => (active ? togglePlay() : playSong(song, queueContext))}
            className="relative shrink-0 rounded-xl focus:outline-none"
            aria-label={active && isPlaying ? `Pause ${song.title}` : `Play ${song.title}`}
          >
            <AlbumArt expression={song.primary_expression} genreName={song.genre_name} seed={song.catalog_index} size="sm">
              {active && isPlaying ? (
                <EqualizerBars playing color="#121317" />
              ) : (
                <span className="h-6 w-6 rounded-full bg-white/90 backdrop-blur flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity album-art-ink">
                  {active ? (
                    <Pause className="w-3 h-3 fill-current" style={{ color: '#121317' }} />
                  ) : (
                    <Play className="w-3 h-3 fill-current ml-0.5" style={{ color: '#121317' }} />
                  )}
                </span>
              )}
            </AlbumArt>
          </motion.button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-sm text-[var(--text-primary)] truncate max-w-full">{song.title}</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium whitespace-nowrap ${meta.bg}`}>
                {meta.label}
              </span>
            </div>
            <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
              {song.artist_name} · {song.genre_name}
              {song.tempo_bpm > 0 && (
                <> · <span className="font-mono tabular-nums">{song.tempo_bpm} BPM</span></>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5 w-full sm:w-auto pl-14 sm:pl-0 shrink-0">
          {score !== undefined && (
            <div className="text-sm font-mono tabular-nums font-semibold shrink-0" style={{ color: meta.color }}>
              {score.toFixed(3)}
            </div>
          )}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={() => handleRate(1.0, 'like')}
              className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[#68B09F] transition-colors"
              title="Like — nudge this genre up"
              aria-label={`Like ${song.title}`}
            >
              <ThumbsUp className="w-4 h-4" strokeWidth={1.6} />
            </button>
            <button
              onClick={() => handleRate(0.0, 'dislike')}
              className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[#7DA4C9] transition-colors"
              title="Dislike — nudge this genre down"
              aria-label={`Dislike ${song.title}`}
            >
              <ThumbsDown className="w-4 h-4" strokeWidth={1.6} />
            </button>
            <button
              onClick={() => toggleFavourite(song)}
              className={`p-1.5 rounded-full transition-colors ${isFav ? 'text-[#7DA4C9]' : 'text-[var(--text-muted)] hover:text-[#7DA4C9]'}`}
              title="Save favourite"
              aria-label={`Favourite ${song.title}`}
            >
              <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} strokeWidth={1.6} />
            </button>
            <button
              onClick={() => (onAddToPlaylist ? onAddToPlaylist(song) : addToQueue(song))}
              className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
              title={onAddToPlaylist ? 'Add to playlist' : 'Add to queue'}
              aria-label="Add track"
            >
              <Plus className="w-4 h-4" strokeWidth={1.6} />
            </button>
          </div>
        </div>
      </div>

      {reason && <p className="text-xs text-[var(--text-secondary)] pl-14 leading-relaxed break-words">{reason}</p>}
    </motion.div>
  );
}
