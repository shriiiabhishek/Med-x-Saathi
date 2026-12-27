import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  CheckCheck,
  FileText,
  HeadphonesIcon,
  Mic,
  PhoneCall,
  Pill,
  ShieldCheck,
  ShoppingBag,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatDateShort } from '../lib/assets.ts';
import type { AppNotification, AppRoute, SafeUser } from '../types.ts';

interface DashboardHubProps {
  user: SafeUser | null;
  lastProblem?: string;
  recommendedSpecialist?: string;
  cartCount: number;
  onNavigate: (route: AppRoute) => void;
  onBookSpecialist: (specialization: string) => void;
  onOpenAuth: () => void;
  onOpenCart: () => void;
  onOpenPatientTab: (tab: 'overview' | 'notifications' | 'profile' | 'family' | 'records' | 'orders' | 'reminders') => void;
}

export function DashboardHub({
  user,
  lastProblem,
  recommendedSpecialist,
  cartCount,
  onNavigate,
  onBookSpecialist,
  onOpenAuth,
  onOpenCart,
  onOpenPatientTab,
}: DashboardHubProps) {
  const [showSupport, setShowSupport] = useState(false);
  const [supportName, setSupportName] = useState(user?.fullName || '');
  const [supportContact, setSupportContact] = useState(user?.email || '');
  const [supportMsg, setSupportMsg] = useState('');
  const [supportDone, setSupportDone] = useState(false);
  const [supportError, setSupportError] = useState('');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const res = await apiRequest<{ notifications: AppNotification[]; unreadCount: number }>('/api/notifications');
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void loadNotifications();
    const timer = window.setInterval(() => {
      void loadNotifications();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [user, loadNotifications]);

  const markRead = async (id: string) => {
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

  const handleSupportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSupportError('');
    try {
      await apiRequest('/api/support', {
        method: 'POST',
        body: JSON.stringify({
          name: supportName,
          contact: supportContact,
          category: 'Dashboard Support',
          message: supportMsg,
        }),
      });
      setSupportDone(true);
      setSupportMsg('');
    } catch (err) {
      setSupportError(err instanceof Error ? err.message : 'Unable to send message.');
    }
  };

  const modules = [
    {
      title: 'Book Doctor Appointment',
      desc: recommendedSpecialist
        ? `Consult a ${recommendedSpecialist} or browse all specialists.`
        : 'Video, chat, or in-clinic slots with complete details at booking.',
      icon: Stethoscope,
      accent: 'text-blue-700',
      action: () => onBookSpecialist(recommendedSpecialist || 'All'),
    },
    {
      title: 'Online Medicine Store',
      desc: 'Search brand & generic medicines across 20 Indian categories.',
      icon: Pill,
      accent: 'text-emerald-700',
      action: () => onNavigate('medicines'),
    },
    {
      title: 'Voice & Health Assistant',
      desc: 'Ask follow-up questions in Hindi or English anytime.',
      icon: Mic,
      accent: 'text-blue-700',
      action: () => onNavigate('assistant'),
    },
    {
      title: 'Disease & Health Guide',
      desc: 'Educational guides for 17 health conditions and warning signs.',
      icon: BookOpen,
      accent: 'text-emerald-700',
      action: () => onNavigate('health-guide'),
    },
    {
      title: 'Prescriptions & Reports',
      desc: 'Upload prescriptions for Rx verification and view doctor records.',
      icon: FileText,
      accent: 'text-blue-700',
      action: () => (user ? onOpenPatientTab('records') : onOpenAuth()),
    },
    {
      title: 'Medicine Reminders',
      desc: 'Track doctor-prescribed schedules, missed doses, and refills.',
      icon: Bell,
      accent: 'text-emerald-700',
      action: () => (user ? onOpenPatientTab('reminders') : onOpenAuth()),
    },
    {
      title: 'My Profile & Family',
      desc: user ? 'Appointments, orders, family members, and DPDP data export.' : 'Sign in with email & password to manage records.',
      icon: UserCheck,
      accent: 'text-blue-700',
      action: () => (user ? onOpenPatientTab('overview') : onOpenAuth()),
    },
    {
      title: `Medicine Cart (${cartCount})`,
      desc: 'Review items, attach Rx if required, and checkout.',
      icon: ShoppingBag,
      accent: 'text-slate-800',
      action: onOpenCart,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Step bar & header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mb-2">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-1 hover:text-blue-700 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Tell Problem
            </button>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-blue-700">3. Dashboard</span>
          </div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 tracking-tight">
            {user ? `Welcome, ${user.fullName}` : 'Your MedSaathi Dashboard'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {user
              ? 'Everything is ready. Choose a step below — you only enter full patient details when booking an appointment.'
              : 'Browse freely, or sign in with just your email and password to save appointments and records.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {user?.role !== 'doctor' && (
            <button
              type="button"
              onClick={() => onNavigate('doctor-portal')}
              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium cursor-pointer whitespace-nowrap"
            >
              Doctor Portal
            </button>
          )}
          {!user && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              Sign In / Register
            </button>
          )}
          {user?.role === 'doctor' && (
            <button
              type="button"
              onClick={() => onNavigate('doctor-portal')}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              Open Doctor Portal
            </button>
          )}
          {user?.role === 'pharmacy' && (
            <button
              type="button"
              onClick={() => onNavigate('pharmacy-portal')}
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              Open Pharmacy Portal
            </button>
          )}
          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              Open Admin Console
            </button>
          )}
        </div>
      </div>

      {/* Live Notifications Banner / Feed for signed-in user */}
      {user && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-700" />
              <h2 className="font-display font-semibold text-sm text-slate-900">
                Notifications
                {unreadCount > 0 && (
                  <span className="ml-2 font-mono text-xs text-blue-700 tabular-nums">
                    ({unreadCount} unread)
                  </span>
                )}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" /> Mark all read
                </button>
              )}
              {user.role === 'patient' && (
                <button
                  type="button"
                  onClick={() => onOpenPatientTab('notifications')}
                  className="text-xs font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
                >
                  View all
                </button>
              )}
            </div>
          </div>
          {notifications.length === 0 ? (
            <p className="px-5 py-4 text-xs text-slate-500">
              No notifications yet. You will see updates here when a doctor accepts, declines, or completes your appointment.
            </p>
          ) : (
            <div className="divide-y divide-slate-200">
              {notifications.slice(0, 4).map((n) => (
                <div
                  key={n.id}
                  className={`px-5 py-3.5 flex items-start justify-between gap-3 ${n.read ? 'bg-white' : 'bg-blue-50/50'}`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      {!n.read && <span className="text-blue-700 mr-1.5">•</span>}
                      {n.title}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                      {formatDateShort(n.createdAt)} {n.appointmentId ? `· ${n.appointmentId}` : ''}
                    </p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => void markRead(n.id)}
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

      {/* Contextual next-step banner when user came from describing a problem */}
      {lastProblem && (
        <div className="mt-6 p-5 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-blue-800">From your symptom check</p>
            <p className="text-sm text-slate-900 mt-0.5 truncate">“{lastProblem}”</p>
            {recommendedSpecialist && (
              <p className="text-xs text-slate-600 mt-0.5">
                Suggested specialist: <strong className="text-slate-900">{recommendedSpecialist}</strong>
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onBookSpecialist(recommendedSpecialist || 'General Physician')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Book Appointment <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Clean focused dashboard hub cards */}
      <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {modules.map((mod) => {
          const Icon = mod.icon;
          return (
            <button
              key={mod.title}
              type="button"
              onClick={mod.action}
              className="text-left p-5 rounded-xl border border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/30 transition-colors flex flex-col justify-between cursor-pointer"
            >
              <div>
                <Icon className={`w-5 h-5 ${mod.accent} mb-3`} strokeWidth={1.8} />
                <h2 className="font-display font-semibold text-base text-slate-900">
                  {mod.title}
                </h2>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  {mod.desc}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
                Open <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          );
        })}
      </div>

      {/* Quiet Emergency & Support strip */}
      <div className="mt-10 pt-8 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            Emergency India:
          </span>
          <a href="tel:108" className="inline-flex items-center gap-1 font-mono font-semibold text-red-700 hover:underline">
            <PhoneCall className="w-3.5 h-3.5" /> 108 Ambulance
          </a>
          <a href="tel:112" className="inline-flex items-center gap-1 font-mono font-semibold text-red-700 hover:underline">
            112 National
          </a>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowSupport((s) => !s);
            setSupportDone(false);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-blue-700 cursor-pointer self-start sm:self-auto"
        >
          <HeadphonesIcon className="w-4 h-4" />
          <span>{showSupport ? 'Hide Support Form' : 'Need Help? Contact Support'}</span>
        </button>
      </div>

      {showSupport && (
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-6 max-w-2xl">
          {supportDone ? (
            <p className="text-sm text-emerald-800 font-medium">
              Support message logged. Our team will follow up via your contact details.
            </p>
          ) : (
            <form onSubmit={handleSupportSubmit} className="space-y-3">
              <h3 className="font-display font-semibold text-base text-slate-900">Contact Support</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Your Name"
                  value={supportName}
                  onChange={(e) => setSupportName(e.target.value)}
                  className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <input
                  required
                  placeholder="Email or Phone"
                  value={supportContact}
                  onChange={(e) => setSupportContact(e.target.value)}
                  className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <textarea
                required
                rows={2}
                placeholder="How can we help?"
                value={supportMsg}
                onChange={(e) => setSupportMsg(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg resize-none"
              />
              {supportError && <p className="text-xs text-red-700">{supportError}</p>}
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                Send Message
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
