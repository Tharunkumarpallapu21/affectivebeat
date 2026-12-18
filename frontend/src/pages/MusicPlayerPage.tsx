import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { FolderOpen, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { usePlayer } from '../context/PlayerContext';
import { useSession } from '../context/SessionContext';
import { AlbumArt } from '../components/AlbumArt';
import { WaveformVisualizer } from '../components/WaveformVisualizer';
import { EXPR_META, EXPRESSIONS, type Expression, type Genre, type Song } from '../types';

export function MusicPlayerPage() {
  const {
    currentSong,
    queue,
    isPlaying,
    currentTime,
    duration,
    shuffle,
    repeat,
    playSong,
    playLocalFile,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    toggleShuffle,
    cycleRepeat,
    removeFromQueue,
    setQueueSongs,
    getWaveformData,
  } = usePlayer();
  const { timeline, dominantMood, manualOverride, setManualOverride, setManualPrefOnly, runStep } = useSession();

  const [catalog, setCatalog] = useState<Song[]>([]);
  const [genres, setGenres] = useState<Genre[]>([]);
  const [search, setSearch] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadArtist, setUploadArtist] = useState('My Library');
  const [uploadGenre, setUploadGenre] = useState<number>(1);
  const [uploadExpr, setUploadExpr] = useState<Expression>('happy');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadRightsConfirmed, setUploadRightsConfirmed] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);

  const loadCatalog = () => {
    const qs = new URLSearchParams({ limit: '100' });
    if (search.trim()) qs.set('search', search.trim());
    apiFetch<Song[]>(`/api/catalog/songs?${qs}`).then(setCatalog).catch(() => {});
  };

  useEffect(() => {
    apiFetch<Genre[]>('/api/catalog/genres').then((g) => {
      setGenres(g);
      if (g.length > 0) setUploadGenre(g[0].id);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [search]);

  const handleInstantLocal = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    playLocalFile(file, dominantMood);
    setUploadMsg(`Playing “${file.name}” locally in your browser.`);
    e.target.value = '';
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || !uploadTitle.trim()) return;
    if (!uploadRightsConfirmed) {
      setUploadMsg('Please confirm you have the rights to upload this audio file.');
      return;
    }
    setUploadMsg('Saving track…');
    try {
      const form = new FormData();
      form.append('file', uploadFile);
      form.append('title', uploadTitle.trim());
      form.append('artist_name', uploadArtist.trim() || 'My Library');
      form.append('genre_id', String(uploadGenre));
      form.append('primary_expression', uploadExpr);
      const song = await apiFetch<Song>('/api/catalog/songs/upload', { method: 'POST', body: form });
      setUploadMsg(`Saved “${song.title}” to your private library.`);
      setUploadTitle('');
      setUploadFile(null);
      setUploadRightsConfirmed(false);
      loadCatalog();
      playSong(song, [song, ...queue]);
    } catch (err) {
      setUploadMsg(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const activeMood: Expression = currentSong?.primary_expression ?? dominantMood;
  const meta = EXPR_META[activeMood];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 hairline-b">
        <div>
          <div className="eyebrow mb-1">Now Playing</div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">Music Player</h1>
        </div>
        <label className="btn-secondary text-xs cursor-pointer shrink-0">
          <FolderOpen className="w-4 h-4" strokeWidth={1.6} />
          Open local file
          <input type="file" accept=".mp3,.wav,.ogg,.m4a,.flac,.webm" onChange={handleInstantLocal} className="hidden" />
        </label>
      </div>

      {/* Editorial 7/5 Asymmetric Player Stage */}
      <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 min-w-0 items-start">
        {/* LEFT (7 cols) — Physical Sleeve Cover, Controls, Waveform & Mood Strip */}
        <div className="lg:col-span-7 space-y-6 min-w-0">
          <div className="flex flex-col sm:flex-row items-center gap-7">
            <AlbumArt
              expression={activeMood}
              genreName={currentSong?.genre_name ?? 'Ambient'}
              seed={currentSong?.catalog_index ?? 3}
              size="xl"
              glow
            />
            <div className="flex-1 min-w-0 w-full space-y-4 text-center sm:text-left">
              <div className="space-y-1">
                <span className={`inline-block text-[11px] px-2.5 py-0.5 rounded-full border font-medium ${meta.bg}`}>
                  {meta.label} · {currentSong?.genre_name ?? 'Ready'}
                </span>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] truncate pt-1">
                  {currentSong?.title ?? 'Pick a song to listen'}
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  {currentSong
                    ? `${currentSong.artist_name}${currentSong.tempo_bpm > 0 ? ` · ${currentSong.tempo_bpm} BPM` : ''}`
                    : 'Local audio synthesis or your own files.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={duration || 120}
                  step={0.5}
                  value={currentTime}
                  onChange={(e) => seek(Number(e.target.value))}
                  className="w-full cursor-pointer"
                  disabled={!currentSong}
                />
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                  <span>{Math.floor(currentTime / 60)}:{String(Math.floor(currentTime % 60)).padStart(2, '0')}</span>
                  <span>{Math.floor((duration || 0) / 60)}:{String(Math.floor((duration || 0) % 60)).padStart(2, '0')}</span>
                </div>
              </div>

              <div className="flex items-center justify-center sm:justify-start gap-2.5">
                <button
                  onClick={toggleShuffle}
                  className={`p-2 rounded-full transition-colors ${shuffle ? 'text-[var(--mood-accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
                  aria-label="Toggle shuffle"
                >
                  <Shuffle className="w-4 h-4" strokeWidth={1.65} />
                </button>
                <button onClick={prevTrack} className="btn-secondary p-2.5" aria-label="Previous track">
                  <SkipBack className="w-4 h-4" strokeWidth={1.65} />
                </button>
                <motion.button
                  whileTap={{ scale: 0.94 }}
                  onClick={() => {
                    if (currentSong) togglePlay();
                    else if (catalog.length > 0) playSong(catalog[0], catalog.slice(0, 15));
                  }}
                  className="btn-primary h-12 w-12 rounded-full p-0"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                >
                  {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
                </motion.button>
                <button onClick={nextTrack} className="btn-secondary p-2.5" aria-label="Next track">
                  <SkipForward className="w-4 h-4" strokeWidth={1.65} />
                </button>
                <button
                  onClick={cycleRepeat}
                  className={`p-2 rounded-full transition-colors ${repeat !== 'off' ? 'text-[var(--mood-accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
                  aria-label="Cycle repeat mode"
                >
                  {repeat === 'one' ? <Repeat1 className="w-4 h-4" strokeWidth={1.65} /> : <Repeat className="w-4 h-4" strokeWidth={1.65} />}
                </button>
              </div>
            </div>
          </div>

          <WaveformVisualizer playing={isPlaying} color={meta.color} getWaveformData={getWaveformData} height={92} />

          {/* Mood Timeline Tracker */}
          <div className="space-y-2.5 pt-2">
            <div className="flex justify-between items-baseline">
              <span className="eyebrow">Mood Timeline</span>
              <span className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">{timeline.length} steps</span>
            </div>
            {timeline.length > 0 ? (
              <div className="flex gap-1 h-5 rounded-full overflow-hidden bg-[var(--bg-wash)] p-1">
                {timeline.slice(-40).map((pt, i) => (
                  <div
                    key={`${pt.step}-${i}`}
                    title={`Step ${pt.step}: ${pt.dominantExpr}`}
                    className="flex-1 rounded-full transition-colors"
                    style={{ backgroundColor: EXPR_META[pt.dominantExpr].color, opacity: pt.isFallback ? 0.4 : 0.92 }}
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">Your mood shifts will show up here as you listen.</p>
            )}
          </div>

          {/* Calming Override Pills */}
          <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2">
            <span className="eyebrow mr-1">Shift mood</span>
            {EXPRESSIONS.map((e) => {
              const active = manualOverride === e;
              return (
                <motion.button
                  key={e}
                  whileTap={{ scale: 0.96 }}
                  onClick={async () => {
                    setManualPrefOnly(false);
                    setManualOverride(e);
                    await runStep({ input_source: 'manual', available: false, override_expression: e, override_preference_only: false });
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                    active ? 'text-[#0B0C10] border-transparent' : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                  style={active ? { backgroundColor: EXPR_META[e].color } : undefined}
                >
                  {EXPR_META[e].label}
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* RIGHT (5 cols) — Open Hairline-Divided Queue */}
        <div className="lg:col-span-5 space-y-3 min-w-0">
          <div className="flex items-baseline justify-between pb-2 hairline-b">
            <h3 className="text-lg font-semibold tracking-[-0.02em]">Queue ({queue.length})</h3>
            {queue.length > 0 && (
              <button onClick={() => setQueueSongs([])} className="text-xs text-[var(--text-muted)] hover:text-[#fda4af]">
                Clear
              </button>
            )}
          </div>
          {queue.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)] py-8">Nothing queued yet. Pick a mood or play any track.</p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] max-h-[460px] overflow-y-auto pr-1">
              {queue.map((s) => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between gap-2.5 py-3 px-2 -mx-2 rounded-xl text-xs transition-colors ${
                    currentSong?.id === s.id ? 'bg-[var(--bg-wash)]' : 'hover:bg-[var(--bg-wash)]'
                  }`}
                >
                  <button onClick={() => playSong(s, queue)} className="flex items-center gap-3 text-left min-w-0 flex-1">
                    <AlbumArt expression={s.primary_expression} genreName={s.genre_name} seed={s.catalog_index} size="xs" />
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--text-primary)] truncate text-sm">{s.title}</div>
                      <div className="text-[var(--text-secondary)] truncate">{s.artist_name} · {s.primary_expression}</div>
                    </div>
                  </button>
                  <button onClick={() => removeFromQueue(s.id)} className="p-1.5 text-[var(--text-muted)] hover:text-[#fda4af]" aria-label="Remove from queue">
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Lower Open Sections: Private Upload + Library Search */}
      <div className="grid lg:grid-cols-2 gap-8 pt-6 border-t border-[var(--border-hairline)] min-w-0">
        <form onSubmit={handleUpload} className="space-y-4 min-w-0 overflow-hidden">
          <div className="eyebrow flex items-center gap-2">
            <Upload className="w-3.5 h-3.5" strokeWidth={1.6} /> Upload private track
          </div>
          <div className="grid sm:grid-cols-2 gap-3 min-w-0">
            <input className="input-light min-w-0" placeholder="Track title" value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} required />
            <input className="input-light min-w-0" placeholder="Artist" value={uploadArtist} onChange={(e) => setUploadArtist(e.target.value)} />
            <select className="input-light min-w-0" value={uploadGenre} onChange={(e) => setUploadGenre(Number(e.target.value))}>
              {genres.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <select className="input-light min-w-0" value={uploadExpr} onChange={(e) => setUploadExpr(e.target.value as Expression)}>
              {EXPRESSIONS.map((e) => <option key={e} value={e}>{EXPR_META[e].label}</option>)}
            </select>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center min-w-0">
            <input type="file" accept=".mp3,.wav,.ogg,.m4a,.flac,.webm" onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)} className="text-xs text-[var(--text-secondary)] w-full min-w-0 sm:flex-1" required />
            <motion.button whileTap={{ scale: 0.98 }} type="submit" disabled={!uploadRightsConfirmed} className="btn-primary text-xs shrink-0">Save & play</motion.button>
          </div>
          <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={uploadRightsConfirmed}
              onChange={(e) => setUploadRightsConfirmed(e.target.checked)}
              required
              className="mt-0.5 shrink-0 accent-[var(--mood-accent)]"
            />
            <span>
              I confirm I have the rights to upload this audio file.{' '}
              <Link to="/terms" className="text-[var(--status-active)] hover:underline">Terms</Link>
            </span>
          </label>
          {uploadMsg && <p className="text-xs text-[var(--mood-accent)] font-medium">{uploadMsg}</p>}
        </form>

        <div className="space-y-3 min-w-0 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="eyebrow">Library Search</span>
            <input className="input-light sm:max-w-[200px] py-1.5 text-xs" placeholder="Search title…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="divide-y divide-[var(--border-hairline)] max-h-56 overflow-y-auto pr-1">
            {catalog.map((s) => (
              <div
                key={s.id}
                onClick={() => playSong(s, catalog.slice(0, 20))}
                className="flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-lg hover:bg-[var(--bg-wash)] cursor-pointer text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlbumArt expression={s.primary_expression} genreName={s.genre_name} seed={s.catalog_index} size="xs" />
                  <div className="truncate">
                    <span className="font-semibold text-[var(--text-primary)]">{s.title}</span>
                    <span className="text-[var(--text-muted)]"> · {s.artist_name}</span>
                  </div>
                </div>
                <span className="text-[var(--text-muted)] shrink-0">{s.genre_name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
