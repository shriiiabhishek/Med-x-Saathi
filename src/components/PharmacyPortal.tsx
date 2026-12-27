import { useEffect, useState, type FormEvent } from 'react';
import { LogOut, Plus } from 'lucide-react';
import { MEDICINE_CATEGORIES } from '../data/catalog.ts';
import { apiRequest } from '../lib/api.ts';
import { formatINR, formatStatusLabel } from '../lib/assets.ts';
import type { MedicineCategory, MedicineOrder, MedicineProduct, PrescriptionRecord, SafeUser } from '../types.ts';

interface PharmacyPortalProps {
  user: SafeUser;
  onLogout: () => void;
  onInventoryChanged: () => void;
}

export function PharmacyPortal({ user, onLogout, onInventoryChanged }: PharmacyPortalProps) {
  const [tab, setTab] = useState<'inventory' | 'orders' | 'rx'>('inventory');
  const [medicines, setMedicines] = useState<MedicineProduct[]>([]);
  const [orders, setOrders] = useState<MedicineOrder[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Add medicine form
  const [name, setName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [category, setCategory] = useState<MedicineCategory>('Tablets');
  const [mrp, setMrp] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [stockQty, setStockQty] = useState('50');
  const [expiryDate, setExpiryDate] = useState('2028-06');
  const [rxRequired, setRxRequired] = useState(false);

  const loadData = async () => {
    try {
      const [medRes, ordRes, rxRes] = await Promise.all([
        apiRequest<{ medicines: MedicineProduct[] }>('/api/medicines'),
        apiRequest<{ orders: MedicineOrder[] }>('/api/orders'),
        apiRequest<{ prescriptions: PrescriptionRecord[] }>('/api/prescriptions'),
      ]);
      setMedicines(medRes.medicines);
      setOrders(ordRes.orders);
      setPrescriptions(rxRes.prescriptions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load pharmacy data.');
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const flash = (msg: string) => {
    setError('');
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3000);
  };

  const handleAddMedicine = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ medicine: MedicineProduct }>('/api/medicines', {
        method: 'POST',
        body: JSON.stringify({
          name,
          genericName,
          category,
          mrp: Number(mrp),
          sellingPrice: Number(sellingPrice || mrp),
          stockQty: Number(stockQty),
          expiryDate,
          prescriptionRequired: rxRequired,
        }),
      });
      setMedicines((prev) => [res.medicine, ...prev]);
      setName('');
      setGenericName('');
      setMrp('');
      setSellingPrice('');
      onInventoryChanged();
      flash(`Added ${res.medicine.name} to catalogue.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add medicine.');
    }
  };

  const handleStockBump = async (med: MedicineProduct, delta: number) => {
    const res = await apiRequest<{ medicine: MedicineProduct }>(`/api/medicines/${med.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ stockQty: Math.max(0, med.stockQty + delta) }),
    });
    setMedicines((prev) => prev.map((m) => (m.id === med.id ? res.medicine : m)));
    onInventoryChanged();
  };

  const handleVerifyRx = async (id: string, status: 'verified' | 'rejected') => {
    const res = await apiRequest<{ prescription: PrescriptionRecord }>(`/api/prescriptions/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setPrescriptions((prev) => prev.map((p) => (p.id === id ? res.prescription : p)));
    await loadData();
    flash(`Prescription ${id} marked as ${status}.`);
  };

  const handleOrderStatus = async (id: string, status: string) => {
    const res = await apiRequest<{ order: MedicineOrder }>(`/api/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setOrders((prev) => prev.map((o) => (o.id === id ? res.order : o)));
    flash(`Order ${id} updated to ${formatStatusLabel(status)}.`);
  };

  const inputClass = 'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900">
            Pharmacy Portal — {user.pharmacyName || user.fullName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Drug Licence: {user.drugLicenceNumber || 'Pending'} · Status:{' '}
            <span className={user.verificationStatus === 'verified' ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
              {formatStatusLabel(user.verificationStatus)}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
        >
          <LogOut className="w-4 h-4" /> Sign Out
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {[
          { id: 'inventory' as const, label: 'Inventory' },
          { id: 'rx' as const, label: `Rx Review (${prescriptions.filter((p) => p.verificationStatus === 'pending').length})` },
          { id: 'orders' as const, label: `Orders (${orders.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-1.5 text-sm font-medium rounded-md cursor-pointer ${
              tab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {feedback && <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">{feedback}</div>}
      {error && <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>}

      {tab === 'inventory' && (
        <div className="space-y-6">
          <form onSubmit={handleAddMedicine} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="font-display font-semibold text-base text-slate-900 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-blue-700" /> Add Medicine Listing
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input required placeholder="Medicine Name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
              <input required placeholder="Generic Name" value={genericName} onChange={(e) => setGenericName(e.target.value)} className={inputClass} />
              <select value={category} onChange={(e) => setCategory(e.target.value as MedicineCategory)} className={inputClass}>
                {MEDICINE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input required type="number" min={1} placeholder="MRP (₹)" value={mrp} onChange={(e) => setMrp(e.target.value)} className={inputClass} />
              <input type="number" min={1} placeholder="Selling Price (₹)" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className={inputClass} />
              <input type="number" min={0} placeholder="Stock Qty" value={stockQty} onChange={(e) => setStockQty(e.target.value)} className={inputClass} />
              <input placeholder="Expiry (YYYY-MM)" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className={inputClass} />
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={rxRequired} onChange={(e) => setRxRequired(e.target.checked)} />
                <span>Prescription required (Schedule H)</span>
              </label>
              <button type="submit" className="py-2 px-4 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer">
                Save Medicine
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left p-3 font-semibold">Medicine</th>
                  <th className="text-left p-3 font-semibold">Category</th>
                  <th className="text-right p-3 font-semibold">Price</th>
                  <th className="text-left p-3 font-semibold">Expiry</th>
                  <th className="text-right p-3 font-semibold">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {medicines.slice(0, 25).map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="p-3">
                      <p className="font-medium text-slate-900">{m.name}</p>
                      <p className="text-xs text-slate-500">{m.prescriptionRequired ? 'Rx' : 'OTC'} · {m.genericName}</p>
                    </td>
                    <td className="p-3 text-xs text-slate-600">{m.category}</td>
                    <td className="p-3 text-right font-mono tabular-nums">{formatINR(m.sellingPrice)}</td>
                    <td className="p-3 font-mono text-xs tabular-nums text-slate-600">{m.expiryDate}</td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-2 font-mono text-xs tabular-nums">
                        <button type="button" onClick={() => handleStockBump(m, -5)} className="px-2 py-0.5 border border-slate-300 rounded cursor-pointer">-5</button>
                        <span className="min-w-[2.5rem] text-center font-semibold">{m.stockQty}</span>
                        <button type="button" onClick={() => handleStockBump(m, 5)} className="px-2 py-0.5 border border-slate-300 rounded cursor-pointer">+5</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'rx' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {prescriptions.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No prescriptions queued for review.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {prescriptions.map((rx) => (
                <div key={rx.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">
                      {rx.id} · Patient: {rx.patientName}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Doctor: {rx.doctorName} · {rx.type === 'doctor_issued' ? 'Digital Rx' : `Uploaded file: ${rx.fileName}`}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">Status: {formatStatusLabel(rx.verificationStatus)}</p>
                  </div>
                  {rx.verificationStatus === 'pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleVerifyRx(rx.id, 'verified')}
                        className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg cursor-pointer"
                      >
                        Approve Rx
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyRx(rx.id, 'rejected')}
                        className="px-3 py-1.5 text-xs font-semibold bg-red-50 text-red-800 border border-red-200 rounded-lg cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'orders' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {orders.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No incoming medicine orders yet.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {orders.map((ord) => (
                <div key={ord.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="font-mono font-semibold text-sm text-slate-900">{ord.id} · {ord.customerName}</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {formatINR(ord.totalAmount)} · Rx: {formatStatusLabel(ord.prescriptionStatus)} · Status: {formatStatusLabel(ord.orderStatus)}
                    </p>
                  </div>
                  <select
                    value={ord.orderStatus}
                    onChange={(e) => handleOrderStatus(ord.id, e.target.value)}
                    className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="awaiting_rx_review">Awaiting Rx Review</option>
                    <option value="accepted">Accepted</option>
                    <option value="packed">Packed</option>
                    <option value="out_for_delivery">Out for Delivery</option>
                    <option value="delivered">Delivered</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
