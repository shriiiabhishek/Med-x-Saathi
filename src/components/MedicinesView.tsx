import { useEffect, useMemo, useState } from 'react';
import { Search, ShoppingBag, X } from 'lucide-react';
import { MEDICINE_CATEGORIES } from '../data/catalog.ts';
import { formatINR } from '../lib/assets.ts';
import type { MedicineProduct } from '../types.ts';

interface MedicinesViewProps {
  medicines: MedicineProduct[];
  initialQuery?: string;
  cartCount: number;
  onAddToCart: (med: MedicineProduct) => void;
  onOpenCart: () => void;
}

export function MedicinesView({
  medicines,
  initialQuery,
  cartCount,
  onAddToCart,
  onOpenCart,
}: MedicinesViewProps) {
  const [query, setQuery] = useState(initialQuery || '');
  const [category, setCategory] = useState('All');
  const [rxFilter, setRxFilter] = useState<'all' | 'otc' | 'required'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'generic' | 'branded'>('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState(0);
  const [selectedMed, setSelectedMed] = useState<MedicineProduct | null>(null);

  useEffect(() => {
    if (typeof initialQuery === 'string') setQuery(initialQuery);
  }, [initialQuery]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return medicines.filter((m) => {
      if (category !== 'All' && m.category !== category) return false;
      if (rxFilter === 'required' && !m.prescriptionRequired) return false;
      if (rxFilter === 'otc' && m.prescriptionRequired) return false;
      if (typeFilter === 'generic' && !m.isGeneric) return false;
      if (typeFilter === 'branded' && m.isGeneric) return false;
      if (inStockOnly && (!m.inStock || m.stockQty <= 0)) return false;
      if (maxPrice > 0 && m.sellingPrice > maxPrice) return false;
      if (q) {
        const hay =
          `${m.name} ${m.brandName} ${m.genericName} ${m.activeIngredients} ${m.composition} ${m.category} ${m.manufacturer}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [medicines, query, category, rxFilter, typeFilter, inStockOnly, maxPrice]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 tracking-tight">
            Online Medicine Store (India Catalogue)
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
            Reference sample catalogue across 20 pharmacy categories. Prescription-only medicines and Schedule H1 antibiotics require a valid prescription and pharmacist verification before fulfillment.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCart}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ShoppingBag className="w-4 h-4" />
          <span className="tabular-nums">Cart ({cartCount})</span>
        </button>
      </div>

      {/* Smart search & filters */}
      <div className="mt-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search medicine, brand, generic name, or composition…"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="All">All 20 Categories</option>
              {MEDICINE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={rxFilter}
              onChange={(e) => setRxFilter(e.target.value as 'all' | 'otc' | 'required')}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">OTC &amp; Rx</option>
              <option value="otc">OTC Only</option>
              <option value="required">Rx Required</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | 'generic' | 'branded')}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">Brand &amp; Generic</option>
              <option value="generic">Generic</option>
              <option value="branded">Branded</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(e) => setInStockOnly(e.target.checked)}
              className="rounded border-slate-300 text-blue-700"
            />
            <span>Available stock only</span>
          </label>
          <label className="inline-flex items-center gap-2">
            <span>Max Price:</span>
            <select
              value={maxPrice}
              onChange={(e) => setMaxPrice(Number(e.target.value))}
              className="px-2.5 py-1 border border-slate-300 rounded-md bg-white text-slate-800"
            >
              <option value={0}>Any</option>
              <option value={100}>Under ₹100</option>
              <option value={250}>Under ₹250</option>
              <option value={750}>Under ₹750</option>
            </select>
          </label>
          <span className="ml-auto tabular-nums text-slate-500">
            Showing {filtered.length} reference listing{filtered.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Results grid */}
      {filtered.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm text-slate-600">No medicines matched your current search and filters.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategory('All');
              setRxFilter('all');
              setTypeFilter('all');
              setInStockOnly(false);
              setMaxPrice(0);
            }}
            className="mt-3 text-sm font-semibold text-blue-700 hover:underline cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((med) => (
            <article
              key={med.id}
              className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between hover:border-blue-200 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{med.category}</span>
                  <span
                    className={
                      med.prescriptionRequired
                        ? 'text-red-700 font-medium'
                        : 'text-emerald-700 font-medium'
                    }
                  >
                    {med.prescriptionRequired ? `${med.scheduleClass} · Rx` : med.scheduleClass}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedMed(med)}
                  className="mt-2 text-left block w-full cursor-pointer"
                >
                  <h2 className="font-display font-semibold text-base text-slate-900 hover:text-blue-700 transition-colors">
                    {med.name}
                  </h2>
                </button>
                <p className="text-xs text-slate-600 mt-1">
                  Generic: {med.genericName} · {med.strength}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {med.packSize} · {med.isGeneric ? 'Generic' : 'Branded'}
                </p>
                <p className="text-xs text-slate-500 mt-2 truncate">
                  Pharmacy: {med.pharmacyName}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                <div className="font-mono tabular-nums">
                  <span className="text-base font-semibold text-slate-900">{formatINR(med.sellingPrice)}</span>
                  <span className="text-xs text-slate-400 line-through ml-2">{formatINR(med.mrp)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedMed(med)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                  >
                    Details
                  </button>
                  <button
                    type="button"
                    disabled={!med.inStock || med.stockQty <= 0}
                    onClick={() => onAddToCart(med)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-40"
                  >
                    {med.inStock && med.stockQty > 0 ? 'Add to Cart' : 'Out of Stock'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Product Detail Modal */}
      {selectedMed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">
                  {selectedMed.category} · {selectedMed.scheduleClass}
                </p>
                <h3 className="font-display font-bold text-lg text-slate-900 mt-0.5">
                  {selectedMed.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMed(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-sm">
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                <div>
                  <dt className="text-slate-500">Brand Name</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{selectedMed.brandName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Generic Name</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{selectedMed.genericName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Active Ingredients</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{selectedMed.activeIngredients}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Composition &amp; Strength</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{selectedMed.composition} ({selectedMed.strength})</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Manufacturer</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{selectedMed.manufacturer}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Pack Size</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{selectedMed.packSize}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Batch / Mfg / Expiry</dt>
                  <dd className="font-mono text-slate-900 mt-0.5 tabular-nums">
                    {selectedMed.batchNumber} · {selectedMed.mfgDate} → {selectedMed.expiryDate}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Availability</dt>
                  <dd className="font-medium text-slate-900 mt-0.5 tabular-nums">
                    {selectedMed.inStock ? `In sample stock (${selectedMed.stockQty} units)` : 'Out of stock'}
                  </dd>
                </div>
              </dl>

              <div className="pt-4 border-t border-slate-200 space-y-3 text-xs text-slate-700 leading-relaxed">
                <div>
                  <span className="font-semibold text-slate-900">Storage Instructions: </span>
                  {selectedMed.storageInstructions}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Side Effects / Precautions: </span>
                  {selectedMed.sideEffectsInfo}
                </div>
                <div>
                  <span className="font-semibold text-slate-900">Alternatives Policy: </span>
                  MedSaathi never automatically substitutes medicines. Any alternative must match exact active ingredients, strength, and dosage form and be confirmed by a registered pharmacist or prescribing doctor.
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Listed by <strong>{selectedMed.pharmacyName}</strong>. Sample reference catalogue entry — confirm live pricing, batch, and licence before dispensing.
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="font-mono tabular-nums">
                  <span className="text-lg font-bold text-slate-900">{formatINR(selectedMed.sellingPrice)}</span>
                  <span className="text-xs text-slate-400 line-through ml-2">MRP {formatINR(selectedMed.mrp)}</span>
                </div>
                <button
                  type="button"
                  disabled={!selectedMed.inStock || selectedMed.stockQty <= 0}
                  onClick={() => {
                    onAddToCart(selectedMed);
                    setSelectedMed(null);
                  }}
                  className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-40"
                >
                  Add to Cart
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
