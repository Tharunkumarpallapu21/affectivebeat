import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiFetch, getStoredToken } from '../lib/api';
import { SynthAudioEngine } from '../lib/audioEngine';
import type { Expression, Song } from '../types';
import { useAuth } from './AuthContext';

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerContextValue {
  currentSong: Song | null;
  queue: Song[];
  isPlaying: boolean;
  playbackError: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  autoQueueByMood: boolean;
  setAutoQueueByMood: (enabled: boolean) => void;
  favouriteIds: Set<number>;
  playSong: (song: Song, newQueue?: Song[], contextExpr?: string) => void;
  playLocalFile: (file: File, expression?: Expression) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (sec: number) => void;
  setVolume: (v: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (song: Song) => void;
  replaceUpcomingQueue: (songs: Song[]) => void;
  removeFromQueue: (songId: number) => void;
  setQueueSongs: (songs: Song[]) => void;
  getWaveformData: () => Uint8Array | null;
  toggleFavourite: (song: Song) => Promise<void>;
  refreshFavourites: () => Promise<void>;
  submitFeedback: (
    song: Song,
    rating: number,
    type: 'like' | 'dislike' | 'explicit_rating',
    eta?: number,
  ) => Promise<{ prev_pref_value: number; new_pref_value: number; genre_name: string } | null>;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const { user, refreshPreferences } = useAuth();
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [queue, setQueue] = useState<Song[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(120);
  const [volume, setVolumeState] = useState(0.5);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('all');
  const [autoQueueByMood, setAutoQueueByMood] = useState(false);
  const [favouriteIds, setFavouriteIds] = useState<Set<number>>(new Set());

  const synthRef = useRef<SynthAudioEngine>(new SynthAudioEngine());
  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const nextTrackRef = useRef<() => void>(() => {});
  const prevTrackRef = useRef<() => void>(() => {});
  const togglePlayRef = useRef<() => void>(() => {});
  const seekRef = useRef<(sec: number) => void>(() => {});
  const lastNonZeroVolumeRef = useRef<number>(0.5);

  const refreshFavourites = useCallback(async () => {
    if (!user) return;
    try {
      const favs = await apiFetch<Song[]>('/api/favourites');
      setFavouriteIds(new Set(favs.map((s) => s.id)));
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    refreshFavourites();
  }, [refreshFavourites]);

  useEffect(() => {
    return () => {
      synthRef.current.stop();
      htmlAudioRef.current?.pause();
      objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const stopAll = () => {
    synthRef.current.stop();
    if (htmlAudioRef.current) {
      htmlAudioRef.current.pause();
    }
  };

  const resolveAudioSrc = (url: string): string => {
    if (url.startsWith('/api/catalog/audio/')) {
      const token = getStoredToken();
      if (token && !url.includes('token=')) {
        return `${url}?token=${encodeURIComponent(token)}`;
      }
    }
    return url;
  };

  const startPlayback = useCallback(
    (song: Song, startSec = 0) => {
      stopAll();
      setPlaybackError(null);
      if (song.audio_source === 'user_upload' && song.audio_url) {
        const audio = htmlAudioRef.current ?? new Audio();
        htmlAudioRef.current = audio;
        audio.crossOrigin = 'anonymous';
        audio.src = resolveAudioSrc(song.audio_url);
        audio.volume = volume;
        audio.currentTime = startSec;
        audio.onloadedmetadata = () => setDuration(audio.duration || song.duration_sec);
        audio.ontimeupdate = () => setCurrentTime(audio.currentTime);
        audio.onended = () => nextTrackRef.current();
        audio
          .play()
          .then(() => {
            setIsPlaying(true);
            setPlaybackError(null);
          })
          .catch((err) => {
            setIsPlaying(false);
            setPlaybackError(
              err instanceof Error ? `Playback blocked: ${err.message}` : 'Browser blocked audio autoplay.',
            );
          });
      } else {
        setDuration(song.duration_sec);
        setCurrentTime(startSec);
        synthRef.current.setVolume(volume);
        synthRef.current.start(song, startSec);
        setIsPlaying(true);
      }
    },
    [volume],
  );

  const playSong = useCallback(
    (song: Song, newQueue?: Song[], contextExpr?: string) => {
      setCurrentSong(song);
      if (newQueue && newQueue.length > 0) {
        setQueue(newQueue);
      } else {
        setQueue((prev) => (prev.some((s) => s.id === song.id) ? prev : [...prev, song]));
      }
      startPlayback(song, 0);
      if (user && song.id > 0) {
        apiFetch('/api/history', {
          method: 'POST',
          body: JSON.stringify({
            song_id: song.id,
            listened_sec: 0,
            context_expression: contextExpr || song.primary_expression,
            source: 'player',
          }),
        }).catch(() => {});
      }
    },
    [startPlayback, user],
  );

  const playLocalFile = useCallback(
    (file: File, expression: Expression = 'neutral') => {
      const url = URL.createObjectURL(file);
      objectUrlsRef.current.push(url);
      const localSong: Song = {
        id: -Date.now(),
        catalog_index: -1,
        title: file.name.replace(/\.[^.]+$/, ''),
        artist_name: 'Local File',
        genre_id: 0,
        genre_name: 'Local Audio',
        genre_color: '#64748B',
        primary_expression: expression,
        duration_sec: 180,
        tempo_bpm: 0,
        key_signature: '—',
        audio_source: 'user_upload',
        audio_url: url,
        license_label: 'Loaded locally in browser (not uploaded)',
        compatibility: { happy: 0.2, sad: 0.2, angry: 0.2, neutral: 0.2, surprised: 0.2 },
      };
      playSong(localSong, [localSong, ...queue]);
    },
    [playSong, queue],
  );

  const nextTrack = useCallback(() => {
    if (queue.length === 0) {
      setIsPlaying(false);
      return;
    }
    if (repeat === 'one' && currentSong) {
      startPlayback(currentSong, 0);
      return;
    }
    const idx = currentSong ? queue.findIndex((s) => s.id === currentSong.id) : -1;
    let nextIdx: number;
    if (shuffle && queue.length > 1) {
      nextIdx = (idx + 1 + Math.floor(Math.random() * (queue.length - 1))) % queue.length;
    } else {
      nextIdx = idx + 1;
      if (nextIdx >= queue.length) {
        if (repeat === 'all') nextIdx = 0;
        else {
          stopAll();
          setIsPlaying(false);
          return;
        }
      }
    }
    const nxt = queue[nextIdx];
    setCurrentSong(nxt);
    startPlayback(nxt, 0);
  }, [queue, repeat, shuffle, currentSong, startPlayback]);

  // Keep ref pointing at latest nextTrack so HTML5 onended never uses a stale closure
  useEffect(() => {
    nextTrackRef.current = nextTrack;
  }, [nextTrack]);

  const prevTrack = useCallback(() => {
    if (!currentSong) return;
    if (currentTime > 3) {
      seek(0);
      return;
    }
    if (queue.length === 0) return;
    const idx = queue.findIndex((s) => s.id === currentSong.id);
    const prevIdx = idx <= 0 ? queue.length - 1 : idx - 1;
    const prevSong = queue[prevIdx];
    setCurrentSong(prevSong);
    startPlayback(prevSong, 0);
  }, [queue, currentSong, currentTime, startPlayback]);

  useEffect(() => {
    if (!isPlaying || !currentSong || currentSong.audio_source === 'user_upload') return;
    const id = window.setInterval(() => {
      setCurrentTime((t) => {
        if (t + 0.5 >= duration) {
          nextTrack();
          return 0;
        }
        return t + 0.5;
      });
    }, 500);
    return () => window.clearInterval(id);
  }, [isPlaying, currentSong, duration, nextTrack]);

  const togglePlay = () => {
    if (!currentSong) return;
    if (isPlaying) {
      stopAll();
      setIsPlaying(false);
    } else {
      startPlayback(currentSong, currentTime);
    }
  };

  const seek = (sec: number) => {
    const clamped = Math.max(0, Math.min(duration, sec));
    setCurrentTime(clamped);
    if (!currentSong) return;
    if (currentSong.audio_source === 'user_upload' && htmlAudioRef.current) {
      htmlAudioRef.current.currentTime = clamped;
    } else if (isPlaying) {
      synthRef.current.seekTo(currentSong, clamped);
    }
  };

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    if (clamped > 0) lastNonZeroVolumeRef.current = clamped;
    setVolumeState(clamped);
    synthRef.current.setVolume(clamped);
    if (htmlAudioRef.current) htmlAudioRef.current.volume = clamped;
  }, []);

  // Keep latest handlers in refs for Media Session & keyboard shortcuts
  useEffect(() => {
    togglePlayRef.current = togglePlay;
    prevTrackRef.current = prevTrack;
    seekRef.current = seek;
  });

  // Wire browser Media Session API for laptop/phone media keys and lock screens
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!currentSong) {
      ms.metadata = null;
      ms.playbackState = 'none';
      return;
    }
    try {
      ms.metadata = new MediaMetadata({
        title: currentSong.title,
        artist: currentSong.artist_name,
        album: `AffectiveBeat · ${currentSong.primary_expression.charAt(0).toUpperCase() + currentSong.primary_expression.slice(1)}`,
      });
      ms.playbackState = isPlaying ? 'playing' : 'paused';
      ms.setActionHandler('play', () => togglePlayRef.current());
      ms.setActionHandler('pause', () => togglePlayRef.current());
      ms.setActionHandler('previoustrack', () => prevTrackRef.current());
      ms.setActionHandler('nexttrack', () => nextTrackRef.current());
      ms.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seekRef.current(details.seekTime);
      });
    } catch {
      // Ignore browsers with partial Media Session support
    }
  }, [currentSong, isPlaying]);

  // Global keyboard shortcuts: Space (play/pause), ArrowLeft/Right (prev/next), M (mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (!currentSong) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayRef.current();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prevTrackRef.current();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nextTrackRef.current();
      } else if (e.key === 'm' || e.key === 'M') {
        setVolume(volume > 0 ? 0 : lastNonZeroVolumeRef.current || 0.5);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentSong, volume, setVolume]);

  // Replace ONLY upcoming tracks — never interrupts the currently playing track
  const replaceUpcomingQueue = useCallback((songs: Song[]) => {
    setQueue((prev) => {
      if (!currentSong) return songs;
      const filtered = songs.filter((s) => s.id !== currentSong.id);
      const keepPrefix = prev.includes(currentSong) ? [currentSong] : [currentSong];
      return [...keepPrefix, ...filtered];
    });
  }, [currentSong]);

  const getWaveformData = useCallback(() => synthRef.current.getWaveformData(), []);

  const toggleFavourite = async (song: Song) => {
    if (!user || song.id < 0) return;
    const res = await apiFetch<{ is_favourite: boolean }>(`/api/favourites/${song.id}`, { method: 'POST' });
    setFavouriteIds((prev) => {
      const next = new Set(prev);
      if (res.is_favourite) next.add(song.id);
      else next.delete(song.id);
      return next;
    });
  };

  const submitFeedback = async (
    song: Song,
    rating: number,
    type: 'like' | 'dislike' | 'explicit_rating',
    eta?: number,
  ) => {
    if (!user || song.id < 0) return null;
    const res = await apiFetch<{ prev_pref_value: number; new_pref_value: number; genre_name: string }>(
      '/api/recommend/feedback',
      {
        method: 'POST',
        body: JSON.stringify({ song_id: song.id, rating, feedback_type: type, eta }),
      },
    );
    await refreshPreferences();
    return res;
  };

  return (
    <PlayerContext.Provider
      value={{
        currentSong,
        queue,
        isPlaying,
        playbackError,
        currentTime,
        duration,
        volume,
        shuffle,
        repeat,
        autoQueueByMood,
        setAutoQueueByMood,
        favouriteIds,
        playSong,
        playLocalFile,
        togglePlay,
        nextTrack,
        prevTrack,
        seek,
        setVolume,
        toggleShuffle: () => setShuffle((s) => !s),
        cycleRepeat: () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
        addToQueue: (song) => setQueue((q) => (q.some((s) => s.id === song.id) ? q : [...q, song])),
        replaceUpcomingQueue,
        removeFromQueue: (songId) => setQueue((q) => q.filter((s) => s.id !== songId)),
        setQueueSongs: (songs) => setQueue(songs),
        getWaveformData,
        toggleFavourite,
        refreshFavourites,
        submitFeedback,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
