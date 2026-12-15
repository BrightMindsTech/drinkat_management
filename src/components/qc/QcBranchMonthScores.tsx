'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
function currentMonthKey() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Amman',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  return `${parts.find((p) => p.type === 'year')?.value}-${parts.find((p) => p.type === 'month')?.value}`;
}

type Comp = { key: string; weight: number; raw: number | null; status: string; evidenceCount: number };
type Row = {
  branchId: string;
  branchName: string;
  total: number | null;
  inspectionPass: number;
  inspectionFail: number;
  noteCount: number;
  complaintCount: number;
  components: Comp[];
};

export function QcBranchMonthScores() {
  const { t, locale } = useLanguage();
  const [periodKey, setPeriodKey] = useState(() => currentMonthKey());
  const [currentPeriodKey, setCurrentPeriodKey] = useState(() => currentMonthKey());
  const [prevPeriodKey, setPrevPeriodKey] = useState(periodKey);
  const [nextPeriodKey, setNextPeriodKey] = useState(periodKey);
  const [scores, setScores] = useState<Row[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (month: string) => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/qc-reports/branch-scores?periodKey=${encodeURIComponent(month)}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        periodKey?: string;
        prevPeriodKey?: string;
        nextPeriodKey?: string;
        currentPeriodKey?: string;
        scores?: Row[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'unavailable');
      setPeriodKey(json.periodKey || month);
      setPrevPeriodKey(json.prevPeriodKey || month);
      setNextPeriodKey(json.nextPeriodKey || month);
      setCurrentPeriodKey(json.currentPeriodKey || currentMonthKey());
      const rows = [...(json.scores ?? [])].sort((a, b) => {
        if (a.total == null && b.total == null) return a.branchName.localeCompare(b.branchName);
        if (a.total == null) return 1;
        if (b.total == null) return -1;
        if (b.total !== a.total) return b.total - a.total;
        return a.branchName.localeCompare(b.branchName);
      });
      setScores(rows);
    } catch {
      setErr(t.qcOps.qcReportsFailed);
      setScores([]);
    } finally {
      setLoading(false);
    }
  }, [t.qcOps.qcReportsFailed]);

  useEffect(() => {
    void load(periodKey);
  }, [load, periodKey]);

  const canNext = nextPeriodKey <= currentPeriodKey;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-app-primary">{t.nav.branchScore}</h1>
        <p className="mt-1 text-sm leading-relaxed text-app-muted">{t.qcOps.qcBranchMonthHint}</p>
      </div>
    <section className="space-y-3 rounded-3xl border border-gray-200 bg-white p-4 dark:border-ios-dark-separator dark:bg-ios-dark-elevated">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="min-h-11 rounded-full border px-3 text-sm touch-manipulation"
          onClick={() => setPeriodKey(prevPeriodKey)}
        >
          {locale === 'ar' ? 'الشهر السابق' : 'Previous'}
        </button>
        <p className="text-sm font-medium tabular-nums text-app-primary">{periodKey}</p>
        <button
          type="button"
          className="min-h-11 rounded-full border px-3 text-sm touch-manipulation disabled:opacity-40"
          disabled={!canNext}
          onClick={() => canNext && setPeriodKey(nextPeriodKey)}
        >
          {locale === 'ar' ? 'الشهر التالي' : 'Next'}
        </button>
      </div>
      {loading ? <p className="text-sm text-app-muted">{t.qcOps.qcReportsLoading}</p> : null}
      {err ? <p className="text-sm text-red-600">{err}</p> : null}
      <ul className="divide-y divide-gray-100 dark:divide-ios-dark-separator">
        {scores.map((row) => {
          const open = openId === row.branchId;
          return (
            <li key={row.branchId}>
              <button
                type="button"
                onClick={() => setOpenId(open ? null : row.branchId)}
                className="flex w-full items-center justify-between gap-3 py-3 text-start touch-manipulation"
              >
                <span className="min-w-0 truncate font-semibold text-app-primary">{row.branchName}</span>
                <span className="shrink-0 text-xl font-bold tabular-nums text-app-primary">
                  {row.total == null ? '—' : row.total.toFixed(0)}
                </span>
              </button>
              {open ? (
                <ul className="space-y-1 pb-3 text-sm text-app-muted">
                  {row.components.map((c) => (
                    <li key={c.key} className="flex justify-between gap-2">
                      <span>
                        {c.key === 'inspections'
                          ? t.qcOps.qcBranchMonthInspections
                          : c.key === 'notes'
                            ? t.qcOps.qcBranchMonthNotes
                            : t.qcOps.qcBranchMonthComplaints}{' '}
                        ({c.weight}%)
                      </span>
                      <span className="tabular-nums">
                        {c.raw == null ? '—' : c.raw.toFixed(0)}
                        {c.key === 'inspections' && c.evidenceCount
                          ? ` · ${row.inspectionPass}/${row.inspectionPass + row.inspectionFail}`
                          : c.evidenceCount
                            ? ` · ${c.evidenceCount}`
                            : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      {!loading && scores.length === 0 ? (
        <p className="text-sm text-app-muted">{locale === 'ar' ? 'لا توجد فروع.' : 'No branches.'}</p>
      ) : null}
    </section>
    </div>
  );
}
