import React from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Heart,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { EXPR_META } from '../types';
import { AlbumArt } from './AlbumArt';
import { EqualizerBars } from './MotionPrimitives';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function MiniPlayer() {
  const {
    currentSong,
    isPlaying,
    playbackError,
    currentTime,
    duration,
    volume,
    shuffle,
    repeat,
    favouriteIds,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    toggleFavourite,
  } = usePlayer();

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  if (!currentSong) {
    return (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-[min(92vw,880px)] z-30 rounded-2xl mini-player-dock px-5 py-3 flex items-center justify-between gap-4 text-xs text-[var(--text-secondary)]">
        <span className="truncate">Select any track or load a local audio file to begin playback.</span>
        <Link to="/player" className="shrink-0 text-[var(--text-primary)] hover:opacity-80 font-medium whitespace-nowrap">
          Open Player →
        </Link>
      </div>
    );
  }

  const meta = EXPR_META[currentSong.primary_expression];
  const isFav = favouriteIds.has(currentSong.id);

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-[min(92vw,880px)] z-30 rounded-2xl mini-player-dock overflow-hidden">
      {/* Thin interactive top-edge seek strip */}
      <div
        className="relative h-1.5 w-full bg-[#E5E7EB]/80 cursor-pointer group"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          seek(ratio * (duration || 120));
        }}
        title="Seek playback position"
      >
        <div
          className="h-full transition-all duration-150"
          style={{ width: `${progressPct}%`, backgroundColor: meta.color }}
        />
      </div>

      <div className="px-4 sm:px-5 py-2.5 flex items-center gap-3 justify-between" title="Shortcuts: Space (play/pause) · ←/→ (prev/next) · M (mute)">
        {/* Track artwork + info */}
        <div className="flex items-center gap-3 min-w-0 flex-1 sm:max-w-[270px]">
          <AlbumArt
            expression={currentSong.primary_expression}
            genreName={currentSong.genre_name}
            seed={currentSong.catalog_index}
            size="sm"
          >
            {isPlaying && <EqualizerBars playing color="#121317" />}
          </AlbumArt>
          <div className="min-w-0 flex-1">
            <Link to="/player" className="text-sm font-semibold text-[#121317] truncate block hover:text-[#0D7490]">
              {currentSong.title}
            </Link>
            <div className="text-[11px] text-[#686B73] truncate">
              {currentSong.artist_name} · <span className="font-mono tabular-nums">{formatTime(currentTime)} / {formatTime(duration)}</span>
            </div>
          </div>
          {currentSong.id > 0 && (
            <button
              onClick={() => toggleFavourite(currentSong)}
              className={`hidden sm:inline-flex p-1.5 rounded-full transition-colors ${isFav ? 'text-[#5C82A6] bg-[#5C82A6]/10' : 'text-[#686B73] hover:text-[#121317]'}`}
              aria-label="Toggle favourite"
            >
              <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} strokeWidth={1.65} />
            </button>
          )}
        </div>

        {/* Center playback controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={toggleShuffle}
            className={`hidden sm:inline-flex p-1.5 rounded-full transition-colors ${shuffle ? 'text-[#0D7490] bg-[#ECF7F9]' : 'text-[#686B73] hover:text-[#121317]'}`}
            aria-label="Toggle shuffle"
          >
            <Shuffle className="w-4 h-4" strokeWidth={1.65} />
          </button>
          <button onClick={prevTrack} className="p-1.5 text-[#45474D] hover:text-[#121317]" aria-label="Previous track">
            <SkipBack className="w-4 h-4" strokeWidth={1.65} />
          </button>
          <motion.button
            whileTap={{ scale: 0.92 }}
            onClick={togglePlay}
            className="h-9 w-9 rounded-full bg-[var(--cta-bg)] hover:bg-[var(--cta-hover)] text-[var(--cta-ink)] flex items-center justify-center transition-colors"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </motion.button>
          <button onClick={nextTrack} className="p-1.5 text-[#45474D] hover:text-[#121317]" aria-label="Next track">
            <SkipForward className="w-4 h-4" strokeWidth={1.65} />
          </button>
          <button
            onClick={cycleRepeat}
            className={`hidden sm:inline-flex p-1.5 rounded-full transition-colors ${repeat !== 'off' ? 'text-[#0D7490] bg-[#ECF7F9]' : 'text-[#686B73] hover:text-[#121317]'}`}
            aria-label={`Repeat: ${repeat}`}
          >
            {repeat === 'one' ? <Repeat1 className="w-4 h-4" strokeWidth={1.65} /> : <Repeat className="w-4 h-4" strokeWidth={1.65} />}
          </button>
        </div>

        {/* Right volume */}
        <div className="hidden md:flex items-center gap-2 shrink-0 w-32 justify-end">
          <button
            onClick={() => setVolume(volume > 0 ? 0 : 0.5)}
            className="text-[#45474D] hover:text-[#121317]"
            aria-label="Mute or unmute"
          >
            {volume === 0 ? <VolumeX className="w-4 h-4" strokeWidth={1.65} /> : <Volume2 className="w-4 h-4" strokeWidth={1.65} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="w-20 h-1 cursor-pointer"
            aria-label="Volume"
          />
        </div>
      </div>

      {playbackError && (
        <div className="px-4 py-1 text-[11px] text-[#92400E] bg-[#FEF3C7] border-t border-[#FDE68A] truncate">
          {playbackError}
        </div>
      )}
    </div>
  );
}
