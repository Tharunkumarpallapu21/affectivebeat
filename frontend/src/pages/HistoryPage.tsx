import React, { useEffect, useState } from 'react';
import { Clock, Disc3, Play, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { usePlayer } from '../context/PlayerContext';
import { AlbumArt } from '../components/AlbumArt';
import { EmptyStateCard } from '../components/MotionPrimitives';
import { EXPR_META, type HistoryItem } from '../types';

export function HistoryPage() {
  const { playSong, submitFeedback } = usePlayer();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const load = () => {
    apiFetch<HistoryItem[]>('/api/history?limit=150').then(setItems).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const clearAll = async () => {
    await apiFetch('/api/history', { method: 'DELETE' });
    setItems([]);
  };

  const rate = async (h: HistoryItem, val: number, kind: 'like' | 'dislike') => {
    const res = await submitFeedback(h.song, val, kind);
    if (res) {
      setToast(`${res.genre_name} taste updated: ${res.prev_pref_value.toFixed(3)} → ${res.new_pref_value.toFixed(3)}`);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 hairline-b">
        <div>
          <div className="eyebrow mb-1">Timeline</div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">History</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Skips never count against a genre—only thumbs up or down changes your taste.
          </p>
        </div>
        {items.length > 0 && (
          <button onClick={clearAll} className="btn-danger text-xs shrink-0">
            <Trash2 className="w-4 h-4" strokeWidth={1.6} /> Clear history
          </button>
        )}
      </div>

      {toast && (
        <div className="py-2.5 px-4 rounded-full bg-[var(--bg-wash)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs flex justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="text-[var(--text-muted)]">dismiss</button>
        </div>
      )}

      {items.length === 0 ? (
        <EmptyStateCard
          icon={<Clock className="w-6 h-6" strokeWidth={1.5} />}
          title="Nothing played yet"
          description="Nothing queued yet. Pick a mood or play any track."
          action={
            <Link to="/player" className="btn-primary text-xs">
              <Disc3 className="w-3.5 h-3.5" strokeWidth={1.65} /> Open Player
            </Link>
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="hairline-b eyebrow">
              <tr>
                <th className="py-2.5 pr-4 font-medium">Track</th>
                <th className="py-2.5 px-4 font-medium">Mood</th>
                <th className="py-2.5 px-4 font-medium hidden sm:table-cell">Played</th>
                <th className="py-2.5 pl-4 font-medium text-right">Feedback</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {items.map((h) => {
                const meta = EXPR_META[h.song.primary_expression];
                return (
                  <tr key={h.id} className="hover:bg-[var(--bg-wash)] transition-colors">
                    <td className="py-3.5 pr-4">
                      <button
                        onClick={() => playSong(h.song, items.map((i) => i.song))}
                        className="flex items-center gap-3 text-left min-w-0 group"
                      >
                        <AlbumArt expression={h.song.primary_expression} genreName={h.song.genre_name} seed={h.song.catalog_index} size="xs">
                          <Play className="w-3 h-3 fill-current ml-0.5 opacity-0 group-hover:opacity-90 transition-opacity" style={{ color: '#121317' }} />
                        </AlbumArt>
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--text-primary)] truncate">{h.song.title}</div>
                          <div className="text-xs text-[var(--text-secondary)] truncate">{h.song.artist_name} · {h.song.genre_name}</div>
                        </div>
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`text-[11px] px-2.5 py-0.5 rounded-full border font-medium whitespace-nowrap ${meta.bg}`}>
                        {meta.label}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-[var(--text-muted)] hidden sm:table-cell whitespace-nowrap">
                      {new Date(h.played_at).toLocaleString()}
                    </td>
                    <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => rate(h, 1.0, 'like')}
                        className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[#68B09F] mr-1"
                        title="Like"
                        aria-label={`Like ${h.song.title}`}
                      >
                        <ThumbsUp className="w-4 h-4" strokeWidth={1.6} />
                      </button>
                      <button
                        onClick={() => rate(h, 0.0, 'dislike')}
                        className="p-1.5 rounded-full text-[var(--text-muted)] hover:text-[#7DA4C9]"
                        title="Dislike"
                        aria-label={`Dislike ${h.song.title}`}
                      >
                        <ThumbsDown className="w-4 h-4" strokeWidth={1.6} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
