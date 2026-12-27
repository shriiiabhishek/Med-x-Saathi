import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  FileCheck2,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import { formatDateShort, formatStatusLabel } from '../lib/assets.ts';
import type {
  AppNotification,
  Appointment,
  PrescriptionMedicineItem,
  PrescriptionRecord,
  SafeUser,
} from '../types.ts';

interface DoctorPortalProps {
  user: SafeUser | null;
  onDoctorAuth: (user: SafeUser) => void;
  onLogout: () => void;
}

interface DoctorStatus {
  configured: boolean;
  envConfigured: boolean;
  needsSetup: boolean;
}

export function DoctorPortal({ user, onDoctorAuth, onLogout }: DoctorPortalProps) {
  const [status, setStatus] = useState<DoctorStatus | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const [patientName, setPatientName] = useState('');
  const [patientUserId, setPatientUserId] = useState('');
  const [doctorNameOverride, setDoctorNameOverride] = useState('');
  const [linkedAppointmentId, setLinkedAppointmentId] = useState('');
  const [diagnosisSummary, setDiagnosisSummary] = useState('');
  const [doctorNotes, setDoctorNotes] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [medicines, setMedicines] = useState<PrescriptionMedicineItem[]>([
    { name: '', strength: '', dosage: '', frequency: '', duration: '', instructions: '' },
  ]);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const isDoctor = user?.role === 'doctor';

  useEffect(() => {
    if (isDoctor) return;
    apiRequest<DoctorStatus>('/api/auth/doctor-status')
      .then((res) => setStatus(res))
      .catch(() => setStatus({ configured: false, envConfigured: false, needsSetup: true }));
  }, [isDoctor]);

  const loadData = useCallback(async (showSpinner = false) => {
    if (!isDoctor) return;
    if (showSpinner) setRefreshing(true);
    try {
      const [aptRes, rxRes, ntfRes] = await Promise.all([
        apiRequest<{ appointments: Appointment[] }>('/api/appointments'),
        apiRequest<{ prescriptions: PrescriptionRecord[] }>('/api/prescriptions'),
        apiRequest<{ notifications: AppNotification[]; unreadCount: number }>('/api/notifications'),
      ]);
      setAppointments(aptRes.appointments);
      setPrescriptions(rxRes.prescriptions);
      setNotifications(ntfRes.notifications);
      setUnreadCount(ntfRes.unreadCount);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load doctor workspace.');
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }, [isDoctor]);

  useEffect(() => {
    if (!isDoctor) return;
    void loadData();
    const timer = window.setInterval(() => {
      void loadData(false);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [isDoctor, loadData]);

  const handleDoctorClaim = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (passcode.trim().length < 6) {
      setAuthError('Choose a shared password of at least 6 characters.');
      return;
    }
    if (passcode.trim() !== confirmPasscode.trim()) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/doctor-claim', {
        method: 'POST',
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      setAuthToken(res.token);
      setPasscode('');
      setConfirmPasscode('');
      onDoctorAuth(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to set shared password.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDoctorLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/doctor-login', {
        method: 'POST',
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      setAuthToken(res.token);
      setPasscode('');
      onDoctorAuth(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid doctor password.');
    } finally {
      setAuthBusy(false);
    }
  };

  const updateMedicine = (idx: number, field: keyof PrescriptionMedicineItem, value: string) => {
    setMedicines((prev) => prev.map((m, i) => (i === idx ? { ...m, [field]: value } : m)));
  };

  const prefillRxFromAppointment = (apt: Appointment) => {
    setPatientName(apt.forMemberName || apt.patientName);
    setPatientUserId(apt.patientUserId);
    setDoctorNameOverride(apt.doctorName);
    setLinkedAppointmentId(apt.id);
    setDiagnosisSummary(apt.symptomsSummary || '');
    setFeedback(`Loaded appointment ${apt.id} into prescription form.`);
  };

  const handleIssueRx = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    const validMeds = medicines.filter((m) => m.name.trim().length > 0);
    if (validMeds.length === 0) {
      setError('Add at least one medicine entry.');
      return;
    }
    try {
      const res = await apiRequest<{ prescription: PrescriptionRecord }>('/api/prescriptions/issue', {
        method: 'POST',
        body: JSON.stringify({
          patientName,
          patientUserId: patientUserId || undefined,
          doctorName: doctorNameOverride || undefined,
          appointmentId: linkedAppointmentId || undefined,
          diagnosisSummary,
          doctorNotes,
          followUpDate,
          medicines: validMeds,
        }),
      });
      setPrescriptions((prev) => [res.prescription, ...prev]);
      setPatientName('');
      setPatientUserId('');
      setDoctorNameOverride('');
      setLinkedAppointmentId('');
      setDiagnosisSummary('');
      setDoctorNotes('');
      setFollowUpDate('');
      setMedicines([{ name: '', strength: '', dosage: '', frequency: '', duration: '', instructions: '' }]);
      setFeedback(`Issued read-only digital prescription ${res.prescription.id} and notified the patient.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue prescription.');
    }
  };

  const updateAppointmentStatus = async (
    id: string,
    nextStatus: 'accepted' | 'declined' | 'completed',
  ) => {
    setError('');
    try {
      const res = await apiRequest<{ appointment: Appointment }>(`/api/appointments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setAppointments((prev) => prev.map((a) => (a.id === id ? res.appointment : a)));
      setFeedback(`Appointment ${id} marked ${formatStatusLabel(nextStatus)} — notification sent to patient.`);
      void loadData(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update appointment.');
    }
  };

  const markNotificationRead = async (id: string) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600';

  if (!isDoctor) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display font-bold text-xl text-slate-900">Doctor Portal Access</h1>
              <p className="text-xs text-slate-500">Single shared password for all doctors</p>
            </div>
          </div>

          {!status ? (
            <p className="text-sm text-slate-500">Checking portal setup…</p>
          ) : status.needsSetup ? (
            <form onSubmit={handleDoctorClaim} className="space-y-4">
              <p className="text-sm text-slate-600 leading-relaxed">
                Set one shared password for the Doctor Portal. Using this password, you can view all patient appointment notifications, accept or decline bookings, and issue prescriptions.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Create Shared Doctor Password (min 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className={inputClass}
                  placeholder="Enter shared password"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Confirm Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  className={inputClass}
                  placeholder="Re-enter shared password"
                />
              </div>
              {authError && <p className="text-xs text-red-700">{authError}</p>}
              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {authBusy ? 'Saving…' : 'Set Password & Open Doctor Portal'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleDoctorLogin} className="space-y-4">
              <p className="text-sm text-slate-600 leading-relaxed">
                Enter the single shared Doctor Portal password to see incoming patient appointment notifications and accept or decline bookings.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Shared Doctor Password</label>
                <input
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className={inputClass}
                  placeholder="Enter shared doctor password"
                />
              </div>
              {authError && <p className="text-xs text-red-700">{authError}</p>}
              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {authBusy ? 'Signing In…' : 'Sign In to Doctor Portal'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const statusTextClass = (st: Appointment['status']) => {
    if (st === 'accepted' || st === 'completed') return 'text-emerald-700';
    if (st === 'declined' || st === 'cancelled') return 'text-red-700';
    return 'text-amber-700';
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900">
            Doctor Portal — {user.fullName}
          </h1>
          <p className="text-sm text-slate-600 mt-1 tabular-nums">
            {user.specialization || 'Doctor'} · {appointments.length} appointment(s) ·{' '}
            <span className={unreadCount > 0 ? 'text-blue-700 font-semibold' : 'text-slate-600'}>
              {unreadCount} unread notification(s)
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void loadData(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Incoming Patient Notifications */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-blue-700" />
            <h2 className="font-display font-semibold text-base text-slate-900">
              Patient Notifications
              {unreadCount > 0 && (
                <span className="ml-2 font-mono text-xs text-blue-700 tabular-nums">({unreadCount} new)</span>
              )}
            </h2>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" /> Mark all read
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">
            No patient notifications yet. New appointment bookings and cancellations will appear here automatically.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 max-h-72 overflow-y-auto">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 flex items-start justify-between gap-4 ${n.read ? 'bg-white' : 'bg-blue-50/50'}`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {!n.read && <span className="text-blue-700 mr-1.5">•</span>}
                    {n.title}
                  </p>
                  <p className="text-xs text-slate-700 mt-0.5">{n.message}</p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {formatDateShort(n.createdAt)} {n.appointmentId ? `· ${n.appointmentId}` : ''}
                  </p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(n.id)}
                    className="text-xs font-medium text-blue-700 hover:underline shrink-0 cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* All Patient Appointments Queue */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="font-display font-semibold text-base text-slate-900">
              All Patient Appointments
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Accepting or declining notifies the patient in their dashboard immediately.
            </p>
          </div>
          {appointments.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No patient appointments booked yet.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {appointments.map((apt) => (
                <div key={apt.id} className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {apt.forMemberName || apt.patientName}{' '}
                        <span className="font-mono text-xs font-normal text-slate-500">· {apt.id}</span>
                      </p>
                      <p className="text-xs text-blue-700 font-medium mt-0.5">
                        {apt.doctorName} · {apt.specialization}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                        {apt.date} · {apt.slot} · {formatStatusLabel(apt.mode)}
                      </p>
                      {apt.symptomsSummary && (
                        <p className="text-xs text-slate-500 mt-1">Problem: {apt.symptomsSummary}</p>
                      )}
                    </div>
                    <span className={`text-xs font-semibold shrink-0 ${statusTextClass(apt.status)}`}>
                      {formatStatusLabel(apt.status)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(apt.status === 'pending' || apt.status === 'scheduled') && (
                      <>
                        <button
                          type="button"
                          onClick={() => void updateAppointmentStatus(apt.id, 'accepted')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void updateAppointmentStatus(apt.id, 'declined')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Decline
                        </button>
                      </>
                    )}
                    {apt.status === 'accepted' && (
                      <button
                        type="button"
                        onClick={() => void updateAppointmentStatus(apt.id, 'completed')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" /> Mark Completed
                      </button>
                    )}
                    {apt.status !== 'declined' && apt.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => prefillRxFromAppointment(apt)}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 hover:bg-blue-50 rounded-lg cursor-pointer"
                      >
                        Write Rx
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Issue Digital Prescription */}
        <div className="lg:col-span-6 space-y-6">
          <form onSubmit={handleIssueRx} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-blue-700" />
              <h2 className="font-display font-semibold text-lg text-slate-900">
                Issue Digital Prescription
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Locked read-only after issue. Selecting &ldquo;Write Rx&rdquo; on an appointment notifies that patient directly.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Patient Name *</label>
                <input required value={patientName} onChange={(e) => setPatientName(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Doctor Name (Optional)</label>
                <input
                  value={doctorNameOverride}
                  onChange={(e) => setDoctorNameOverride(e.target.value)}
                  className={inputClass}
                  placeholder="e.g., Dr. Rohan Kulkarni"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Assessment</label>
                <input value={diagnosisSummary} onChange={(e) => setDiagnosisSummary(e.target.value)} className={inputClass} placeholder="Brief assessment" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Follow-Up Date</label>
                <input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} className={inputClass} />
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Prescribed Medicines</span>
                <button
                  type="button"
                  onClick={() =>
                    setMedicines((prev) => [
                      ...prev,
                      { name: '', strength: '', dosage: '', frequency: '', duration: '', instructions: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Row
                </button>
              </div>
              {medicines.map((m, idx) => (
                <div key={idx} className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center">
                  <input
                    required={idx === 0}
                    placeholder="Medicine Name"
                    value={m.name}
                    onChange={(e) => updateMedicine(idx, 'name', e.target.value)}
                    className={`${inputClass} sm:col-span-4`}
                  />
                  <input
                    placeholder="Strength"
                    value={m.strength}
                    onChange={(e) => updateMedicine(idx, 'strength', e.target.value)}
                    className={`${inputClass} sm:col-span-2`}
                  />
                  <input
                    placeholder="Dosage"
                    value={m.dosage}
                    onChange={(e) => updateMedicine(idx, 'dosage', e.target.value)}
                    className={`${inputClass} sm:col-span-2`}
                  />
                  <input
                    placeholder="1-0-1"
                    value={m.frequency}
                    onChange={(e) => updateMedicine(idx, 'frequency', e.target.value)}
                    className={`${inputClass} sm:col-span-2`}
                  />
                  <input
                    placeholder="Days"
                    value={m.duration}
                    onChange={(e) => updateMedicine(idx, 'duration', e.target.value)}
                    className={`${inputClass} sm:col-span-1`}
                  />
                  <button
                    type="button"
                    disabled={medicines.length === 1}
                    onClick={() => setMedicines((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer sm:col-span-1 flex justify-center"
                    aria-label="Remove row"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Advice / Notes</label>
              <textarea rows={2} value={doctorNotes} onChange={(e) => setDoctorNotes(e.target.value)} className={`${inputClass} resize-none`} />
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
            >
              Issue Read-Only Prescription
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display font-semibold text-base text-slate-900">Recent Prescriptions</h2>
            </div>
            <div className="divide-y divide-slate-200">
              {prescriptions.slice(0, 6).map((rx) => (
                <div key={rx.id} className="p-4 text-xs">
                  <p className="font-semibold text-slate-900">
                    {rx.id} · {rx.patientName}
                  </p>
                  <p className="text-slate-500 mt-0.5 font-mono tabular-nums">
                    {rx.doctorName} · {rx.issuedDate} · {formatStatusLabel(rx.verificationStatus)}
                  </p>
                </div>
              ))}
              {prescriptions.length === 0 && (
                <p className="p-5 text-sm text-slate-500">No prescriptions recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
