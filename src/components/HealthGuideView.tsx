import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Search } from 'lucide-react';
import { HEALTH_CONDITIONS } from '../data/healthGuide.ts';
import type { HealthCondition } from '../types.ts';

interface HealthGuideViewProps {
  initialConditionId?: string | null;
  onFindSpecialist: (specialization: string) => void;
}

export function HealthGuideView({ initialConditionId, onFindSpecialist }: HealthGuideViewProps) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialConditionId || HEALTH_CONDITIONS[0].id);

  useEffect(() => {
    if (initialConditionId) setSelectedId(initialConditionId);
  }, [initialConditionId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return HEALTH_CONDITIONS;
    return HEALTH_CONDITIONS.filter((c) => {
      const hay = `${c.name} ${c.hindiName} ${c.categoryGroup} ${c.overview} ${c.commonSymptoms.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [query]);

  const selected: HealthCondition | undefined =
    filtered.find((c) => c.id === selectedId) || HEALTH_CONDITIONS.find((c) => c.id === selectedId) || filtered[0];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="pb-6 border-b border-slate-200">
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 tracking-tight">
          Disease &amp; Health Information Guide
        </h1>
        <p className="text-sm sm:text-base text-slate-600 mt-1.5 max-w-2xl">
          Educational reference covering 17 major health categories in India. Conditions are never automatically mapped to prescriptions.
        </p>

        <div className="mt-5 max-w-md relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conditions, symptoms, or Hindi name…"
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
          />
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Category list */}
        <aside className="lg:col-span-4 space-y-1.5 max-h-[720px] overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <p className="text-sm text-slate-500 p-4">No matching health topics found.</p>
          ) : (
            filtered.map((c) => {
              const active = selected?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left px-4 py-3 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-50 border-blue-200 text-blue-900'
                      : 'bg-white border-transparent hover:bg-slate-50 hover:border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-semibold text-sm">{c.name}</span>
                    <span className="text-xs text-slate-500 shrink-0">{c.categoryGroup}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{c.hindiName}</p>
                </button>
              );
            })
          )}
        </aside>

        {/* Detailed educational reader */}
        <div className="lg:col-span-8">
          {selected && (
            <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-7">
              <div className="pb-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-emerald-700">{selected.categoryGroup}</p>
                  <h2 className="mt-1 font-display font-bold text-2xl sm:text-3xl text-slate-900">
                    {selected.name}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">{selected.hindiName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onFindSpecialist(selected.recommendedSpecialists[0])}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Consult {selected.recommendedSpecialists[0]} <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div>
                <h3 className="font-display font-semibold text-base text-slate-900 mb-2">Overview</h3>
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed">{selected.overview}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                <div>
                  <h3 className="font-display font-semibold text-sm text-slate-900 mb-2.5">Common Symptoms</h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                    {selected.commonSymptoms.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                </div>
                <div>
                  <h3 className="font-display font-semibold text-sm text-slate-900 mb-2.5">Possible Causes</h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                    {selected.possibleCauses.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                </div>
                <div>
                  <h3 className="font-display font-semibold text-sm text-slate-900 mb-2.5">Risk Factors</h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                    {selected.riskFactors.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                </div>
                <div>
                  <h3 className="font-display font-semibold text-sm text-slate-900 mb-2.5">Prevention</h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                    {selected.prevention.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                </div>
              </div>

              <div className="pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <h3 className="font-display font-semibold text-sm text-emerald-800 mb-2.5">
                    General Supportive Care
                  </h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                    {selected.generalCareInfo.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                </div>
                <div>
                  <h3 className="font-display font-semibold text-sm text-blue-800 mb-2.5">
                    When to Consult a Doctor
                  </h3>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                    {selected.whenToConsult.map((s) => <li key={s}>{s}</li>)}
                  </ul>
                </div>
              </div>

              <div className="p-4 sm:p-5 rounded-xl bg-red-50 border border-red-200">
                <div className="flex items-center gap-2 text-red-900 font-semibold text-sm mb-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Emergency Warning Signs (Call 108 / 112)</span>
                </div>
                <ul className="space-y-1 text-sm text-red-800 list-disc pl-5">
                  {selected.emergencySigns.map((s) => <li key={s}>{s}</li>)}
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                <span>Relevant specialists: {selected.recommendedSpecialists.join(' · ')}</span>
                <span>Educational info only — consult a qualified doctor for treatment.</span>
              </div>
            </article>
          )}
        </div>
      </div>
    </div>
  );
}
