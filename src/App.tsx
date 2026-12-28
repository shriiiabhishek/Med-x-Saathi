import { useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AssistantView } from './components/AssistantView.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { CartDrawer, type CartLine } from './components/CartDrawer.tsx';
import { DashboardHub } from './components/DashboardHub.tsx';
import { DoctorPortal } from './components/DoctorPortal.tsx';
import { DoctorsView } from './components/DoctorsView.tsx';
import { Footer } from './components/Footer.tsx';
import { HealthGuideView } from './components/HealthGuideView.tsx';
import { HomePage } from './components/HomePage.tsx';
import { MedicinesView } from './components/MedicinesView.tsx';
import { Navbar } from './components/Navbar.tsx';
import { PatientDashboard } from './components/PatientDashboard.tsx';
import { PharmacyPortal } from './components/PharmacyPortal.tsx';
import { apiRequest, setAuthToken } from './lib/api.ts';
import type {
  AppRoute,
  DoctorListing,
  MedicineProduct,
  SafeUser,
} from './types.ts';

const CART_STORAGE_KEY = 'medsaathi_cart_v1';

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => {
    const path = window.location.pathname.replace(/^\/+|\/+$/g, '');
    const validRoutes: AppRoute[] = [
      'home', 'assistant', 'dashboard', 'health-guide', 'doctors', 'medicines',
      'patient', 'doctor-portal', 'pharmacy-portal', 'admin',
    ];
    return validRoutes.includes(path as AppRoute) ? (path as AppRoute) : 'home';
  });
  const [user, setUser] = useState<SafeUser | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authContextMsg, setAuthContextMsg] = useState<string | undefined>(undefined);
  const [pendingBookingDoctorId, setPendingBookingDoctorId] = useState<string | null>(null);
  const [autoOpenDoctorId, setAutoOpenDoctorId] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const [doctors, setDoctors] = useState<DoctorListing[]>([]);
  const [medicines, setMedicines] = useState<MedicineProduct[]>([]);

  const [assistantPrompt, setAssistantPrompt] = useState<{ text: string; lang: 'en' | 'hi'; nonce: number } | null>(null);
  const [lastProblem, setLastProblem] = useState<string>('');
  const [recommendedSpecialist, setRecommendedSpecialist] = useState<string>('');
  const [selectedConditionId, setSelectedConditionId] = useState<string | null>(null);
  const [doctorFilter, setDoctorFilter] = useState<string>('All');
  const [medicineSearch, setMedicineSearch] = useState<string>('');
  const [patientTab, setPatientTab] = useState<'overview' | 'notifications' | 'profile' | 'family' | 'records' | 'orders' | 'reminders'>('overview');

  const [cart, setCart] = useState<CartLine[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as CartLine[];
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  const loadPublicData = async () => {
    try {
      const [docRes, medRes] = await Promise.all([
        apiRequest<{ doctors: DoctorListing[] }>('/api/doctors'),
        apiRequest<{ medicines: MedicineProduct[] }>('/api/medicines'),
      ]);
      setDoctors(docRes.doctors);
      setMedicines(medRes.medicines);
    } catch (err) {
      console.error('Failed to load directory data:', err);
    }
  };

  useEffect(() => {
    void loadPublicData();
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.replace(/^\/+|\/+$/g, '');
      const validRoutes: AppRoute[] = [
        'home', 'assistant', 'dashboard', 'health-guide', 'doctors', 'medicines',
        'patient', 'doctor-portal', 'pharmacy-portal', 'admin',
      ];
      setRoute(validRoutes.includes(path as AppRoute) ? (path as AppRoute) : 'home');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    window.history.pushState({}, '', next === 'home' ? '/' : `/${next}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAuth = (mode: 'login' | 'register' = 'login', msg?: string) => {
    setAuthMode(mode);
    setAuthContextMsg(msg);
    setAuthOpen(true);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setPendingBookingDoctorId(null);
    setAutoOpenDoctorId(null);
    navigate('home');
  };

  const handleAddToCart = (med: MedicineProduct) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.medicine.id === med.id);
      if (existing) {
        return prev.map((i) =>
          i.medicine.id === med.id ? { ...i, quantity: Math.min(20, i.quantity + 1) } : i,
        );
      }
      return [...prev, { medicine: med, quantity: 1 }];
    });
    setCartOpen(true);
  };

  const handleUpdateQty = (medicineId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.medicine.id !== medicineId));
      return;
    }
    setCart((prev) => prev.map((i) => (i.medicine.id === medicineId ? { ...i, quantity: Math.min(20, qty) } : i)));
  };

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  const handleOpenUploadRx = () => {
    if (!user) {
      openAuth('register', 'Create an account with email & password to upload a prescription.');
      return;
    }
    setPatientTab('records');
    navigate('patient');
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      <Navbar
        route={route}
        user={user}
        cartCount={cartCount}
        onNavigate={navigate}
        onOpenAuth={() => openAuth('login')}
        onOpenCart={() => setCartOpen(true)}
      />

      <main className="flex-1">
        {/* Step 1: Clean single-purpose "Tell Your Problem" entry screen */}
        {route === 'home' && (
          <HomePage
            user={user}
            onSubmitProblem={(text, lang) => {
              setLastProblem(text);
              setAssistantPrompt({ text, lang, nonce: Date.now() });
              navigate('assistant');
            }}
            onSkipToDashboard={() => navigate('dashboard')}
            onOpenAuth={() => openAuth('register')}
          />
        )}

        {/* Step 2: Focused Guidance Window */}
        {route === 'assistant' && (
          <AssistantView
            initialPrompt={assistantPrompt}
            onBack={() => navigate('home')}
            onOpenDashboard={(problem, specialist) => {
              if (problem) setLastProblem(problem);
              if (specialist) setRecommendedSpecialist(specialist);
              navigate('dashboard');
            }}
            onFindSpecialist={(spec, problem) => {
              if (problem) setLastProblem(problem);
              setRecommendedSpecialist(spec);
              setDoctorFilter(spec);
              navigate('doctors');
            }}
          />
        )}

        {/* Step 3: Clean Main Dashboard Hub */}
        {route === 'dashboard' && (
          <DashboardHub
            user={user}
            lastProblem={lastProblem}
            recommendedSpecialist={recommendedSpecialist}
            cartCount={cartCount}
            onNavigate={navigate}
            onBookSpecialist={(spec) => {
              setDoctorFilter(spec || 'All');
              navigate('doctors');
            }}
            onOpenAuth={() => openAuth('register')}
            onOpenCart={() => setCartOpen(true)}
            onOpenPatientTab={(tab) => {
              setPatientTab(tab);
              navigate('patient');
            }}
          />
        )}

        {route === 'health-guide' && (
          <HealthGuideView
            initialConditionId={selectedConditionId}
            onFindSpecialist={(spec) => {
              setDoctorFilter(spec);
              navigate('doctors');
            }}
          />
        )}

        {/* Step 4: Doctor selection & appointment booking (asks full patient info after email/password auth) */}
        {route === 'doctors' && (
          <DoctorsView
            doctors={doctors}
            user={user}
            initialSpecialization={doctorFilter}
            initialSymptomsNote={lastProblem}
            autoOpenDoctorId={autoOpenDoctorId}
            onAutoOpenConsumed={() => setAutoOpenDoctorId(null)}
            onBackToDashboard={() => navigate('dashboard')}
            onRequireAuthForBooking={(doc) => {
              setPendingBookingDoctorId(doc.id);
              openAuth(
                'register',
                `Sign in or register with email & password to book ${doc.fullName}. Next you'll enter your name and complete details.`,
              );
            }}
            onUserUpdated={setUser}
            onAppointmentBooked={() => void loadPublicData()}
            onViewAppointments={() => {
              setPatientTab('overview');
              navigate('patient');
            }}
          />
        )}

        {route === 'medicines' && (
          <MedicinesView
            medicines={medicines}
            initialQuery={medicineSearch}
            cartCount={cartCount}
            onAddToCart={handleAddToCart}
            onOpenCart={() => setCartOpen(true)}
          />
        )}

        {route === 'patient' &&
          (user ? (
            <PatientDashboard
              user={user}
              initialTab={patientTab}
              onUserUpdated={setUser}
              onLogout={handleLogout}
            />
          ) : (
            <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
              <h1 className="font-display font-bold text-2xl text-slate-900">Patient Health Records</h1>
              <p className="text-sm text-slate-600">Sign in or register with just your email and password to access your records.</p>
              <button
                type="button"
                onClick={() => openAuth('register')}
                className="px-5 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                Sign In / Register
              </button>
            </div>
          ))}

        {route === 'doctor-portal' && (
          <DoctorPortal user={user} onDoctorAuth={setUser} onLogout={handleLogout} />
        )}

        {route === 'pharmacy-portal' &&
          (user?.role === 'pharmacy' ? (
            <PharmacyPortal user={user} onLogout={handleLogout} onInventoryChanged={() => void loadPublicData()} />
          ) : (
            <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
              <h1 className="font-display font-bold text-2xl text-slate-900">Pharmacy Portal</h1>
              <p className="text-sm text-slate-600">Sign in with a Pharmacy account to manage stock, verify prescriptions, and process orders.</p>
              <button
                type="button"
                onClick={() => openAuth('register')}
                className="px-5 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                Sign In / Register as Pharmacy
              </button>
            </div>
          ))}

        {route === 'admin' && (
          <AdminDashboard
            user={user}
            onAdminAuth={setUser}
            onLogout={handleLogout}
            onDirectoryChanged={() => void loadPublicData()}
          />
        )}
      </main>

      <Footer onNavigate={navigate} />

      <AuthModal
        open={authOpen}
        initialMode={authMode}
        contextMessage={authContextMsg}
        onClose={() => {
          setAuthOpen(false);
          setAuthContextMsg(undefined);
        }}
        onSuccess={(signedUser) => {
          setUser(signedUser);
          setAuthContextMsg(undefined);
          void loadPublicData();

          // If the user clicked Book Appointment before authenticating, immediately open that booking form
          if (pendingBookingDoctorId) {
            const targetId = pendingBookingDoctorId;
            setPendingBookingDoctorId(null);
            setAutoOpenDoctorId(targetId);
            navigate('doctors');
            return;
          }

          if (signedUser.role === 'doctor') navigate('doctor-portal');
          else if (signedUser.role === 'pharmacy') navigate('pharmacy-portal');
          else if (signedUser.role === 'admin') navigate('admin');
          else navigate('dashboard');
        }}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        user={user}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemove={(id) => setCart((prev) => prev.filter((i) => i.medicine.id !== id))}
        onClearCart={() => setCart([])}
        onRequireAuth={() => openAuth('register', 'Sign in or register with email & password to complete checkout.')}
        onOrderPlaced={() => {
          setPatientTab('orders');
        }}
        onGoUploadRx={handleOpenUploadRx}
      />
    </div>
  );
}
