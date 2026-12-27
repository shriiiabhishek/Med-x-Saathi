import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bell,
  Calendar,
  CheckCheck,
  CreditCard,
  Download,
  FileText,
  LogOut,
  Package,
  Printer,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDateShort, formatINR, formatStatusLabel } from '../lib/assets.ts';
import { runRazorpayPaymentAndInvoice } from '../lib/razorpay.ts';
import type {
  AppNotification,
  Appointment,
  FamilyMember,
  InvoiceRecord,
  LabReportRecord,
  MedicineOrder,
  MedicineReminder,
  PrescriptionRecord,
  SafeUser,
} from '../types.ts';
import { InvoiceModal } from './InvoiceModal.tsx';

interface PatientDashboardProps {
  user: SafeUser;
  initialTab?: 'overview' | 'notifications' | 'profile' | 'family' | 'records' | 'orders' | 'reminders';
  onUserUpdated: (user: SafeUser) => void;
  onLogout: () => void;
}

export function PatientDashboard({ user, initialTab = 'overview', onUserUpdated, onLogout }: PatientDashboardProps) {
  const [tab, setTab] = useState(initialTab);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [family, setFamily] = useState<FamilyMember[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [reports, setReports] = useState<LabReportRecord[]>([]);
  const [orders, setOrders] = useState<MedicineOrder[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [reminders, setReminders] = useState<MedicineReminder[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [printRx, setPrintRx] = useState<PrescriptionRecord | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecord | null>(null);
  const [payingTargetId, setPayingTargetId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Profile form state
  const [fullName, setFullName] = useState(user.fullName);
  const [city, setCity] = useState(user.city || '');
  const [stateName, setStateName] = useState(user.state || '');
  const [pinCode, setPinCode] = useState(user.pinCode || '');
  const [emergencyContact, setEmergencyContact] = useState(user.emergencyContact || '');
  const [conditions, setConditions] = useState((user.existingConditions || []).join(', '));
  const [allergies, setAllergies] = useState((user.knownAllergies || []).join(', '));
  const [medications, setMedications] = useState((user.currentMedications || []).join(', '));

  // Family form
  const [fmName, setFmName] = useState('');
  const [fmRel, setFmRel] = useState('Spouse');
  const [fmAge, setFmAge] = useState('');
  const [fmGender, setFmGender] = useState<'female' | 'male' | 'other'>('female');
  const [fmAllergies, setFmAllergies] = useState('');

  // Rx upload
  const [rxDoctor, setRxDoctor] = useState('');
  const [rxNotes, setRxNotes] = useState('');
  const [rxFile, setRxFile] = useState<File | null>(null);

  // Report upload
  const [labTitle, setLabTitle] = useState('');
  const [labName, setLabName] = useState('');
  const [labFile, setLabFile] = useState<File | null>(null);

  // Reminder form
  const [remMed, setRemMed] = useState('');
  const [remSchedule, setRemSchedule] = useState('');
  const [remStart, setRemStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [remEnd, setRemEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [remTime, setRemTime] = useState('08:00');
  const [remRefill, setRemRefill] = useState(true);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadAll = useCallback(async () => {
    try {
      const [aptRes, fmRes, rxRes, repRes, ordRes, invRes, remRes, ntfRes] = await Promise.all([
        apiRequest<{ appointments: Appointment[] }>('/api/appointments'),
        apiRequest<{ familyMembers: FamilyMember[] }>('/api/family'),
        apiRequest<{ prescriptions: PrescriptionRecord[] }>('/api/prescriptions'),
        apiRequest<{ reports: LabReportRecord[] }>('/api/reports'),
        apiRequest<{ orders: MedicineOrder[] }>('/api/orders'),
        apiRequest<{ invoices: InvoiceRecord[] }>('/api/invoices'),
        apiRequest<{ reminders: MedicineReminder[] }>('/api/reminders'),
        apiRequest<{ notifications: AppNotification[]; unreadCount: number }>('/api/notifications'),
      ]);
      setAppointments(aptRes.appointments);
      setFamily(fmRes.familyMembers);
      setPrescriptions(rxRes.prescriptions);
      setReports(repRes.reports);
      setOrders(ordRes.orders);
      setInvoices(invRes.invoices);
      setReminders(remRes.reminders);
      setNotifications(ntfRes.notifications);
      setUnreadCount(ntfRes.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load health records.');
    }
  }, []);

  useEffect(() => {
    void loadAll();
    const timer = window.setInterval(() => {
      void loadAll();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [loadAll]);

  const handleMarkNotificationRead = async (id: string) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handlePayNow = async (targetType: 'order' | 'appointment', targetId: string, description: string) => {
    setError('');
    setPayingTargetId(targetId);
    try {
      const paid = await runRazorpayPaymentAndInvoice({ targetType, targetId, description });
      setInvoices((prev) => [paid.invoice, ...prev.filter((i) => i.id !== paid.invoice.id)]);
      if (paid.order) {
        setOrders((prev) => prev.map((o) => (o.id === paid.order!.id ? paid.order! : o)));
      }
      if (paid.appointment) {
        setAppointments((prev) => prev.map((a) => (a.id === paid.appointment!.id ? paid.appointment! : a)));
      }
      setActiveInvoice(paid.invoice);
      flash(`Payment completed — Invoice ${paid.invoice.invoiceNumber} generated.`);
      void loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setPayingTargetId(null);
    }
  };

  const flash = (msg: string) => {
    setError('');
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const splitList = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ user: SafeUser }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          city,
          state: stateName,
          pinCode,
          emergencyContact,
          existingConditions: splitList(conditions),
          knownAllergies: splitList(allergies),
          currentMedications: splitList(medications),
          consentGiven: true,
        }),
      });
      onUserUpdated(res.user);
      flash('Health profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handleExportData = async () => {
    try {
      const payload = await apiRequest('/api/profile/export');
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `medsaathi-records-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      flash('Health data exported.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleAddFamily = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ member: FamilyMember }>('/api/family', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fmName,
          relationship: fmRel,
          age: Number(fmAge || 0),
          gender: fmGender,
          knownAllergies: splitList(fmAllergies),
          consentGiven: true,
        }),
      });
      setFamily((prev) => [...prev, res.member]);
      setFmName('');
      setFmAge('');
      setFmAllergies('');
      flash('Family member added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add family member.');
    }
  };

  const handleUploadRx = async (e: FormEvent) => {
    e.preventDefault();
    if (!rxFile) {
      setError('Select a PDF, JPG, or PNG file.');
      return;
    }
    try {
      const res = await apiRequest<{ prescription: PrescriptionRecord }>('/api/prescriptions/upload', {
        method: 'POST',
        body: JSON.stringify({
          doctorName: rxDoctor,
          notes: rxNotes,
          fileName: rxFile.name,
          fileMimeType: rxFile.type,
          fileSizeBytes: rxFile.size,
        }),
      });
      setPrescriptions((prev) => [res.prescription, ...prev]);
      setRxDoctor('');
      setRxNotes('');
      setRxFile(null);
      flash('Prescription uploaded for pharmacist verification.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  const handleUploadReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!labFile) {
      setError('Select a PDF, JPG, or PNG lab report.');
      return;
    }
    try {
      const res = await apiRequest<{ report: LabReportRecord }>('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          title: labTitle,
          labName,
          fileName: labFile.name,
          fileMimeType: labFile.type,
          fileSizeBytes: labFile.size,
        }),
      });
      setReports((prev) => [res.report, ...prev]);
      setLabTitle('');
      setLabName('');
      setLabFile(null);
      flash('Lab report logged in your records.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report upload failed.');
    }
  };

  const handleAddReminder = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ reminder: MedicineReminder }>('/api/reminders', {
        method: 'POST',
        body: JSON.stringify({
          medicineName: remMed,
          prescribedSchedule: remSchedule,
          startDate: remStart,
          endDate: remEnd,
          reminderTimes: [remTime],
          refillReminder: remRefill,
        }),
      });
      setReminders((prev) => [res.reminder, ...prev]);
      setRemMed('');
      setRemSchedule('');
      flash('Medicine reminder created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add reminder.');
    }
  };

  const handleReminderAction = async (id: string, payload: Record<string, unknown>) => {
    const res = await apiRequest<{ reminder: MedicineReminder }>(`/api/reminders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    setReminders((prev) => prev.map((r) => (r.id === id ? res.reminder : r)));
  };

  const handleCancelAppointment = async (id: string) => {
    const res = await apiRequest<{ appointment: Appointment }>(`/api/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'cancelled' }),
    });
    setAppointments((prev) => prev.map((a) => (a.id === id ? res.appointment : a)));
    flash('Appointment cancelled.');
  };

  const tabs = [
    { id: 'overview' as const, label: 'Overview', icon: Calendar },
    {
      id: 'notifications' as const,
      label: unreadCount > 0 ? `Notifications (${unreadCount})` : 'Notifications',
      icon: Bell,
    },
    { id: 'profile' as const, label: 'Health Profile', icon: User },
    { id: 'family' as const, label: 'Family Members', icon: Users },
    { id: 'records' as const, label: 'Prescriptions & Reports', icon: FileText },
    { id: 'orders' as const, label: 'Orders & Invoices', icon: Package },
    { id: 'reminders' as const, label: 'Reminders', icon: Bell },
  ];

  const inputClass = 'w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 no-print">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900">
            {user.fullName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Patient Account · {user.email} · {user.mobileVerified ? 'Mobile verified' : 'Mobile OTP pending'}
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

      {feedback && (
        <div className="mt-4 px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 no-print">
          {feedback}
        </div>
      )}
      {error && (
        <div className="mt-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 no-print">
          {error}
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start no-print">
        <aside className="lg:col-span-3 space-y-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-9 space-y-6">
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Appointments', val: appointments.length },
                  { label: 'Family Members', val: family.length },
                  { label: 'Prescriptions', val: prescriptions.length },
                  { label: 'Active Reminders', val: reminders.filter((r) => r.active).length },
                ].map((k) => (
                  <div key={k.label} className="p-4 rounded-xl border border-slate-200 bg-white">
                    <p className="text-xs text-slate-500">{k.label}</p>
                    <p className="font-mono font-bold text-2xl text-slate-900 mt-1 tabular-nums">{k.val}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="font-display font-semibold text-base text-slate-900">Appointments History</h2>
                </div>
                {appointments.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No appointments booked yet. Visit the Doctors directory to schedule one.</p>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {appointments.map((apt) => (
                      <div key={apt.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-sm text-slate-900">
                            {apt.doctorName} · <span className="text-blue-700 font-normal">{apt.specialization}</span>
                          </p>
                          <p className="text-xs text-slate-600 mt-1 tabular-nums">
                            {apt.date} at {apt.slot} · {formatStatusLabel(apt.mode)} · For: {apt.forMemberName || 'Self'}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 font-mono">
                            {apt.id} ·{' '}
                            <span
                              className={
                                apt.status === 'accepted' || apt.status === 'completed'
                                  ? 'text-emerald-700 font-semibold'
                                  : apt.status === 'declined' || apt.status === 'cancelled'
                                    ? 'text-red-700 font-semibold'
                                    : 'text-amber-700 font-semibold'
                              }
                            >
                              {formatStatusLabel(apt.status)}
                            </span>
                            {' · '}
                            <span
                              className={
                                apt.paymentStatus === 'paid' || apt.paymentStatus === 'test_paid'
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                              }
                            >
                              {apt.paymentStatus === 'paid'
                                ? 'Paid'
                                : apt.paymentStatus === 'test_paid'
                                  ? 'Test Paid'
                                  : 'Fee Unpaid'}
                            </span>
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                          {apt.invoiceId ? (
                            <button
                              type="button"
                              onClick={() => {
                                const found = invoices.find((i) => i.id === apt.invoiceId);
                                if (found) setActiveInvoice(found);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 border border-blue-200 hover:bg-blue-50 rounded-lg cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" /> Invoice
                            </button>
                          ) : (
                            apt.status !== 'declined' &&
                            apt.status !== 'cancelled' && (
                              <button
                                type="button"
                                disabled={payingTargetId === apt.id}
                                onClick={() =>
                                  void handlePayNow(
                                    'appointment',
                                    apt.id,
                                    `Consultation with ${apt.doctorName}`,
                                  )
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-60"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                {payingTargetId === apt.id ? 'Paying…' : `Pay ${formatINR(apt.fee)}`}
                              </button>
                            )
                          )}
                          {(apt.status === 'pending' || apt.status === 'scheduled' || apt.status === 'accepted') && (
                            <button
                              type="button"
                              onClick={() => handleCancelAppointment(apt.id)}
                              className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'notifications' && (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-semibold text-base text-slate-900">
                    Your Notifications
                    {unreadCount > 0 && (
                      <span className="ml-2 font-mono text-xs text-blue-700 tabular-nums">({unreadCount} unread)</span>
                    )}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Appointment approvals, declines, completed consultations, and new prescriptions appear here.
                  </p>
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer shrink-0"
                  >
                    <CheckCheck className="w-3.5 h-3.5" /> Mark all read
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">
                  No notifications yet. Book an appointment to receive status updates here.
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-5 flex items-start justify-between gap-4 ${n.read ? 'bg-white' : 'bg-blue-50/50'}`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">
                          {!n.read && <span className="text-blue-700 mr-1.5">•</span>}
                          {n.title}
                        </p>
                        <p className="text-xs text-slate-700 mt-1">{n.message}</p>
                        <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                          {formatDateShort(n.createdAt)} {n.appointmentId ? `· ${n.appointmentId}` : ''}
                        </p>
                      </div>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkNotificationRead(n.id)}
                          className="text-xs font-medium text-blue-700 hover:underline shrink-0 cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="font-display font-semibold text-lg text-slate-900">Health Profile &amp; DPDP Controls</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Emergency Contact</label>
                  <input value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                  <input value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
                    <input value={stateName} onChange={(e) => setStateName(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">PIN Code</label>
                    <input value={pinCode} onChange={(e) => setPinCode(e.target.value)} className={inputClass} />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Existing Conditions</label>
                  <input value={conditions} onChange={(e) => setConditions(e.target.value)} className={inputClass} placeholder="Comma-separated" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Known Allergies</label>
                  <input value={allergies} onChange={(e) => setAllergies(e.target.value)} className={inputClass} placeholder="Comma-separated" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Current Medications</label>
                  <input value={medications} onChange={(e) => setMedications(e.target.value)} className={inputClass} placeholder="Comma-separated" />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handleExportData}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-blue-700 cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Export My Records (JSON)
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
                >
                  Save Profile
                </button>
              </div>
            </form>
          )}

          {tab === 'family' && (
            <div className="space-y-6">
              <form onSubmit={handleAddFamily} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="font-display font-semibold text-lg text-slate-900">Add Family Member</h2>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input required placeholder="Full name" value={fmName} onChange={(e) => setFmName(e.target.value)} className={`${inputClass} sm:col-span-2`} />
                  <select value={fmRel} onChange={(e) => setFmRel(e.target.value)} className={inputClass}>
                    <option>Spouse</option>
                    <option>Child</option>
                    <option>Parent</option>
                    <option>Sibling</option>
                    <option>Other</option>
                  </select>
                  <input type="number" placeholder="Age" value={fmAge} onChange={(e) => setFmAge(e.target.value)} className={inputClass} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select value={fmGender} onChange={(e) => setFmGender(e.target.value as 'female' | 'male' | 'other')} className={inputClass}>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="other">Other</option>
                  </select>
                  <input placeholder="Known allergies (optional)" value={fmAllergies} onChange={(e) => setFmAllergies(e.target.value)} className={inputClass} />
                </div>
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer">
                  Add Member
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {family.map((m) => (
                  <div key={m.id} className="p-5 rounded-xl border border-slate-200 bg-white flex items-start justify-between">
                    <div>
                      <p className="font-semibold text-sm text-slate-900">{m.fullName}</p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{m.relationship} · {m.age} yrs · {m.gender}</p>
                      {m.knownAllergies.length > 0 && (
                        <p className="text-xs text-red-700 mt-2">Allergies: {m.knownAllergies.join(', ')}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/family/${m.id}`, { method: 'DELETE' });
                        setFamily((prev) => prev.filter((x) => x.id !== m.id));
                      }}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label="Remove family member"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'records' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <form onSubmit={handleUploadRx} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h2 className="font-display font-semibold text-base text-slate-900">Upload Prescription</h2>
                  <p className="text-xs text-slate-500">PDF, JPG, or PNG under 5 MB. Sent for pharmacist review.</p>
                  <input placeholder="Prescribing Doctor Name" value={rxDoctor} onChange={(e) => setRxDoctor(e.target.value)} className={inputClass} />
                  <input placeholder="Optional note" value={rxNotes} onChange={(e) => setRxNotes(e.target.value)} className={inputClass} />
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e: ChangeEvent<HTMLInputElement>) => setRxFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-300 file:bg-slate-50 file:text-xs file:font-medium cursor-pointer"
                  />
                  <button type="submit" className="w-full py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer">
                    Upload for Verification
                  </button>
                </form>

                <form onSubmit={handleUploadReport} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h2 className="font-display font-semibold text-base text-slate-900">Upload Lab Report</h2>
                  <p className="text-xs text-slate-500">Keep CBC, HbA1c, Thyroid, or imaging reports organized.</p>
                  <input required placeholder="Report Title (e.g., HbA1c)" value={labTitle} onChange={(e) => setLabTitle(e.target.value)} className={inputClass} />
                  <input placeholder="Diagnostic Lab Name" value={labName} onChange={(e) => setLabName(e.target.value)} className={inputClass} />
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e: ChangeEvent<HTMLInputElement>) => setLabFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-300 file:bg-slate-50 file:text-xs file:font-medium cursor-pointer"
                  />
                  <button type="submit" className="w-full py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold cursor-pointer">
                    Save Lab Report
                  </button>
                </form>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h3 className="font-display font-semibold text-base text-slate-900">Your Prescriptions (Doctor-issued records are read-only)</h3>
                </div>
                {prescriptions.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No prescriptions uploaded or issued yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {prescriptions.map((rx) => (
                      <div key={rx.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {rx.id} · {rx.doctorName}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {rx.type === 'doctor_issued' ? 'Doctor Digital Rx (Locked)' : `Uploaded: ${rx.fileName}`} · {rx.issuedDate} ·{' '}
                            <span className={rx.verificationStatus === 'verified' ? 'text-emerald-700 font-medium' : rx.verificationStatus === 'rejected' ? 'text-red-700 font-medium' : 'text-amber-700 font-medium'}>
                              {formatStatusLabel(rx.verificationStatus)}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPrintRx(rx);
                            setTimeout(() => window.print(), 150);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
                        >
                          <Printer className="w-3.5 h-3.5" /> Print / PDF
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {reports.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h3 className="font-display font-semibold text-base text-slate-900">Lab Reports</h3>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {reports.map((r) => (
                      <div key={r.id} className="p-4 flex items-center justify-between">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{r.title}</p>
                          <p className="text-xs text-slate-500 tabular-nums">{r.labName} · {r.reportDate} · {r.fileName}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/reports/${r.id}`, { method: 'DELETE' });
                            setReports((prev) => prev.filter((x) => x.id !== r.id));
                          }}
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                          aria-label="Delete report"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'orders' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="font-display font-semibold text-base text-slate-900">Medicine Orders</h2>
                </div>
                {orders.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No medicine orders placed yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {orders.map((ord) => {
                      const inv = invoices.find((i) => i.id === ord.invoiceId || (i.targetType === 'order' && i.targetId === ord.id));
                      const isPaid = ord.paymentStatus === 'paid' || ord.paymentStatus === 'test_paid';
                      return (
                        <div key={ord.id} className="p-5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-mono font-semibold text-sm text-slate-900">
                              {ord.id} · {ord.invoiceNumber}
                            </p>
                            <span className="font-mono font-semibold text-sm text-slate-900 tabular-nums">
                              {formatINR(ord.totalAmount)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            Order: <strong>{formatStatusLabel(ord.orderStatus)}</strong> · Payment:{' '}
                            <strong className={isPaid ? 'text-emerald-700' : 'text-amber-700'}>
                              {formatStatusLabel(ord.paymentStatus)}
                            </strong>{' '}
                            · Rx: {formatStatusLabel(ord.prescriptionStatus)} · {formatDateShort(ord.createdAt)}
                          </p>
                          <p className="text-xs text-slate-500">
                            {ord.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}
                          </p>
                          {ord.razorpayPaymentId && (
                            <p className="text-[11px] font-mono text-slate-500">Payment ID: {ord.razorpayPaymentId}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {inv && (
                              <button
                                type="button"
                                onClick={() => setActiveInvoice(inv)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" /> View / Print Invoice
                              </button>
                            )}
                            {!isPaid && ord.paymentMode !== 'cod' && (
                              <button
                                type="button"
                                disabled={payingTargetId === ord.id}
                                onClick={() =>
                                  void handlePayNow('order', ord.id, `MedSaathi Order ${ord.id}`)
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                {payingTargetId === ord.id ? 'Processing…' : 'Pay Now & Get Invoice'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="font-display font-semibold text-base text-slate-900">
                    All Generated Invoices ({invoices.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Includes both medicine order tax invoices and doctor consultation receipts.
                  </p>
                </div>
                {invoices.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No invoices generated yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {invoices.map((inv) => (
                      <div key={inv.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 font-mono">
                            {inv.invoiceNumber}{' '}
                            <span className="font-sans font-normal text-xs text-slate-500">
                              · {inv.targetType === 'order' ? 'Medicine Order' : 'Doctor Consultation'} ({inv.targetId})
                            </span>
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                            {formatDateShort(inv.issuedAt)} · {formatINR(inv.totalAmount)} ·{' '}
                            <span className={inv.paymentStatus === 'paid' || inv.paymentStatus === 'test_paid' ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                              {formatStatusLabel(inv.paymentStatus)}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveInvoice(inv)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
                        >
                          <Printer className="w-3.5 h-3.5" /> View / Print PDF
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'reminders' && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <strong>Safety Notice:</strong> Enter only your doctor-prescribed schedule. MedSaathi never alters prescribed dosages and never advises doubling a missed dose.
              </div>
              <form onSubmit={handleAddReminder} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="font-display font-semibold text-base text-slate-900">Create Medicine Reminder</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input required placeholder="Medicine Name" value={remMed} onChange={(e) => setRemMed(e.target.value)} className={inputClass} />
                  <input required placeholder="Doctor-prescribed schedule (e.g., After breakfast)" value={remSchedule} onChange={(e) => setRemSchedule(e.target.value)} className={inputClass} />
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Start Date</label>
                    <input type="date" value={remStart} onChange={(e) => setRemStart(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">End Date</label>
                    <input type="date" value={remEnd} onChange={(e) => setRemEnd(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">Reminder Time</label>
                    <input type="time" value={remTime} onChange={(e) => setRemTime(e.target.value)} className={inputClass} />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700 pt-5 cursor-pointer">
                    <input type="checkbox" checked={remRefill} onChange={(e) => setRemRefill(e.target.checked)} />
                    <span>Enable refill reminder</span>
                  </label>
                </div>
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer">
                  Save Reminder
                </button>
              </form>

              <div className="space-y-3">
                {reminders.map((r) => (
                  <div key={r.id} className="p-5 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-sm text-slate-900">{r.medicineName}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{r.prescribedSchedule}</p>
                      <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                        {r.reminderTimes.join(', ')} · {r.startDate} → {r.endDate} · Taken: {r.takenLogs.length} · Missed: {r.missedLogs.length}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReminderAction(r.id, { action: 'log_taken' })}
                        className="px-3 py-1.5 text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg cursor-pointer"
                      >
                        Mark Taken
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReminderAction(r.id, { action: 'log_missed' })}
                        className="px-3 py-1.5 text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-lg cursor-pointer"
                      >
                        Log Missed
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/reminders/${r.id}`, { method: 'DELETE' });
                          setReminders((prev) => prev.filter((x) => x.id !== r.id));
                        }}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label="Delete reminder"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Hidden Printable Prescription Sheet */}
      {printRx && (
        <div className="hidden print-only-area max-w-2xl mx-auto p-8 border border-slate-300">
          <div className="border-b-2 border-blue-700 pb-4 flex justify-between items-start">
            <div>
              <h1 className="font-display font-bold text-2xl text-slate-900">MedSaathi Digital Prescription</h1>
              <p className="text-xs text-slate-600 mt-1">{printRx.doctorName} · {printRx.doctorQualification || ''}</p>
              <p className="text-xs text-slate-600">Reg: {printRx.doctorRegistrationNumber || 'Uploaded External Rx'} · {printRx.stateMedicalCouncil || ''}</p>
            </div>
            <div className="text-right text-xs font-mono">
              <p>ID: {printRx.id}</p>
              <p>Date: {printRx.issuedDate}</p>
              {printRx.digitalAuthCode && <p>Auth: {printRx.digitalAuthCode}</p>}
            </div>
          </div>
          <div className="py-4 text-sm">
            <p><strong>Patient:</strong> {printRx.patientName}</p>
            {printRx.diagnosisSummary && <p className="mt-1"><strong>Assessment:</strong> {printRx.diagnosisSummary}</p>}
          </div>
          {printRx.medicines.length > 0 ? (
            <table className="w-full text-xs border-collapse border border-slate-300 mt-2">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 p-2 text-left">Medicine</th>
                  <th className="border border-slate-300 p-2 text-left">Dosage</th>
                  <th className="border border-slate-300 p-2 text-left">Frequency</th>
                  <th className="border border-slate-300 p-2 text-left">Duration</th>
                </tr>
              </thead>
              <tbody>
                {printRx.medicines.map((m, i) => (
                  <tr key={i}>
                    <td className="border border-slate-300 p-2">{m.name} {m.strength}</td>
                    <td className="border border-slate-300 p-2">{m.dosage}</td>
                    <td className="border border-slate-300 p-2">{m.frequency}</td>
                    <td className="border border-slate-300 p-2">{m.duration}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-slate-600">Attached file reference: {printRx.fileName}</p>
          )}
          {printRx.doctorNotes && <p className="mt-4 text-xs"><strong>Notes:</strong> {printRx.doctorNotes}</p>}
          {printRx.followUpDate && <p className="mt-2 text-xs"><strong>Follow-Up:</strong> {printRx.followUpDate}</p>}
        </div>
      )}

      {activeInvoice && (
        <InvoiceModal invoice={activeInvoice} onClose={() => setActiveInvoice(null)} />
      )}
    </div>
  );
}
