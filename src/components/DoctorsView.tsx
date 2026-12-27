import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Calendar, Search, Video, MessageSquare, Building2, X, CheckCircle2, FileText, CreditCard } from 'lucide-react';
import { DOCTOR_SPECIALIZATIONS } from '../data/catalog.ts';
import { apiRequest } from '../lib/api.ts';
import { formatINR, formatStatusLabel, getDoctorPhoto, getInitials } from '../lib/assets.ts';
import { runRazorpayPaymentAndInvoice, type PaymentConfig } from '../lib/razorpay.ts';
import type { Appointment, DoctorListing, FamilyMember, InvoiceRecord, SafeUser } from '../types.ts';
import { InvoiceModal } from './InvoiceModal.tsx';
import { SafeImage } from './SafeImage.tsx';

interface DoctorsViewProps {
  doctors: DoctorListing[];
  user: SafeUser | null;
  initialSpecialization?: string;
  initialSymptomsNote?: string;
  autoOpenDoctorId?: string | null;
  onAutoOpenConsumed?: () => void;
  onBackToDashboard: () => void;
  onRequireAuthForBooking: (doctor: DoctorListing) => void;
  onUserUpdated: (user: SafeUser) => void;
  onAppointmentBooked: () => void;
  onViewAppointments: () => void;
}

export function DoctorsView({
  doctors,
  user,
  initialSpecialization,
  initialSymptomsNote,
  autoOpenDoctorId,
  onAutoOpenConsumed,
  onBackToDashboard,
  onRequireAuthForBooking,
  onUserUpdated,
  onAppointmentBooked,
  onViewAppointments,
}: DoctorsViewProps) {
  const [search, setSearch] = useState('');
  const [specialization, setSpecialization] = useState(initialSpecialization || 'All');
  const [language, setLanguage] = useState('All');
  const [selectedDoctor, setSelectedDoctor] = useState<DoctorListing | null>(null);
  const [bookingMode, setBookingMode] = useState<'video' | 'chat' | 'in_clinic'>('video');
  const [bookingDate, setBookingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bookingSlot, setBookingSlot] = useState('');
  const [forMember, setForMember] = useState('');
  const [symptomsSummary, setSymptomsSummary] = useState(initialSymptomsNote || '');
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);

  // Complete patient details collected ONLY when booking an appointment after email/password auth
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('prefer_not_to_say');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [conditions, setConditions] = useState('');
  const [allergies, setAllergies] = useState('');
  const [medications, setMedications] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [paying, setPaying] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState<Appointment | null>(null);
  const [bookingInvoice, setBookingInvoice] = useState<InvoiceRecord | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);

  useEffect(() => {
    apiRequest<PaymentConfig>('/api/payments/config')
      .then((cfg) => setPaymentConfig(cfg))
      .catch(() => setPaymentConfig({ mode: 'test_preview', keyId: null, webhookConfigured: false }));
  }, []);

  useEffect(() => {
    if (initialSpecialization) setSpecialization(initialSpecialization);
  }, [initialSpecialization]);

  useEffect(() => {
    if (initialSymptomsNote && !symptomsSummary) {
      setSymptomsSummary(initialSymptomsNote);
    }
  }, [initialSymptomsNote]);

  useEffect(() => {
    if (!user) {
      setFamilyMembers([]);
      return;
    }
    setFullName(user.fullName || '');
    setMobile(user.mobile || '');
    setAge(user.age ? String(user.age) : '');
    setGender(user.gender || 'prefer_not_to_say');
    setCity(user.city || '');
    setStateName(user.state || '');
    setPinCode(user.pinCode || '');
    setEmergencyContact(user.emergencyContact || '');
    setConditions((user.existingConditions || []).join(', '));
    setAllergies((user.knownAllergies || []).join(', '));
    setMedications((user.currentMedications || []).join(', '));
    setConsentGiven(Boolean(user.consentGiven));

    apiRequest<{ familyMembers: FamilyMember[] }>('/api/family')
      .then((res) => setFamilyMembers(res.familyMembers))
      .catch(() => setFamilyMembers([]));
  }, [user]);

  const openBooking = (doc: DoctorListing) => {
    if (!user) {
      onRequireAuthForBooking(doc);
      return;
    }
    setSelectedDoctor(doc);
    setBookingMode(doc.modes[0] || 'video');
    setBookingSlot(doc.availableSlots[0] || '10:00 AM');
    if (initialSymptomsNote) setSymptomsSummary(initialSymptomsNote);
    setBookingError('');
    setBookingSuccess(null);
    setBookingInvoice(null);
    setInvoiceModalOpen(false);
  };

  useEffect(() => {
    if (autoOpenDoctorId && user) {
      const target = doctors.find((d) => d.id === autoOpenDoctorId);
      if (target) {
        openBooking(target);
      }
      onAutoOpenConsumed?.();
    }
  }, [autoOpenDoctorId, user, doctors]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return doctors.filter((doc) => {
      if (specialization !== 'All' && doc.specialization !== specialization) return false;
      if (language !== 'All' && !doc.languages.some((l) => l.toLowerCase() === language.toLowerCase())) return false;
      if (q) {
        const hay = `${doc.fullName} ${doc.specialization} ${doc.city} ${doc.clinicName} ${doc.qualification}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [doctors, search, specialization, language]);

  const splitList = (val: string) =>
    val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleBook = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !selectedDoctor) return;
    setBookingError('');

    if (!fullName.trim()) {
      setBookingError('Please enter your full name.');
      return;
    }
    if (!mobile.trim() || mobile.replace(/\D/g, '').length < 10) {
      setBookingError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!consentGiven) {
      setBookingError('Please provide consent to save your patient details for this consultation.');
      return;
    }

    setSubmitting(true);
    try {
      // Save complete patient details collected at booking time
      const profileRes = await apiRequest<{ user: SafeUser }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: fullName.trim(),
          mobile: mobile.trim(),
          age: age ? Number(age) : undefined,
          gender,
          city: city.trim(),
          state: stateName.trim(),
          pinCode: pinCode.trim(),
          emergencyContact: emergencyContact.trim(),
          existingConditions: splitList(conditions),
          knownAllergies: splitList(allergies),
          currentMedications: splitList(medications),
          consentGiven: true,
        }),
      });
      onUserUpdated(profileRes.user);

      const res = await apiRequest<{ appointment: Appointment }>('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: selectedDoctor.id,
          mode: bookingMode,
          date: bookingDate,
          slot: bookingSlot,
          forMemberName: forMember || undefined,
          symptomsSummary,
        }),
      });

      let finalApt = res.appointment;
      try {
        const paid = await runRazorpayPaymentAndInvoice({
          targetType: 'appointment',
          targetId: res.appointment.id,
          description: `Consultation with ${selectedDoctor.fullName}`,
        });
        if (paid.appointment) finalApt = paid.appointment;
        setBookingInvoice(paid.invoice);
      } catch (payErr) {
        setBookingError(
          payErr instanceof Error
            ? `Appointment saved, but payment was not completed: ${payErr.message}`
            : 'Appointment saved, but payment could not be completed.',
        );
      }

      setBookingSuccess(finalApt);
      onAppointmentBooked();
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Unable to book appointment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!bookingSuccess) return;
    setBookingError('');
    setPaying(true);
    try {
      const paid = await runRazorpayPaymentAndInvoice({
        targetType: 'appointment',
        targetId: bookingSuccess.id,
        description: `Consultation with ${bookingSuccess.doctorName}`,
      });
      if (paid.appointment) setBookingSuccess(paid.appointment);
      setBookingInvoice(paid.invoice);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setPaying(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <div className="flex items-center gap-3 text-xs text-slate-500 mb-4">
        <button
          type="button"
          onClick={onBackToDashboard}
          className="inline-flex items-center gap-1 hover:text-blue-700 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
        </button>
        <span aria-hidden="true">·</span>
        <span className="font-semibold text-blue-700">4. Book Appointment</span>
      </div>

      <div className="pb-6 border-b border-slate-200">
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 tracking-tight">
          Choose a Doctor &amp; Book Appointment
        </h1>
        <p className="text-sm sm:text-base text-slate-600 mt-1.5 max-w-2xl">
          Sign in with just email and password first — then enter your name and complete health details right inside the booking window.
        </p>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by doctor name, specialization, clinic, or city…"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="sm:col-span-3">
            <select
              value={specialization}
              onChange={(e) => setSpecialization(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="All">All Specializations</option>
              {DOCTOR_SPECIALIZATIONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="All">All Languages</option>
              {['English', 'Hindi', 'Marathi', 'Bengali', 'Tamil', 'Telugu', 'Gujarati', 'Malayalam'].map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm text-slate-600">No doctors match your selected filters.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSpecialization('All');
              setLanguage('All');
            }}
            className="mt-3 text-sm font-semibold text-blue-700 hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((doc) => {
            const photo = getDoctorPhoto(doc.photoKey);
            return (
              <article
                key={doc.id}
                className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between hover:border-blue-200 transition-colors"
              >
                <div>
                  <div className="flex items-start gap-4">
                    {photo ? (
                      <SafeImage
                        src={photo}
                        alt={doc.fullName}
                        className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-blue-50 text-blue-800 font-display font-bold flex items-center justify-center shrink-0">
                        {getInitials(doc.fullName)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h2 className="font-display font-semibold text-base text-slate-900">
                        {doc.fullName}
                      </h2>
                      <p className="text-sm font-medium text-blue-700">{doc.specialization}</p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {doc.experienceYears} yrs · {doc.city}
                      </p>
                    </div>
                  </div>

                  <dl className="mt-4 space-y-1.5 text-xs text-slate-600">
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Qualification</dt>
                      <dd className="text-right font-medium text-slate-800">{doc.qualification}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Council Status</dt>
                      <dd className={`text-right font-medium ${doc.verificationStatus === 'verified' ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {formatStatusLabel(doc.verificationStatus)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Languages</dt>
                      <dd className="text-right text-slate-800">{doc.languages.join(', ')}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-500">Timings</dt>
                      <dd className="text-right text-slate-800 tabular-nums">{doc.availableTimings}</dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-slate-500">Consultation Fee</p>
                    <p className="font-mono font-semibold text-base text-slate-900 tabular-nums">
                      {formatINR(doc.consultationFee)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openBooking(doc)}
                    className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Book Appointment
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Booking Modal — collects complete patient information right after email/password authentication */}
      {selectedDoctor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 bg-white z-10 flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h3 className="font-display font-bold text-lg text-slate-900">
                  Book with {selectedDoctor.fullName}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedDoctor.specialization} · {selectedDoctor.clinicName} · {formatINR(selectedDoctor.consultationFee)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDoctor(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              {bookingSuccess ? (
                <div className="space-y-4">
                  <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 space-y-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                      <span>Appointment Request Sent ({bookingSuccess.id})</span>
                    </div>
                    <p>
                      Patient: <strong>{bookingSuccess.forMemberName || bookingSuccess.patientName}</strong><br />
                      Schedule: {bookingSuccess.date} at {bookingSuccess.slot} ({formatStatusLabel(bookingSuccess.mode)})<br />
                      Approval: <strong>Pending Doctor Approval</strong><br />
                      Payment:{' '}
                      <strong>
                        {bookingSuccess.paymentStatus === 'paid'
                          ? 'Paid via Razorpay'
                          : bookingSuccess.paymentStatus === 'test_paid'
                            ? 'Test Preview Paid'
                            : 'Payment Pending'}
                      </strong>
                      {bookingInvoice && (
                        <>
                          {' '}· Invoice <span className="font-mono">{bookingInvoice.invoiceNumber}</span>
                        </>
                      )}
                    </p>
                    <p className="text-xs text-emerald-800">
                      The Doctor Portal has been notified. You will receive a notification in your Dashboard as soon as the doctor accepts or declines your request.
                    </p>
                    {bookingSuccess.razorpayPaymentId && (
                      <p className="text-xs font-mono text-emerald-700">
                        Payment ID: {bookingSuccess.razorpayPaymentId}
                      </p>
                    )}
                  </div>
                  {bookingError && (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      {bookingError}
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row gap-3">
                    {bookingInvoice ? (
                      <button
                        type="button"
                        onClick={() => setInvoiceModalOpen(true)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-sm font-semibold cursor-pointer"
                      >
                        <FileText className="w-4 h-4" />
                        View / Print Invoice
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={paying}
                        onClick={() => void handleRetryPayment()}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                      >
                        <CreditCard className="w-4 h-4" />
                        {paying ? 'Processing…' : `Pay ${formatINR(bookingSuccess.fee)} & Get Invoice`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDoctor(null);
                        onViewAppointments();
                      }}
                      className="flex-1 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
                    >
                      View in My Appointments
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDoctor(null)}
                      className="py-2.5 px-5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleBook} className="space-y-6">
                  {/* Section A: Complete Patient Information */}
                  <div className="space-y-4">
                    <div>
                      <h4 className="font-display font-semibold text-sm text-slate-900">
                        Patient Information
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Signed in as {user?.email}. Please fill in your complete details to confirm this appointment.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                        <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} placeholder="Enter patient full name" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number (India) *</label>
                        <input required value={mobile} onChange={(e) => setMobile(e.target.value)} className={inputClass} placeholder="10-digit mobile number" />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">Age</label>
                          <input type="number" min={0} max={125} value={age} onChange={(e) => setAge(e.target.value)} className={inputClass} placeholder="Years" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
                          <select value={gender} onChange={(e) => setGender(e.target.value)} className={inputClass}>
                            <option value="prefer_not_to_say">Prefer not to say</option>
                            <option value="female">Female</option>
                            <option value="male">Male</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Emergency Contact</label>
                        <input value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} className={inputClass} placeholder="Name & phone" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                        <input value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} placeholder="City" />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
                          <input value={stateName} onChange={(e) => setStateName(e.target.value)} className={inputClass} placeholder="State" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">PIN Code</label>
                          <input value={pinCode} onChange={(e) => setPinCode(e.target.value)} className={inputClass} placeholder="PIN" />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Existing Conditions</label>
                        <input value={conditions} onChange={(e) => setConditions(e.target.value)} className={inputClass} placeholder="e.g., Diabetes, BP" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Known Allergies</label>
                        <input value={allergies} onChange={(e) => setAllergies(e.target.value)} className={inputClass} placeholder="e.g., Penicillin, Dust" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">Current Medications (optional)</label>
                        <input value={medications} onChange={(e) => setMedications(e.target.value)} className={inputClass} placeholder="Comma-separated" />
                      </div>
                    </div>
                  </div>

                  {/* Section B: Slot & Consultation Details */}
                  <div className="space-y-4 pt-5 border-t border-slate-200">
                    <h4 className="font-display font-semibold text-sm text-slate-900">
                      Consultation Slot
                    </h4>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'video' as const, label: 'Video', icon: Video },
                        { id: 'chat' as const, label: 'Chat', icon: MessageSquare },
                        { id: 'in_clinic' as const, label: 'In-Clinic', icon: Building2 },
                      ].map((m) => {
                        const Icon = m.icon;
                        const supported = selectedDoctor.modes.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={!supported}
                            onClick={() => setBookingMode(m.id)}
                            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              bookingMode === m.id
                                ? 'bg-blue-50 border-blue-600 text-blue-800'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{m.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          <Calendar className="w-3.5 h-3.5 inline mr-1" /> Preferred Date
                        </label>
                        <input
                          type="date"
                          required
                          min={new Date().toISOString().slice(0, 10)}
                          value={bookingDate}
                          onChange={(e) => setBookingDate(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Booking For</label>
                        <select value={forMember} onChange={(e) => setForMember(e.target.value)} className={inputClass}>
                          <option value="">Myself</option>
                          {familyMembers.map((fm) => (
                            <option key={fm.id} value={fm.fullName}>
                              {fm.fullName} ({fm.relationship})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {selectedDoctor.availableSlots.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setBookingSlot(slot)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-mono cursor-pointer ${
                            bookingSlot === slot
                              ? 'bg-blue-700 border-blue-700 text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300'
                          }`}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Problem / Symptoms Summary
                      </label>
                      <textarea
                        rows={2}
                        value={symptomsSummary}
                        onChange={(e) => setSymptomsSummary(e.target.value)}
                        placeholder="Describe your concern briefly for the doctor…"
                        className={`${inputClass} resize-none`}
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentGiven}
                      onChange={(e) => setConsentGiven(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      I consent to MedSaathi saving my patient details to prepare for this consultation in line with Indian DPDP privacy principles.
                    </span>
                  </label>

                  <p className="text-[11px] text-slate-500">
                    {paymentConfig?.mode === 'live'
                      ? 'Secure Razorpay payment opens automatically next and generates your consultation invoice.'
                      : 'Sandbox test preview mode — invoice generates automatically. Add Razorpay keys in Settings > Secrets for live payments.'}
                  </p>

                  {bookingError && <p className="text-xs text-red-700">{bookingError}</p>}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {submitting
                      ? 'Booking & Processing Payment…'
                      : `Save Details, Pay ${formatINR(selectedDoctor.consultationFee)} & Book`}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {invoiceModalOpen && (
        <InvoiceModal invoice={bookingInvoice} onClose={() => setInvoiceModalOpen(false)} />
      )}
    </div>
  );
}
