import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ListMusic, Play, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { usePlayer } from '../context/PlayerContext';
import { useSession } from '../context/SessionContext';
import { AlbumArt } from '../components/AlbumArt';
import { EmptyStateCard } from '../components/MotionPrimitives';
import { EXPR_META, EXPRESSIONS, type Expression, type Playlist } from '../types';

export function PlaylistsPage() {
  const { playSong } = usePlayer();
  const { dominantMood } = useSession();
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [moodTag, setMoodTag] = useState<Expression>('neutral');
  const [syncWithMood, setSyncWithMood] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const load = async () => {
    const data = await apiFetch<Playlist[]>('/api/playlists');
    setPlaylists(data);
    if (selectedId === null && data.length > 0) setSelectedId(data[0].id);
  };

  useEffect(() => {
    load().catch(() => {});
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const pl = await apiFetch<Playlist>('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ name: name.trim(), description: desc.trim(), kind: 'expression', tag: moodTag }),
    });
    setName('');
    setDesc('');
    setShowCreate(false);
    setSelectedId(pl.id);
    await load();
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/playlists/${id}`, { method: 'DELETE' });
    setSelectedId(null);
    await load();
  };

  const handleRemoveTrack = async (plId: number, songId: number) => {
    await apiFetch(`/api/playlists/${plId}/tracks/${songId}`, { method: 'DELETE' });
    await load();
  };

  const displayedPlaylists = syncWithMood
    ? playlists.filter((p) => !p.tag || p.tag === dominantMood || p.kind === 'favourites')
    : playlists;
  const active = displayedPlaylists.find((p) => p.id === selectedId) ?? displayedPlaylists[0] ?? null;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 hairline-b">
        <div>
          <div className="eyebrow mb-1">Collections</div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">Playlists</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[var(--bg-wash)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={syncWithMood}
              onChange={(e) => setSyncWithMood(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#0D7490] rounded"
            />
            Sync with {EXPR_META[dominantMood].label}
          </label>
          <motion.button whileTap={{ scale: 0.97 }} onClick={() => setShowCreate((v) => !v)} className="btn-primary text-xs">
            <Plus className="w-4 h-4" strokeWidth={1.65} /> New playlist
          </motion.button>
        </div>
      </div>

      {showCreate && (
        <motion.form
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          onSubmit={handleCreate}
          className="grid sm:grid-cols-4 gap-3 pb-6 hairline-b"
        >
          <input className="input-light" placeholder="Playlist name" value={name} onChange={(e) => setName(e.target.value)} required />
          <input className="input-light" placeholder="Short note (optional)" value={desc} onChange={(e) => setDesc(e.target.value)} />
          <select className="input-light" value={moodTag} onChange={(e) => setMoodTag(e.target.value as Expression)}>
            {EXPRESSIONS.map((e) => <option key={e} value={e}>{EXPR_META[e].label}</option>)}
          </select>
          <button type="submit" className="btn-primary text-xs">Create</button>
        </motion.form>
      )}

      <div className="grid md:grid-cols-12 gap-8 items-start">
        {/* Left: open hairline list */}
        <div className="md:col-span-4 divide-y divide-[var(--border-hairline)]">
          {displayedPlaylists.map((p, idx) => {
            const expr = (p.tag && p.tag in EXPR_META ? p.tag : 'neutral') as Expression;
            const selected = active?.id === p.id;
            return (
              <button
                key={p.id}
                onClick={() => setSelectedId(p.id)}
                className={`w-full text-left py-3 px-2 -mx-2 rounded-xl flex items-center gap-3 transition-colors ${
                  selected ? 'bg-[var(--bg-wash)]' : 'hover:bg-[var(--bg-wash)]'
                }`}
              >
                <AlbumArt expression={expr} genreName="Ambient" size="sm" seed={p.id + idx * 5} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm text-[var(--text-primary)] truncate">{p.name}</div>
                  <div className="text-xs text-[var(--text-muted)] font-mono tabular-nums mt-0.5">
                    {p.tracks.length} tracks
                  </div>
                </div>
                {p.kind !== 'favourites' && (
                  <span
                    onClick={(e) => { e.stopPropagation(); handleDelete(p.id); }}
                    className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[#fda4af]"
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.6} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right: open track list */}
        <div className="md:col-span-8 space-y-5">
          {active ? (
            <>
              <div className="flex items-center justify-between gap-4 pb-4 hairline-b">
                <div className="flex items-center gap-4 min-w-0">
                  <AlbumArt
                    expression={(active.tag && active.tag in EXPR_META ? active.tag : 'neutral') as Expression}
                    genreName="Indie"
                    size="md"
                    seed={active.id * 3}
                    glow
                  />
                  <div className="min-w-0">
                    <h2 className="text-xl font-semibold tracking-[-0.02em] truncate">{active.name}</h2>
                    <p className="text-xs text-[var(--text-secondary)] truncate">{active.description || 'Your collection'}</p>
                  </div>
                </div>
                {active.tracks.length > 0 && (
                  <button onClick={() => playSong(active.tracks[0], active.tracks)} className="btn-primary text-xs shrink-0">
                    <Play className="w-3.5 h-3.5 fill-current" /> Play all
                  </button>
                )}
              </div>
              {active.tracks.length === 0 ? (
                <EmptyStateCard
                  icon={<ListMusic className="w-6 h-6" strokeWidth={1.5} />}
                  title={`“${active.name}” is empty`}
                  description="Tap + on any song in Recommendations to save it here."
                  action={
                    <Link to="/recommendations" className="btn-primary text-xs">
                      <Sparkles className="w-3.5 h-3.5" strokeWidth={1.65} /> Browse picks
                    </Link>
                  }
                />
              ) : (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {active.tracks.map((s, idx) => (
                    <div key={s.id} className="flex items-center justify-between gap-3 py-3 px-2 -mx-2 rounded-xl hover:bg-[var(--bg-wash)] transition-colors">
                      <button onClick={() => playSong(s, active.tracks)} className="flex items-center gap-3 min-w-0 flex-1 text-left">
                        <span className="w-4 text-center text-[11px] font-mono tabular-nums text-[var(--text-muted)]">{idx + 1}</span>
                        <AlbumArt expression={s.primary_expression} genreName={s.genre_name} seed={s.catalog_index} size="xs" />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-[var(--text-primary)] truncate">{s.title}</div>
                          <div className="text-xs text-[var(--text-secondary)] truncate">{s.artist_name} · {s.genre_name}</div>
                        </div>
                      </button>
                      <button onClick={() => handleRemoveTrack(active.id, s.id)} className="p-1.5 text-[var(--text-muted)] hover:text-[#fda4af]" aria-label="Remove track">
                        <Trash2 className="w-4 h-4" strokeWidth={1.6} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-[var(--text-muted)]">Select or create a playlist.</p>
          )}
        </div>
      </div>
    </div>
  );
}
