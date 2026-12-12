'use client';

import React, {useMemo} from 'react';
import {Check, Trash2, X} from 'lucide-react';
import {AttemptRecord, OPERATION_META, Operation} from '@/lib/math-engine';

interface FluencyPanelProps {
  history: AttemptRecord[];
  bestStreak: number;
  onClearHistory: () => void;
  onFocusOperation: (op: Operation) => void;
}

export function formatDuration(ms: number): string {
  if (ms <= 0) return '0.0d';
  return `${(ms / 1000).toFixed(1)}d`;
}

export default function FluencyPanel({
  history,
  bestStreak,
  onClearHistory,
  onFocusOperation,
}: FluencyPanelProps) {
  const stats = useMemo(() => {
    const total = history.length;
    const correctCount = history.filter((item) => item.isCorrect).length;
    const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const validTimes = history.filter((item) => item.isCorrect);
    const avgMs =
      validTimes.length > 0
        ? validTimes.reduce((acc, item) => acc + item.durationMs, 0) / validTimes.length
        : 0;
    return {total, correctCount, accuracy, avgMs};
  }, [history]);

  const opBreakdown = useMemo(() => {
    const ops: Operation[] = ['add', 'sub', 'mul'];
    const rows = ops.map((op) => {
      const items = history.filter((h) => h.op === op && h.mode !== 'chain');
      const total = items.length;
      const correct = items.filter((h) => h.isCorrect);
      const accuracy = total > 0 ? Math.round((correct.length / total) * 100) : 0;
      const avgMs =
        correct.length > 0
          ? correct.reduce((sum, h) => sum + h.durationMs, 0) / correct.length
          : 0;
      return {op, total, accuracy, avgMs};
    });

    // Identify weakest bottleneck (lowest accuracy or slowest among attempted ops with >=2 attempts)
    const eligible = rows.filter((r) => r.total >= 2);
    let bottleneck: Operation | null = null;
    if (eligible.length > 0) {
      const sorted = [...eligible].sort((a, b) => {
        if (a.accuracy !== b.accuracy) return a.accuracy - b.accuracy;
        return b.avgMs - a.avgMs;
      });
      bottleneck = sorted[0].op;
    }
    return {rows, bottleneck};
  }, [history]);

  return (
    <section
      id="riwayat"
      className="mt-14 border-t border-slate-200 pt-10 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Statistik Kelancaran &amp; Riwayat
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Pantau kecepatan reaksi dan akurasi per operasi untuk melihat bagian mana yang masih butuh latihan.
          </p>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hapus Riwayat</span>
          </button>
        )}
      </div>

      {/* 4-column unboxed typographic KPI strip */}
      <div className="mt-6 grid grid-cols-2 gap-6 border-y border-slate-200 py-5 sm:grid-cols-4 dark:border-slate-800">
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Soal
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {stats.total}
          </div>
        </div>
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Akurasi
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {stats.accuracy}%
          </div>
        </div>
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Runtunan Terbaik
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {bestStreak}
          </div>
        </div>
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Rata-rata Waktu
          </div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {formatDuration(stats.avgMs)}
          </div>
        </div>
      </div>

      {/* Per-Operation Fluency Diagnostic */}
      {stats.total > 0 && (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {opBreakdown.rows.map((row) => {
            const meta = OPERATION_META[row.op];
            const isBottleneck = opBreakdown.bottleneck === row.op;
            return (
              <div
                key={row.op}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {meta.label} ({meta.symbol})
                  </span>
                  {isBottleneck && (
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                      Perlu Fokus
                    </span>
                  )}
                </div>

                {row.total === 0 ? (
                  <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
                    Belum ada data latihan
                  </p>
                ) : (
                  <div className="mt-3 flex items-baseline justify-between gap-3 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                    <span>
                      Akurasi:{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {row.accuracy}%
                      </strong>
                    </span>
                    <span>
                      Rata-rata:{' '}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatDuration(row.avgMs)}
                      </strong>
                    </span>
                    <span>{row.total} soal</span>
                  </div>
                )}

                <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onFocusOperation(row.op)}
                    className="text-xs font-medium text-blue-600 transition-colors hover:text-blue-700 hover:underline dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    Latih khusus {meta.shortLabel.toLowerCase()} saja →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent History Table */}
      {history.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Belum ada riwayat soal. Mulai jawab soal di atas untuk memetakan kecepatan hitung mentalmu.
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-3 pr-4">Soal</th>
                <th className="px-4 py-3">Jawabanmu</th>
                <th className="px-4 py-3">Kunci</th>
                <th className="px-4 py-3">Waktu</th>
                <th className="py-3 pl-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {history.slice(0, 15).map((item) => {
                const sym = OPERATION_META[item.op].symbol;
                return (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-900/60"
                  >
                    <td className="py-3 pr-4 font-mono font-medium text-slate-900 tabular-nums dark:text-slate-100">
                      {item.expressionLabel ?? `${item.a} ${sym} ${item.b}`}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                      {item.skipped ? '—' : item.userAnswer}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600 tabular-nums dark:text-slate-400">
                      {item.correctAnswer}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {formatDuration(item.durationMs)}
                    </td>
                    <td className="py-3 pl-4 text-right">
                      {item.isCorrect ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Benar</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{item.skipped ? 'Dilewati' : 'Salah'}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
