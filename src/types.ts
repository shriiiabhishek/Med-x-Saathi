export type UserRole = 'patient' | 'doctor' | 'pharmacy' | 'admin';

export type VerificationStatus = 'pending_verification' | 'verified' | 'rejected' | 'sample_preview';

export interface SafeUser {
  id: string;
  role: UserRole;
  fullName: string;
  email: string;
  mobile: string;
  mobileVerified: boolean;
  emailVerified: boolean;
  dob?: string;
  age?: number;
  gender?: 'male' | 'female' | 'other' | 'prefer_not_to_say';
  address?: string;
  city?: string;
  state?: string;
  pinCode?: string;
  emergencyContact?: string;
  existingConditions?: string[];
  knownAllergies?: string[];
  currentMedications?: string[];
  consentGiven: boolean;
  consentUpdatedAt?: string;
  // Doctor fields
  qualification?: string;
  specialization?: string;
  registrationNumber?: string;
  stateMedicalCouncil?: string;
  experienceYears?: number;
  clinicName?: string;
  consultationFee?: number;
  languages?: string[];
  availableTimings?: string;
  // Pharmacy fields
  pharmacyName?: string;
  ownerName?: string;
  drugLicenceNumber?: string;
  gstNumber?: string;
  pharmacistName?: string;
  verificationStatus: VerificationStatus;
  createdAt: string;
}

export interface FamilyMember {
  id: string;
  ownerUserId: string;
  fullName: string;
  relationship: string;
  dob: string;
  age: number;
  gender: 'male' | 'female' | 'other';
  existingConditions: string[];
  knownAllergies: string[];
  currentMedications: string[];
  consentGiven: boolean;
  createdAt: string;
}

export interface HealthCondition {
  id: string;
  name: string;
  hindiName: string;
  categoryGroup: string;
  overview: string;
  commonSymptoms: string[];
  possibleCauses: string[];
  riskFactors: string[];
  prevention: string[];
  generalCareInfo: string[];
  whenToConsult: string[];
  emergencySigns: string[];
  recommendedSpecialists: string[];
}

export interface DoctorListing {
  id: string;
  userId?: string;
  fullName: string;
  photoKey: 'male_physician' | 'female_cardio' | 'female_pediatric' | 'default';
  qualification: string;
  specialization: string;
  registrationNumber: string;
  stateMedicalCouncil: string;
  experienceYears: number;
  clinicName: string;
  city: string;
  state: string;
  consultationFee: number;
  languages: string[];
  modes: ('video' | 'chat' | 'in_clinic')[];
  availableSlots: string[];
  availableTimings: string;
  verificationStatus: VerificationStatus;
  isSampleListing: boolean;
}

export interface PharmacyListing {
  id: string;
  userId?: string;
  pharmacyName: string;
  ownerName: string;
  drugLicenceNumber: string;
  gstNumber?: string;
  address: string;
  city: string;
  state: string;
  pinCode: string;
  contactNumber: string;
  pharmacistName: string;
  timings: string;
  deliveryRangeKm: number;
  verificationStatus: VerificationStatus;
  isSampleListing: boolean;
}

export type MedicineCategory =
  | 'Tablets'
  | 'Capsules'
  | 'Syrups'
  | 'Antibiotics'
  | 'Pain Relief Medicines'
  | 'Diabetes Medicines'
  | 'Blood Pressure Medicines'
  | 'Heart Medicines'
  | 'Thyroid Medicines'
  | 'Allergy Medicines'
  | 'Eye Drops'
  | 'Ear Drops'
  | 'Skin Creams'
  | 'Vitamins'
  | 'Injections'
  | 'First Aid'
  | 'Medical Devices'
  | 'Surgical Supplies'
  | 'Baby Care'
  | 'Healthcare Products';

export interface MedicineProduct {
  id: string;
  name: string;
  brandName: string;
  genericName: string;
  activeIngredients: string;
  composition: string;
  strength: string;
  dosageForm: string;
  category: MedicineCategory;
  manufacturer: string;
  mrp: number;
  sellingPrice: number;
  packSize: string;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  storageInstructions: string;
  prescriptionRequired: boolean;
  scheduleClass: 'OTC' | 'Schedule H' | 'Schedule H1' | 'Medical Device';
  sideEffectsInfo: string;
  stockQty: number;
  inStock: boolean;
  pharmacyId: string;
  pharmacyName: string;
  isGeneric: boolean;
  isSampleReference: boolean;
}

export interface Appointment {
  id: string;
  patientUserId: string;
  patientName: string;
  forMemberName?: string;
  doctorId: string;
  doctorName: string;
  specialization: string;
  mode: 'video' | 'chat' | 'in_clinic';
  date: string;
  slot: string;
  fee: number;
  symptomsSummary: string;
  status: 'pending' | 'scheduled' | 'accepted' | 'declined' | 'completed' | 'cancelled';
  paymentNote: string;
  paymentStatus?: 'pending' | 'paid' | 'test_paid' | 'failed';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  paidAt?: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  recipientRole: 'doctor' | 'patient';
  recipientUserId?: string;
  title: string;
  message: string;
  appointmentId?: string;
  type: 'appointment_booked' | 'appointment_accepted' | 'appointment_declined' | 'appointment_completed' | 'appointment_cancelled' | 'prescription_issued' | 'payment_invoice';
  read: boolean;
  createdAt: string;
}

export interface PrescriptionMedicineItem {
  name: string;
  strength: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface PrescriptionRecord {
  id: string;
  type: 'doctor_issued' | 'patient_uploaded';
  patientUserId: string;
  patientName: string;
  doctorUserId?: string;
  doctorName: string;
  doctorQualification?: string;
  doctorRegistrationNumber?: string;
  stateMedicalCouncil?: string;
  appointmentId?: string;
  issuedDate: string;
  diagnosisSummary?: string;
  medicines: PrescriptionMedicineItem[];
  doctorNotes?: string;
  followUpDate?: string;
  fileName?: string;
  fileMimeType?: string;
  fileSizeBytes?: number;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  verifiedByName?: string;
  verificationNotes?: string;
  digitalAuthCode?: string;
  lockedReadOnly: boolean;
  createdAt: string;
}

export interface LabReportRecord {
  id: string;
  patientUserId: string;
  title: string;
  labName: string;
  reportDate: string;
  category: string;
  fileName: string;
  fileMimeType: string;
  fileSizeBytes: number;
  notes?: string;
  createdAt: string;
}

export interface DeliveryAddress {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  mobile: string;
  line1: string;
  city: string;
  state: string;
  pinCode: string;
}

export interface OrderItem {
  medicineId: string;
  name: string;
  brandName: string;
  quantity: number;
  unitPrice: number;
  prescriptionRequired: boolean;
  pharmacyId: string;
}

export interface MedicineOrder {
  id: string;
  userId: string;
  customerName: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  address: DeliveryAddress;
  requiresPrescription: boolean;
  prescriptionId?: string;
  prescriptionStatus: 'not_required' | 'pending_review' | 'verified' | 'rejected';
  paymentMode: 'online_preview' | 'cod_preview' | 'razorpay' | 'cod';
  paymentStatus: 'demo_preview_unpaid' | 'pending' | 'paid' | 'test_paid' | 'cod_pending' | 'failed';
  orderStatus: 'placed' | 'awaiting_rx_review' | 'accepted' | 'packed' | 'out_for_delivery' | 'delivered' | 'rejected';
  invoiceNumber: string;
  invoiceId?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  targetType: 'order' | 'appointment';
  targetId: string;
  userId: string;
  customerName: string;
  customerEmail?: string;
  customerMobile?: string;
  billingAddress?: string;
  items: InvoiceLineItem[];
  subtotal: number;
  deliveryFee: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  totalAmount: number;
  paymentMethod: 'razorpay' | 'cod' | 'razorpay_test';
  paymentStatus: 'paid' | 'test_paid' | 'cod_pending';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  issuedAt: string;
  paidAt?: string;
  notes?: string;
}

export interface MedicineReminder {
  id: string;
  userId: string;
  medicineName: string;
  prescribedSchedule: string;
  startDate: string;
  endDate: string;
  reminderTimes: string[];
  active: boolean;
  refillReminder: boolean;
  takenLogs: string[];
  missedLogs: string[];
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  userId?: string;
  name: string;
  contact: string;
  category: string;
  message: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId?: string;
  actorRole: string;
  action: string;
  details: string;
}

export interface AssistantResponse {
  reply: string;
  language: 'en' | 'hi';
  isEmergency: boolean;
  emergencyWarning?: string;
  followUpQuestions: string[];
  generalCareTips: string[];
  recommendedSpecialist: string;
  safetyNote: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  structured?: AssistantResponse;
}

export interface AdminOverview {
  totalPatients: number;
  totalDoctors: number;
  verifiedDoctors: number;
  pendingDoctors: number;
  totalPharmacies: number;
  verifiedPharmacies: number;
  pendingPharmacies: number;
  totalMedicines: number;
  pendingPrescriptions: number;
  completedOrders: number;
  totalOrders: number;
  demoOrderValue: number;
  totalUsers: number;
  totalAppointments: number;
  totalPrescriptions: number;
  totalLabReports: number;
  totalFamilyMembers: number;
  totalAddresses: number;
  totalReminders: number;
  totalInvoices: number;
  totalNotifications: number;
  totalSupportTickets: number;
  monthlyStats: { month: string; registrations: number; orders: number; consultations: number }[];
  rxBreakdown: { label: string; count: number }[];
}

export type AppRoute =
  | 'home'
  | 'assistant'
  | 'dashboard'
  | 'health-guide'
  | 'doctors'
  | 'medicines'
  | 'patient'
  | 'doctor-portal'
  | 'pharmacy-portal'
  | 'admin';
