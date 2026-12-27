import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { SEED_DOCTORS, SEED_MEDICINES, SEED_PHARMACIES } from '../src/data/catalog.ts';
import type {
  AppNotification,
  Appointment,
  AuditLogEntry,
  DeliveryAddress,
  DoctorListing,
  FamilyMember,
  InvoiceRecord,
  LabReportRecord,
  MedicineOrder,
  MedicineProduct,
  MedicineReminder,
  PharmacyListing,
  PrescriptionRecord,
  SafeUser,
  SupportTicket,
  UserRole,
  VerificationStatus,
} from '../src/types.ts';

export interface StoredUser extends SafeUser {
  passwordHash: string;
  passwordSalt: string;
}

export interface StoreData {
  users: StoredUser[];
  familyMembers: FamilyMember[];
  doctors: DoctorListing[];
  pharmacies: PharmacyListing[];
  medicines: MedicineProduct[];
  appointments: Appointment[];
  prescriptions: PrescriptionRecord[];
  labReports: LabReportRecord[];
  addresses: DeliveryAddress[];
  orders: MedicineOrder[];
  reminders: MedicineReminder[];
  supportTickets: SupportTicket[];
  auditLogs: AuditLogEntry[];
  notifications: AppNotification[];
  invoices: InvoiceRecord[];
  doctorPasscodeHash?: string;
  doctorPasscodeSalt?: string;
}

interface SessionRecord {
  userId: string;
  role: UserRole;
  createdAt: number;
  expiresAt: number;
}

interface OtpRecord {
  code: string;
  target: string;
  purpose: 'mobile' | 'email' | 'reset';
  expiresAt: number;
}

const DATA_FILE = path.resolve(process.cwd(), '.medsaathi-data.json');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const OTP_TTL_MS = 1000 * 60 * 10; // 10 minutes

const sessions = new Map<string, SessionRecord>();
const otpStore = new Map<string, OtpRecord>();

function createEmptyStore(): StoreData {
  return {
    users: [],
    familyMembers: [],
    doctors: structuredClone(SEED_DOCTORS),
    pharmacies: structuredClone(SEED_PHARMACIES),
    medicines: structuredClone(SEED_MEDICINES),
    appointments: [],
    prescriptions: [],
    labReports: [],
    addresses: [],
    orders: [],
    reminders: [],
    supportTickets: [],
    notifications: [],
    invoices: [],
    auditLogs: [
      {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        actorRole: 'system',
        action: 'STORE_INITIALIZED',
        details: 'Reference sample catalog loaded (pending live verification).',
      },
    ],
  };
}

function loadStore(): StoreData {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      const base = createEmptyStore();
      return {
        users: Array.isArray(parsed.users) ? parsed.users : base.users,
        familyMembers: Array.isArray(parsed.familyMembers) ? parsed.familyMembers : base.familyMembers,
        doctors: Array.isArray(parsed.doctors) && parsed.doctors.length > 0 ? parsed.doctors : base.doctors,
        pharmacies:
          Array.isArray(parsed.pharmacies) && parsed.pharmacies.length > 0 ? parsed.pharmacies : base.pharmacies,
        medicines: Array.isArray(parsed.medicines) && parsed.medicines.length > 0 ? parsed.medicines : base.medicines,
        appointments: Array.isArray(parsed.appointments) ? parsed.appointments : base.appointments,
        prescriptions: Array.isArray(parsed.prescriptions) ? parsed.prescriptions : base.prescriptions,
        labReports: Array.isArray(parsed.labReports) ? parsed.labReports : base.labReports,
        addresses: Array.isArray(parsed.addresses) ? parsed.addresses : base.addresses,
        orders: Array.isArray(parsed.orders) ? parsed.orders : base.orders,
        reminders: Array.isArray(parsed.reminders) ? parsed.reminders : base.reminders,
        supportTickets: Array.isArray(parsed.supportTickets) ? parsed.supportTickets : base.supportTickets,
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : base.notifications,
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : base.invoices,
        doctorPasscodeHash: typeof parsed.doctorPasscodeHash === 'string' ? parsed.doctorPasscodeHash : undefined,
        doctorPasscodeSalt: typeof parsed.doctorPasscodeSalt === 'string' ? parsed.doctorPasscodeSalt : undefined,
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : base.auditLogs,
      };
    }
  } catch {
    // Fall back safely to a clean initialized store
  }
  return createEmptyStore();
}

export const db: StoreData = loadStore();

export function persistStore(): void {
  try {
    const tmpPath = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), { encoding: 'utf-8', mode: 0o600 });
    fs.renameSync(tmpPath, DATA_FILE);
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function toSafeUser(user: StoredUser): SafeUser {
  const { passwordHash: _ph, passwordSalt: _ps, ...safe } = user;
  return safe;
}

export function createSession(userId: string, role: UserRole): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  sessions.set(token, {
    userId,
    role,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

export function getSession(token: string | undefined): SessionRecord | null {
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return session;
}

export function revokeSession(token: string | undefined): void {
  if (token) sessions.delete(token);
}

export function createOtp(target: string, purpose: 'mobile' | 'email' | 'reset'): string {
  const code = String(crypto.randomInt(100000, 999999));
  otpStore.set(`${purpose}:${target.toLowerCase()}`, {
    code,
    target: target.toLowerCase(),
    purpose,
    expiresAt: Date.now() + OTP_TTL_MS,
  });
  return code;
}

export function verifyOtp(target: string, purpose: 'mobile' | 'email' | 'reset', code: string): boolean {
  const key = `${purpose}:${target.toLowerCase()}`;
  const rec = otpStore.get(key);
  if (!rec) return false;
  if (Date.now() > rec.expiresAt) {
    otpStore.delete(key);
    return false;
  }
  const a = Buffer.from(rec.code, 'utf-8');
  const b = Buffer.from(code.trim(), 'utf-8');
  if (a.length !== b.length) return false;
  const valid = crypto.timingSafeEqual(a, b);
  if (valid) otpStore.delete(key);
  return valid;
}

export function addAuditLog(actorRole: string, action: string, details: string, actorId?: string): void {
  db.auditLogs.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    actorId,
    actorRole,
    action,
    details,
  });
  if (db.auditLogs.length > 250) {
    db.auditLogs = db.auditLogs.slice(0, 250);
  }
  persistStore();
}

export function hasAdminAccount(): boolean {
  return db.users.some((u) => u.role === 'admin');
}

export function hasSharedDoctorPasscode(): boolean {
  return Boolean(db.doctorPasscodeHash && db.doctorPasscodeSalt);
}

export function addNotification(entry: Omit<AppNotification, 'id' | 'read' | 'createdAt'>): AppNotification {
  const notif: AppNotification = {
    ...entry,
    id: `NTF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    read: false,
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(notif);
  if (db.notifications.length > 300) {
    db.notifications = db.notifications.slice(0, 300);
  }
  persistStore();
  return notif;
}

export function nextInvoiceNumber(): string {
  const year = new Date().getFullYear();
  const count = db.invoices.length + 1;
  return `INV-MS-${year}-${String(count).padStart(4, '0')}`;
}

export function sanitizeText(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizeStringArray(value: unknown, maxItems = 20, maxItemLen = 100): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().slice(0, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

export function isValidMobile(mobile: string): boolean {
  const digits = mobile.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 13;
}

export function normalizeVerificationStatus(status: unknown): VerificationStatus {
  if (status === 'verified' || status === 'rejected' || status === 'pending_verification') {
    return status;
  }
  return 'pending_verification';
}
