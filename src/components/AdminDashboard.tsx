import { useEffect, useState, type FormEvent } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import { formatDateShort, formatINR, formatStatusLabel } from '../lib/assets.ts';
import type {
  AdminOverview,
  AuditLogEntry,
  DoctorListing,
  PharmacyListing,
  SafeUser,
  SupportTicket,
} from '../types.ts';

interface AdminDashboardProps {
  user: SafeUser | null;
  onAdminAuth: (user: SafeUser) => void;
  onLogout: () => void;
  onDirectoryChanged: () => void;
}

export function AdminDashboard({ user, onAdminAuth, onLogout, onDirectoryChanged }: AdminDashboardProps) {
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checking, setChecking] = useState(true);
  const [claimName, setClaimName] = useState('');
  const [claimEmail, setClaimEmail] = useState('');
  const [claimPass, setClaimPass] = useState('');
  const [authError, setAuthError] = useState('');

  const [tab, setTab] = useState<'overview' | 'doctors' | 'pharmacies' | 'complaints' | 'audit'>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [doctors, setDoctors] = useState<DoctorListing[]>([]);
  const [pharmacies, setPharmacies] = useState<PharmacyListing[]>([]);
  const [complaints, setComplaints] = useState<SupportTicket[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  useEffect(() => {
    apiRequest<{ needsSetup: boolean }>('/api/auth/admin-status')
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  const loadOverview = async () => {
    const res = await apiRequest<{
      overview: AdminOverview;
      doctors: DoctorListing[];
      pharmacies: PharmacyListing[];
      complaints: SupportTicket[];
      auditLogs: AuditLogEntry[];
    }>('/api/admin/overview');
    setOverview(res.overview);
    setDoctors(res.doctors);
    setPharmacies(res.pharmacies);
    setComplaints(res.complaints);
    setAuditLogs(res.auditLogs);
  };

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadOverview();
    }
  }, [user]);

  const handleClaimAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/admin-claim', {
        method: 'POST',
        body: JSON.stringify({ fullName: claimName, email: claimEmail, password: claimPass }),
      });
      setAuthToken(res.token);
      onAdminAuth(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to complete admin setup.');
    }
  };

  const handleVerifyDoctor = async (id: string, status: 'verified' | 'rejected') => {
    const res = await apiRequest<{ doctor: DoctorListing }>(`/api/admin/doctors/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setDoctors((prev) => prev.map((d) => (d.id === id ? res.doctor : d)));
    onDirectoryChanged();
    void loadOverview();
  };

  const handleVerifyPharmacy = async (id: string, status: 'verified' | 'rejected') => {
    const res = await apiRequest<{ pharmacy: PharmacyListing }>(`/api/admin/pharmacies/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setPharmacies((prev) => prev.map((p) => (p.id === id ? res.pharmacy : p)));
    onDirectoryChanged();
    void loadOverview();
  };

  if (checking) {
    return <div className="max-w-4xl mx-auto px-4 py-16 text-sm text-slate-500">Loading admin console…</div>;
  }

  if (user?.role !== 'admin') {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-blue-700" />
            <h1 className="font-display font-bold text-xl text-slate-900">
              {needsSetup ? 'Initial Admin Setup' : 'Admin Access Required'}
            </h1>
          </div>

          {needsSetup ? (
            <form onSubmit={handleClaimAdmin} className="space-y-4">
              <p className="text-sm text-slate-600 leading-relaxed">
                No administrator account exists yet. Create the first admin account securely below. This one-time setup locks automatically once claimed.
              </p>
              <input
                required
                placeholder="Administrator Full Name"
                value={claimName}
                onChange={(e) => setClaimName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
              <input
                required
                type="email"
                placeholder="Admin Email Address"
                value={claimEmail}
                onChange={(e) => setClaimEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
              <input
                required
                type="password"
                minLength={8}
                placeholder="Choose strong password (min 8 chars)"
                value={claimPass}
                onChange={(e) => setClaimPass(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
              {authError && <p className="text-xs text-red-700">{authError}</p>}
              <button type="submit" className="w-full py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer">
                Claim Admin Account
              </button>
            </form>
          ) : (
            <p className="text-sm text-slate-600">
              Please sign in with an administrator account using the Sign In button in the top bar.
            </p>
          )}
        </div>
      </div>
    );
  }

  const maxBar = Math.max(
    1,
    ...(overview?.monthlyStats.map((m) => Math.max(m.registrations, m.orders, m.consultations)) || [1]),
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900">
            MedSaathi Admin Console
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Signed in as {user.fullName} ({user.email})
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

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(['overview', 'doctors', 'pharmacies', 'complaints', 'audit'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3.5 py-1.5 text-sm font-medium rounded-md capitalize cursor-pointer ${
              tab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t === 'audit' ? 'Audit Logs' : t}
          </button>
        ))}
      </div>

      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Registered Patients', val: overview.totalPatients },
              { label: 'Verified Doctors', val: `${overview.verifiedDoctors} / ${overview.totalDoctors}` },
              { label: 'Verified Pharmacies', val: `${overview.verifiedPharmacies} / ${overview.totalPharmacies}` },
              { label: 'Catalogue Medicines', val: overview.totalMedicines },
              { label: 'Pending Prescriptions', val: overview.pendingPrescriptions },
              { label: 'Completed Orders', val: overview.completedOrders },
              { label: 'Total Orders (Demo)', val: overview.totalOrders },
              { label: 'Demo Order Value', val: formatINR(overview.demoOrderValue) },
            ].map((k) => (
              <div key={k.label} className="p-4 rounded-xl border border-slate-200 bg-white">
                <p className="text-xs text-slate-500">{k.label}</p>
                <p className="font-mono font-bold text-xl text-slate-900 mt-1 tabular-nums">{k.val}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Monthly Activity Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h2 className="font-display font-semibold text-base text-slate-900 mb-4">Monthly Activity (Live Store)</h2>
              <svg viewBox="0 0 360 170" className="w-full h-44" role="img" aria-label="Monthly platform activity bar chart">
                {overview.monthlyStats.map((m, i) => {
                  const x = 24 + i * 54;
                  const regH = (m.registrations / maxBar) * 110;
                  const ordH = (m.orders / maxBar) * 110;
                  const aptH = (m.consultations / maxBar) * 110;
                  return (
                    <g key={m.month}>
                      <rect x={x} y={135 - regH} width="10" height={Math.max(2, regH)} rx="2" fill="#0B57D0" />
                      <rect x={x + 12} y={135 - ordH} width="10" height={Math.max(2, ordH)} rx="2" fill="#059669" />
                      <rect x={x + 24} y={135 - aptH} width="10" height={Math.max(2, aptH)} rx="2" fill="#64748B" />
                      <text x={x + 17} y={156} fontSize="11" textAnchor="middle" fill="#64748B">
                        {m.month}
                      </text>
                    </g>
                  );
                })}
                <line x1="12" y1="135" x2="348" y2="135" stroke="#E2E8F0" />
              </svg>
              <div className="mt-2 flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-blue-700" />Patients</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />Orders</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-xs bg-slate-500" />Appointments</span>
              </div>
            </div>

            {/* Rx Verification Breakdown */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display font-semibold text-base text-slate-900">Prescription Verification Breakdown</h2>
              {overview.rxBreakdown.map((row) => {
                const total = Math.max(1, overview.rxBreakdown.reduce((s, x) => s + x.count, 0));
                const pct = Math.round((row.count / total) * 100);
                return (
                  <div key={row.label} className="space-y-1.5">
                    <div className="flex justify-between text-xs text-slate-700">
                      <span>{row.label}</span>
                      <span className="font-mono tabular-nums">{row.count} ({pct}%)</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          row.label === 'Verified'
                            ? 'bg-emerald-600'
                            : row.label === 'Rejected'
                              ? 'bg-red-600'
                              : 'bg-blue-700'
                        }`}
                        style={{ width: `${Math.max(row.count > 0 ? 4 : 0, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'doctors' && (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
          {doctors.map((d) => (
            <div key={d.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-sm text-slate-900">{d.fullName} · {d.specialization}</p>
                <p className="text-xs text-slate-500">
                  {d.stateMedicalCouncil} · Reg: {d.registrationNumber} · Status: {formatStatusLabel(d.verificationStatus)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleVerifyDoctor(d.id, 'verified')}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg cursor-pointer"
                >
                  Verify
                </button>
                <button
                  type="button"
                  onClick={() => handleVerifyDoctor(d.id, 'rejected')}
                  className="px-3 py-1.5 text-xs font-semibold bg-red-50 text-red-800 border border-red-200 rounded-lg cursor-pointer"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'pharmacies' && (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
          {pharmacies.map((p) => (
            <div key={p.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-sm text-slate-900">{p.pharmacyName}</p>
                <p className="text-xs text-slate-500">
                  DL: {p.drugLicenceNumber} · {p.city} · Status: {formatStatusLabel(p.verificationStatus)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleVerifyPharmacy(p.id, 'verified')}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg cursor-pointer"
                >
                  Verify
                </button>
                <button
                  type="button"
                  onClick={() => handleVerifyPharmacy(p.id, 'rejected')}
                  className="px-3 py-1.5 text-xs font-semibold bg-red-50 text-red-800 border border-red-200 rounded-lg cursor-pointer"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'complaints' && (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-200">
          {complaints.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No support requests or complaints logged yet.</p>
          ) : (
            complaints.map((c) => (
              <div key={c.id} className="p-4 space-y-1">
                <p className="font-semibold text-sm text-slate-900">{c.id} · {c.category} — {c.name}</p>
                <p className="text-xs text-slate-600">{c.message}</p>
                <p className="text-xs text-slate-500">{c.contact} · {formatDateShort(c.createdAt)} · {formatStatusLabel(c.status)}</p>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="text-left p-3 font-semibold">Timestamp</th>
                <th className="text-left p-3 font-semibold">Role</th>
                <th className="text-left p-3 font-semibold">Action</th>
                <th className="text-left p-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="p-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">{formatDateShort(log.timestamp)}</td>
                  <td className="p-3 font-medium text-slate-700 capitalize">{log.actorRole}</td>
                  <td className="p-3 font-mono text-slate-900">{log.action}</td>
                  <td className="p-3 text-slate-600">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
