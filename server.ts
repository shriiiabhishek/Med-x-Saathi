import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { runHealthAssistant } from './server/gemini.ts';
import {
  createRazorpayOrder,
  getRazorpayKeyId,
  isRazorpayConfigured,
  isRazorpayWebhookConfigured,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from './server/razorpay.ts';
import {
  addAuditLog,
  addNotification,
  createOtp,
  createSession,
  db,
  getSession,
  hasAdminAccount,
  hasSharedDoctorPasscode,
  hashPassword,
  isValidEmail,
  isValidMobile,
  nextInvoiceNumber,
  normalizeVerificationStatus,
  persistStore,
  revokeSession,
  sanitizeStringArray,
  sanitizeText,
  toSafeUser,
  verifyOtp,
  verifyPassword,
  type StoredUser,
} from './server/store.ts';
import type { InvoiceRecord, MedicineCategory, UserRole } from './src/types.ts';

const SHARED_DOCTOR_ID = 'shared-doctor-desk';
const SHARED_DOCTOR_EMAIL = 'doctors@medsaathi.local';

function isSharedDoctorUser(user: StoredUser): boolean {
  return user.id === SHARED_DOCTOR_ID || user.email === SHARED_DOCTOR_EMAIL;
}

function ensureSharedDoctorUser(): StoredUser {
  let desk = db.users.find((u) => isSharedDoctorUser(u));
  if (!desk) {
    const { hash, salt } = hashPassword(crypto.randomBytes(32).toString('hex'));
    desk = {
      id: SHARED_DOCTOR_ID,
      role: 'doctor',
      fullName: 'MedSaathi Doctor Desk',
      email: SHARED_DOCTOR_EMAIL,
      mobile: '0000000000',
      mobileVerified: true,
      emailVerified: true,
      consentGiven: true,
      consentUpdatedAt: new Date().toISOString(),
      specialization: 'All Doctors (Shared Desk)',
      qualification: 'MBBS / MD / Specialists',
      registrationNumber: 'SHARED-DESK',
      stateMedicalCouncil: 'MedSaathi Unified Panel',
      verificationStatus: 'verified',
      createdAt: new Date().toISOString(),
      passwordHash: hash,
      passwordSalt: salt,
    };
    db.users.push(desk);
    persistStore();
  }
  return desk;
}

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

app.use(
  express.json({
    limit: '2mb',
    verify: (req: RawBodyRequest, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

// Simple in-memory rate limiter for auth & AI endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

interface AuthedRequest extends Request {
  authToken?: string;
  currentUser?: StoredUser;
}

function getBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim() || undefined;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = getBearerToken(req);
  const session = getSession(token);
  if (!session) {
    res.status(401).json({ error: 'Please sign in to access this resource.' });
    return;
  }
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  req.authToken = token;
  req.currentUser = user;
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.currentUser || !roles.includes(req.currentUser.role)) {
      res.status(403).json({ error: 'You do not have permission for this action.' });
      return;
    }
    next();
  };
}

// ---------- HEALTH CHECK ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'MedSaathi API' });
});

// ---------- PUBLIC DIRECTORY ----------
app.get('/api/doctors', (req, res) => {
  const q = sanitizeText(req.query.q, 120).toLowerCase();
  const specialization = sanitizeText(req.query.specialization, 80);
  const language = sanitizeText(req.query.language, 40);

  const list = db.doctors.filter((doc) => {
    if (specialization && specialization !== 'All' && doc.specialization !== specialization) return false;
    if (language && language !== 'All' && !doc.languages.some((l) => l.toLowerCase() === language.toLowerCase())) {
      return false;
    }
    if (q) {
      const hay = `${doc.fullName} ${doc.specialization} ${doc.clinicName} ${doc.city} ${doc.qualification}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  res.json({ doctors: list });
});

app.get('/api/pharmacies', (_req, res) => {
  res.json({ pharmacies: db.pharmacies });
});

app.get('/api/medicines', (req, res) => {
  const q = sanitizeText(req.query.q, 120).toLowerCase();
  const category = sanitizeText(req.query.category, 80);
  const rx = sanitizeText(req.query.rx, 20);
  const type = sanitizeText(req.query.type, 20);
  const inStockOnly = req.query.inStock === 'true';
  const maxPrice = Number(req.query.maxPrice || 0);

  const list = db.medicines.filter((med) => {
    if (category && category !== 'All' && med.category !== category) return false;
    if (rx === 'required' && !med.prescriptionRequired) return false;
    if (rx === 'otc' && med.prescriptionRequired) return false;
    if (type === 'generic' && !med.isGeneric) return false;
    if (type === 'branded' && med.isGeneric) return false;
    if (inStockOnly && (!med.inStock || med.stockQty <= 0)) return false;
    if (maxPrice > 0 && med.sellingPrice > maxPrice) return false;
    if (q) {
      const hay =
        `${med.name} ${med.brandName} ${med.genericName} ${med.composition} ${med.activeIngredients} ${med.category} ${med.manufacturer}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  res.json({ medicines: list });
});

// ---------- AUTHENTICATION & ADMIN BOOTSTRAP ----------
app.get('/api/auth/admin-status', (_req, res) => {
  const envPasscodeSet = Boolean(process.env.ADMIN_ACCESS_PASSCODE?.trim());
  res.json({
    hasAdmin: hasAdminAccount(),
    envPasscodeConfigured: envPasscodeSet,
    needsSetup: !hasAdminAccount() && !envPasscodeSet,
  });
});

app.post('/api/auth/admin-claim', rateLimit(10, 60_000), (req, res) => {
  const envPasscodeSet = Boolean(process.env.ADMIN_ACCESS_PASSCODE?.trim());
  if (hasAdminAccount() || envPasscodeSet) {
    res.status(403).json({ error: 'Admin setup is already completed. Please sign in with your admin account.' });
    return;
  }

  const fullName = sanitizeText(req.body.fullName, 100);
  const email = sanitizeText(req.body.email, 160).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';

  if (!fullName || !isValidEmail(email) || password.length < 8) {
    res.status(400).json({ error: 'Provide a valid name, email, and password (minimum 8 characters).' });
    return;
  }
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const { hash, salt } = hashPassword(password);
  const admin: StoredUser = {
    id: crypto.randomUUID(),
    role: 'admin',
    fullName,
    email,
    mobile: '0000000000',
    mobileVerified: true,
    emailVerified: true,
    consentGiven: true,
    consentUpdatedAt: new Date().toISOString(),
    verificationStatus: 'verified',
    createdAt: new Date().toISOString(),
    passwordHash: hash,
    passwordSalt: salt,
  };

  db.users.push(admin);
  persistStore();
  addAuditLog('admin', 'ADMIN_CLAIMED', `First-run administrator account created (${email}).`, admin.id);

  const token = createSession(admin.id, admin.role);
  res.status(201).json({ token, user: toSafeUser(admin) });
});

// ---------- SHARED DOCTOR PORTAL PASSCODE AUTH ----------
app.get('/api/auth/doctor-status', (_req, res) => {
  const envConfigured = Boolean(process.env.DOCTOR_ACCESS_PASSCODE?.trim());
  const configured = envConfigured || hasSharedDoctorPasscode();
  res.json({
    configured,
    envConfigured,
    needsSetup: !configured,
  });
});

app.post('/api/auth/doctor-claim', rateLimit(10, 60_000), (req, res) => {
  const envConfigured = Boolean(process.env.DOCTOR_ACCESS_PASSCODE?.trim());
  if (envConfigured || hasSharedDoctorPasscode()) {
    res.status(403).json({
      error: 'A shared doctor password is already configured. Please sign in with it.',
    });
    return;
  }

  const passcode = typeof req.body.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 6) {
    res.status(400).json({ error: 'Shared doctor password must be at least 6 characters.' });
    return;
  }

  const { hash, salt } = hashPassword(passcode);
  db.doctorPasscodeHash = hash;
  db.doctorPasscodeSalt = salt;
  const desk = ensureSharedDoctorUser();
  persistStore();
  addAuditLog('doctor', 'DOCTOR_PASSCODE_SET', 'Shared Doctor Portal password configured (first-run setup).', desk.id);

  const token = createSession(desk.id, 'doctor');
  res.status(201).json({ token, user: toSafeUser(desk) });
});

app.post('/api/auth/doctor-login', rateLimit(20, 60_000), (req, res) => {
  const passcode = typeof req.body.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode) {
    res.status(400).json({ error: 'Enter the shared doctor password.' });
    return;
  }

  const envPasscode = process.env.DOCTOR_ACCESS_PASSCODE?.trim();
  let valid = false;

  if (envPasscode) {
    const a = Buffer.from(passcode, 'utf-8');
    const b = Buffer.from(envPasscode, 'utf-8');
    valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  } else if (db.doctorPasscodeHash && db.doctorPasscodeSalt) {
    valid = verifyPassword(passcode, db.doctorPasscodeHash, db.doctorPasscodeSalt);
  } else {
    res.status(400).json({ error: 'Shared doctor password is not set up yet. Set it first.' });
    return;
  }

  if (!valid) {
    res.status(401).json({ error: 'Incorrect doctor password. Please try again.' });
    return;
  }

  const desk = ensureSharedDoctorUser();
  const token = createSession(desk.id, 'doctor');
  addAuditLog('doctor', 'DOCTOR_DESK_LOGIN', 'Signed into unified Doctor Portal with shared password.', desk.id);
  res.json({ token, user: toSafeUser(desk) });
});

app.post('/api/auth/register', rateLimit(20, 60_000), (req, res) => {
  const rawRole = sanitizeText(req.body.role, 20);
  const role: UserRole = rawRole === 'doctor' || rawRole === 'pharmacy' ? rawRole : 'patient';

  const rawFullName = sanitizeText(req.body.fullName, 120);
  const email = sanitizeText(req.body.email, 160).toLowerCase();
  const mobile = sanitizeText(req.body.mobile, 20);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const consentGiven = typeof req.body.consentGiven === 'boolean' ? req.body.consentGiven : false;

  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }
  if (mobile && !isValidMobile(mobile)) {
    res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
    return;
  }
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const emailPrefix = email.split('@')[0]?.replace(/[._-]+/g, ' ').trim() || 'Member';
  const fullName = rawFullName || emailPrefix.replace(/\b\w/g, (ch) => ch.toUpperCase());

  const { hash, salt } = hashPassword(password);
  const userId = crypto.randomUUID();
  const dob = sanitizeText(req.body.dob, 20);
  const ageVal = Number(req.body.age);
  const genderRaw = sanitizeText(req.body.gender, 20);
  const gender =
    genderRaw === 'male' || genderRaw === 'female' || genderRaw === 'other' || genderRaw === 'prefer_not_to_say'
      ? genderRaw
      : undefined;

  const newUser: StoredUser = {
    id: userId,
    role,
    fullName,
    email,
    mobile,
    mobileVerified: false,
    emailVerified: false,
    dob: dob || undefined,
    age: Number.isFinite(ageVal) && ageVal >= 0 && ageVal <= 125 ? Math.round(ageVal) : undefined,
    gender,
    address: sanitizeText(req.body.address, 250) || undefined,
    city: sanitizeText(req.body.city, 80) || undefined,
    state: sanitizeText(req.body.state, 80) || undefined,
    pinCode: sanitizeText(req.body.pinCode, 10) || undefined,
    emergencyContact: sanitizeText(req.body.emergencyContact, 40) || undefined,
    existingConditions: sanitizeStringArray(req.body.existingConditions),
    knownAllergies: sanitizeStringArray(req.body.knownAllergies),
    currentMedications: sanitizeStringArray(req.body.currentMedications),
    consentGiven,
    consentUpdatedAt: consentGiven ? new Date().toISOString() : undefined,
    // Role-specific fields
    qualification: role === 'doctor' ? sanitizeText(req.body.qualification, 120) : undefined,
    specialization: role === 'doctor' ? sanitizeText(req.body.specialization, 80) || 'General Physician' : undefined,
    registrationNumber: role === 'doctor' ? sanitizeText(req.body.registrationNumber, 80) : undefined,
    stateMedicalCouncil: role === 'doctor' ? sanitizeText(req.body.stateMedicalCouncil, 120) : undefined,
    experienceYears: role === 'doctor' ? Math.max(0, Math.min(70, Number(req.body.experienceYears || 0))) : undefined,
    clinicName: role === 'doctor' ? sanitizeText(req.body.clinicName, 140) : undefined,
    consultationFee: role === 'doctor' ? Math.max(100, Math.min(10000, Number(req.body.consultationFee || 500))) : undefined,
    languages: role === 'doctor' ? sanitizeStringArray(req.body.languages, 10, 40) : undefined,
    availableTimings: role === 'doctor' ? sanitizeText(req.body.availableTimings, 120) : undefined,
    pharmacyName: role === 'pharmacy' ? sanitizeText(req.body.pharmacyName, 140) : undefined,
    ownerName: role === 'pharmacy' ? sanitizeText(req.body.ownerName, 120) || fullName : undefined,
    drugLicenceNumber: role === 'pharmacy' ? sanitizeText(req.body.drugLicenceNumber, 80) : undefined,
    gstNumber: role === 'pharmacy' ? sanitizeText(req.body.gstNumber, 30) : undefined,
    pharmacistName: role === 'pharmacy' ? sanitizeText(req.body.pharmacistName, 120) : undefined,
    verificationStatus: role === 'patient' ? 'verified' : 'pending_verification',
    createdAt: new Date().toISOString(),
    passwordHash: hash,
    passwordSalt: salt,
  };

  db.users.push(newUser);

  // Add to directory as pending_verification for doctor or pharmacy
  if (role === 'doctor') {
    db.doctors.unshift({
      id: `doc-${userId.slice(0, 8)}`,
      userId,
      fullName: fullName.startsWith('Dr.') ? fullName : `Dr. ${fullName}`,
      photoKey: 'default',
      qualification: newUser.qualification || 'MBBS',
      specialization: newUser.specialization || 'General Physician',
      registrationNumber: newUser.registrationNumber || 'PENDING',
      stateMedicalCouncil: newUser.stateMedicalCouncil || 'Pending Verification',
      experienceYears: newUser.experienceYears || 0,
      clinicName: newUser.clinicName || 'Independent Clinic',
      city: newUser.city || 'India',
      state: newUser.state || '',
      consultationFee: newUser.consultationFee || 500,
      languages: newUser.languages && newUser.languages.length > 0 ? newUser.languages : ['English', 'Hindi'],
      modes: ['video', 'chat'],
      availableSlots: ['10:00 AM', '12:00 PM', '04:00 PM', '06:00 PM'],
      availableTimings: newUser.availableTimings || 'Mon–Sat · 10:00 AM – 06:00 PM',
      verificationStatus: 'pending_verification',
      isSampleListing: false,
    });
  } else if (role === 'pharmacy') {
    db.pharmacies.unshift({
      id: `ph-${userId.slice(0, 8)}`,
      userId,
      pharmacyName: newUser.pharmacyName || `${fullName} Pharmacy`,
      ownerName: newUser.ownerName || fullName,
      drugLicenceNumber: newUser.drugLicenceNumber || 'PENDING',
      gstNumber: newUser.gstNumber,
      address: newUser.address || 'Address Pending',
      city: newUser.city || 'India',
      state: newUser.state || '',
      pinCode: newUser.pinCode || '',
      contactNumber: mobile,
      pharmacistName: newUser.pharmacistName || fullName,
      timings: '09:00 AM – 09:00 PM',
      deliveryRangeKm: 8,
      verificationStatus: 'pending_verification',
      isSampleListing: false,
    });
  }

  persistStore();
  addAuditLog(role, 'USER_REGISTERED', `Registered ${role} account (${email}).`, userId);

  const previewOtp = mobile ? createOtp(mobile, 'mobile') : undefined;
  const token = createSession(userId, role);

  res.status(201).json({
    token,
    user: toSafeUser(newUser),
    otpPreviewNotice: previewOtp ? 'SMS/Email gateway not connected — use this preview verification code.' : undefined,
    previewOtp,
  });
});

app.post('/api/auth/login', rateLimit(25, 60_000), (req, res) => {
  const email = sanitizeText(req.body.email, 160).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const envPasscode = process.env.ADMIN_ACCESS_PASSCODE?.trim();

  // Optional env-configured admin passcode login
  if (envPasscode && email === 'admin@medsaathi.local' && password.length > 0) {
    const a = Buffer.from(password, 'utf-8');
    const b = Buffer.from(envPasscode, 'utf-8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      let admin = db.users.find((u) => u.role === 'admin' && u.email === 'admin@medsaathi.local');
      if (!admin) {
        const { hash, salt } = hashPassword(crypto.randomBytes(24).toString('hex'));
        admin = {
          id: 'env-admin',
          role: 'admin',
          fullName: 'MedSaathi Administrator',
          email: 'admin@medsaathi.local',
          mobile: '0000000000',
          mobileVerified: true,
          emailVerified: true,
          consentGiven: true,
          verificationStatus: 'verified',
          createdAt: new Date().toISOString(),
          passwordHash: hash,
          passwordSalt: salt,
        };
        db.users.push(admin);
        persistStore();
      }
      const token = createSession(admin.id, 'admin');
      addAuditLog('admin', 'ADMIN_LOGIN', 'Admin signed in via configured passcode.', admin.id);
      res.json({ token, user: toSafeUser(admin) });
      return;
    }
  }

  const user = db.users.find((u) => u.email === email);
  if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = createSession(user.id, user.role);
  addAuditLog(user.role, 'USER_LOGIN', `${user.role} signed in (${email}).`, user.id);
  res.json({ token, user: toSafeUser(user) });
});

app.post('/api/auth/logout', (req: AuthedRequest, res) => {
  const token = getBearerToken(req);
  revokeSession(token);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: toSafeUser(req.currentUser!) });
});

app.post('/api/auth/otp/request', rateLimit(10, 60_000), (req, res) => {
  const target = sanitizeText(req.body.target, 160);
  const purposeRaw = sanitizeText(req.body.purpose, 20);
  const purpose: 'mobile' | 'email' | 'reset' =
    purposeRaw === 'email' || purposeRaw === 'reset' ? purposeRaw : 'mobile';

  if (!target) {
    res.status(400).json({ error: 'Target mobile number or email is required.' });
    return;
  }

  const previewOtp = createOtp(target, purpose);
  res.json({
    ok: true,
    previewOtp,
    notice: 'Preview OTP generated (live SMS/Email gateway not connected).',
  });
});

app.post('/api/auth/otp/verify', rateLimit(15, 60_000), (req: AuthedRequest, res) => {
  const target = sanitizeText(req.body.target, 160);
  const code = sanitizeText(req.body.code, 10);
  const purposeRaw = sanitizeText(req.body.purpose, 20);
  const purpose: 'mobile' | 'email' | 'reset' =
    purposeRaw === 'email' || purposeRaw === 'reset' ? purposeRaw : 'mobile';

  if (!verifyOtp(target, purpose, code)) {
    res.status(400).json({ error: 'Invalid or expired verification code.' });
    return;
  }

  const token = getBearerToken(req);
  const session = getSession(token);
  if (session) {
    const user = db.users.find((u) => u.id === session.userId);
    if (user) {
      if (purpose === 'mobile') user.mobileVerified = true;
      if (purpose === 'email') user.emailVerified = true;
      persistStore();
      res.json({ ok: true, user: toSafeUser(user) });
      return;
    }
  }

  res.json({ ok: true });
});

app.post('/api/auth/reset-password', rateLimit(10, 60_000), (req, res) => {
  const email = sanitizeText(req.body.email, 160).toLowerCase();
  const code = sanitizeText(req.body.code, 10);
  const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';

  if (!isValidEmail(email) || newPassword.length < 8) {
    res.status(400).json({ error: 'Valid email and new password (min 8 chars) are required.' });
    return;
  }
  if (!verifyOtp(email, 'reset', code)) {
    res.status(400).json({ error: 'Invalid or expired reset code.' });
    return;
  }
  const user = db.users.find((u) => u.email === email);
  if (!user) {
    res.status(404).json({ error: 'No account found with this email.' });
    return;
  }

  const { hash, salt } = hashPassword(newPassword);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  persistStore();
  addAuditLog(user.role, 'PASSWORD_RESET', `Password reset completed for ${email}.`, user.id);
  res.json({ ok: true });
});

// ---------- PROFILE & FAMILY ----------
app.put('/api/profile', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const ageVal = Number(req.body.age);

  user.fullName = sanitizeText(req.body.fullName, 120) || user.fullName;
  const nextMobile = sanitizeText(req.body.mobile, 20);
  if (nextMobile && isValidMobile(nextMobile)) {
    user.mobile = nextMobile;
  }
  const genderRaw = sanitizeText(req.body.gender, 20);
  if (genderRaw === 'male' || genderRaw === 'female' || genderRaw === 'other' || genderRaw === 'prefer_not_to_say') {
    user.gender = genderRaw;
  }
  user.dob = sanitizeText(req.body.dob, 20) || user.dob;
  user.age = Number.isFinite(ageVal) && ageVal >= 0 && ageVal <= 125 ? Math.round(ageVal) : user.age;
  user.address = sanitizeText(req.body.address, 250) || user.address;
  user.city = sanitizeText(req.body.city, 80) || user.city;
  user.state = sanitizeText(req.body.state, 80) || user.state;
  user.pinCode = sanitizeText(req.body.pinCode, 10) || user.pinCode;
  user.emergencyContact = sanitizeText(req.body.emergencyContact, 40) || user.emergencyContact;
  if (Array.isArray(req.body.existingConditions)) {
    user.existingConditions = sanitizeStringArray(req.body.existingConditions);
  }
  if (Array.isArray(req.body.knownAllergies)) {
    user.knownAllergies = sanitizeStringArray(req.body.knownAllergies);
  }
  if (Array.isArray(req.body.currentMedications)) {
    user.currentMedications = sanitizeStringArray(req.body.currentMedications);
  }
  if (typeof req.body.consentGiven === 'boolean') {
    user.consentGiven = req.body.consentGiven;
    user.consentUpdatedAt = new Date().toISOString();
  }

  persistStore();
  addAuditLog(user.role, 'PROFILE_UPDATED', `Updated health profile for ${user.email}.`, user.id);
  res.json({ user: toSafeUser(user) });
});

app.get('/api/profile/export', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.currentUser!.id;
  addAuditLog(req.currentUser!.role, 'DATA_EXPORTED', 'User exported personal health records.', uid);
  res.json({
    exportedAt: new Date().toISOString(),
    profile: toSafeUser(req.currentUser!),
    familyMembers: db.familyMembers.filter((m) => m.ownerUserId === uid),
    appointments: db.appointments.filter((a) => a.patientUserId === uid),
    prescriptions: db.prescriptions.filter((p) => p.patientUserId === uid),
    labReports: db.labReports.filter((r) => r.patientUserId === uid),
    orders: db.orders.filter((o) => o.userId === uid),
    reminders: db.reminders.filter((r) => r.userId === uid),
  });
});

app.delete('/api/profile', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.currentUser!.id;
  const email = req.currentUser!.email;
  db.users = db.users.filter((u) => u.id !== uid);
  db.familyMembers = db.familyMembers.filter((m) => m.ownerUserId !== uid);
  db.addresses = db.addresses.filter((a) => a.userId !== uid);
  db.reminders = db.reminders.filter((r) => r.userId !== uid);
  revokeSession(req.authToken);
  addAuditLog('patient', 'ACCOUNT_DELETED', `Account and personal profile removed for ${email}.`);
  res.json({ ok: true });
});

app.get('/api/family', requireAuth, (req: AuthedRequest, res) => {
  const members = db.familyMembers.filter((m) => m.ownerUserId === req.currentUser!.id);
  res.json({ familyMembers: members });
});

app.post('/api/family', requireAuth, (req: AuthedRequest, res) => {
  const fullName = sanitizeText(req.body.fullName, 120);
  const relationship = sanitizeText(req.body.relationship, 50);
  if (!fullName || !relationship) {
    res.status(400).json({ error: 'Name and relationship are required.' });
    return;
  }
  const member = {
    id: crypto.randomUUID(),
    ownerUserId: req.currentUser!.id,
    fullName,
    relationship,
    dob: sanitizeText(req.body.dob, 20),
    age: Math.max(0, Math.min(125, Number(req.body.age || 0))),
    gender: (req.body.gender === 'female' || req.body.gender === 'other' ? req.body.gender : 'male') as
      | 'male'
      | 'female'
      | 'other',
    existingConditions: sanitizeStringArray(req.body.existingConditions),
    knownAllergies: sanitizeStringArray(req.body.knownAllergies),
    currentMedications: sanitizeStringArray(req.body.currentMedications),
    consentGiven: Boolean(req.body.consentGiven),
    createdAt: new Date().toISOString(),
  };
  db.familyMembers.push(member);
  persistStore();
  res.status(201).json({ member });
});

app.delete('/api/family/:id', requireAuth, (req: AuthedRequest, res) => {
  const id = req.params.id;
  const before = db.familyMembers.length;
  db.familyMembers = db.familyMembers.filter((m) => !(m.id === id && m.ownerUserId === req.currentUser!.id));
  if (db.familyMembers.length === before) {
    res.status(404).json({ error: 'Family member not found.' });
    return;
  }
  persistStore();
  res.json({ ok: true });
});

// ---------- APPOINTMENTS ----------
app.get('/api/appointments', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  if (user.role === 'admin') {
    res.json({ appointments: db.appointments });
    return;
  }
  if (user.role === 'doctor') {
    if (isSharedDoctorUser(user)) {
      res.json({ appointments: db.appointments });
      return;
    }
    const docListing = db.doctors.find((d) => d.userId === user.id);
    const list = db.appointments.filter(
      (a) => a.doctorId === docListing?.id || a.doctorName.toLowerCase().includes(user.fullName.toLowerCase()),
    );
    res.json({ appointments: list });
    return;
  }
  res.json({ appointments: db.appointments.filter((a) => a.patientUserId === user.id) });
});

app.post('/api/appointments', requireAuth, (req: AuthedRequest, res) => {
  const doctorId = sanitizeText(req.body.doctorId, 80);
  const doctor = db.doctors.find((d) => d.id === doctorId);
  if (!doctor) {
    res.status(404).json({ error: 'Selected doctor not found.' });
    return;
  }
  const date = sanitizeText(req.body.date, 20);
  const slot = sanitizeText(req.body.slot, 30);
  if (!date || !slot) {
    res.status(400).json({ error: 'Please choose an appointment date and time slot.' });
    return;
  }
  const modeRaw = sanitizeText(req.body.mode, 20);
  const mode: 'video' | 'chat' | 'in_clinic' =
    modeRaw === 'chat' || modeRaw === 'in_clinic' ? modeRaw : 'video';

  const patientDisplayName = sanitizeText(req.body.forMemberName, 120) || req.currentUser!.fullName;
  const appointment = {
    id: `APT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    patientUserId: req.currentUser!.id,
    patientName: req.currentUser!.fullName,
    forMemberName: sanitizeText(req.body.forMemberName, 120) || undefined,
    doctorId: doctor.id,
    doctorName: doctor.fullName,
    specialization: doctor.specialization,
    mode,
    date,
    slot,
    fee: doctor.consultationFee,
    symptomsSummary: sanitizeText(req.body.symptomsSummary, 400),
    status: 'pending' as const,
    paymentNote: 'Demo Appointment Request (Payment Gateway Not Connected)',
    createdAt: new Date().toISOString(),
  };

  db.appointments.unshift(appointment);
  persistStore();
  addNotification({
    recipientRole: 'doctor',
    appointmentId: appointment.id,
    type: 'appointment_booked',
    title: 'New Patient Appointment Request',
    message: `${patientDisplayName} requested ${doctor.fullName} (${doctor.specialization}) on ${date} at ${slot}.`,
  });
  addAuditLog(req.currentUser!.role, 'APPOINTMENT_BOOKED', `Booked ${appointment.id} with ${doctor.fullName}.`, req.currentUser!.id);
  res.status(201).json({ appointment });
});

app.patch('/api/appointments/:id', requireAuth, (req: AuthedRequest, res) => {
  const apt = db.appointments.find((a) => a.id === req.params.id);
  if (!apt) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  const user = req.currentUser!;
  const isOwner = apt.patientUserId === user.id;
  const isDoctorOrAdmin = user.role === 'doctor' || user.role === 'admin';
  if (!isOwner && !isDoctorOrAdmin) {
    res.status(403).json({ error: 'Not authorized to update this appointment.' });
    return;
  }

  const status = sanitizeText(req.body.status, 20);
  if (status === 'cancelled') {
    apt.status = 'cancelled';
    addNotification({
      recipientRole: 'doctor',
      appointmentId: apt.id,
      type: 'appointment_cancelled',
      title: 'Appointment Cancelled',
      message: `${apt.forMemberName || apt.patientName} cancelled appointment ${apt.id} (${apt.date} at ${apt.slot}).`,
    });
  } else if (status === 'accepted' && isDoctorOrAdmin) {
    apt.status = 'accepted';
    addNotification({
      recipientRole: 'patient',
      recipientUserId: apt.patientUserId,
      appointmentId: apt.id,
      type: 'appointment_accepted',
      title: 'Appointment Accepted',
      message: `${apt.doctorName} accepted your appointment (${apt.id}) for ${apt.date} at ${apt.slot}.`,
    });
  } else if (status === 'declined' && isDoctorOrAdmin) {
    apt.status = 'declined';
    addNotification({
      recipientRole: 'patient',
      recipientUserId: apt.patientUserId,
      appointmentId: apt.id,
      type: 'appointment_declined',
      title: 'Appointment Declined',
      message: `${apt.doctorName} could not accept your appointment (${apt.id}) for ${apt.date} at ${apt.slot}. Please pick another slot.`,
    });
  } else if (status === 'completed' && isDoctorOrAdmin) {
    apt.status = 'completed';
    addNotification({
      recipientRole: 'patient',
      recipientUserId: apt.patientUserId,
      appointmentId: apt.id,
      type: 'appointment_completed',
      title: 'Consultation Completed',
      message: `Your consultation with ${apt.doctorName} on ${apt.date} is marked completed.`,
    });
  } else {
    res.status(400).json({ error: 'Invalid status transition.' });
    return;
  }

  persistStore();
  addAuditLog(user.role, 'APPOINTMENT_STATUS', `Appointment ${apt.id} updated to ${apt.status}.`, user.id);
  res.json({ appointment: apt });
});

// ---------- NOTIFICATIONS ----------
app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  let list = db.notifications;
  if (user.role === 'doctor') {
    list = db.notifications.filter((n) => n.recipientRole === 'doctor');
  } else if (user.role === 'patient') {
    list = db.notifications.filter((n) => n.recipientRole === 'patient' && n.recipientUserId === user.id);
  } else if (user.role !== 'admin') {
    list = [];
  }
  const unreadCount = list.filter((n) => !n.read).length;
  res.json({ notifications: list, unreadCount });
});

app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  const notif = db.notifications.find((n) => n.id === req.params.id);
  if (!notif) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  const allowed =
    user.role === 'admin' ||
    (user.role === 'doctor' && notif.recipientRole === 'doctor') ||
    (user.role === 'patient' && notif.recipientRole === 'patient' && notif.recipientUserId === user.id);
  if (!allowed) {
    res.status(403).json({ error: 'Not authorized for this notification.' });
    return;
  }
  notif.read = true;
  persistStore();
  res.json({ notification: notif });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  for (const n of db.notifications) {
    if (
      user.role === 'admin' ||
      (user.role === 'doctor' && n.recipientRole === 'doctor') ||
      (user.role === 'patient' && n.recipientRole === 'patient' && n.recipientUserId === user.id)
    ) {
      n.read = true;
    }
  }
  persistStore();
  res.json({ ok: true });
});

// ---------- PRESCRIPTIONS & LAB REPORTS ----------
app.get('/api/prescriptions', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  if (user.role === 'admin' || user.role === 'pharmacy') {
    res.json({ prescriptions: db.prescriptions });
    return;
  }
  if (user.role === 'doctor') {
    if (isSharedDoctorUser(user)) {
      res.json({ prescriptions: db.prescriptions });
      return;
    }
    res.json({
      prescriptions: db.prescriptions.filter((p) => p.doctorUserId === user.id || p.type === 'patient_uploaded'),
    });
    return;
  }
  res.json({ prescriptions: db.prescriptions.filter((p) => p.patientUserId === user.id) });
});

const ALLOWED_DOC_MIMES = new Set(['image/jpeg', 'image/png', 'application/pdf']);

app.post('/api/prescriptions/upload', requireAuth, (req: AuthedRequest, res) => {
  const doctorName = sanitizeText(req.body.doctorName, 120);
  const fileName = sanitizeText(req.body.fileName, 180).replace(/[^\w.\-\s()]/g, '_');
  const fileMimeType = sanitizeText(req.body.fileMimeType, 80);
  const fileSizeBytes = Number(req.body.fileSizeBytes || 0);

  if (!fileName || !ALLOWED_DOC_MIMES.has(fileMimeType)) {
    res.status(400).json({ error: 'Upload a valid PDF, JPG, or PNG prescription file.' });
    return;
  }
  if (fileSizeBytes <= 0 || fileSizeBytes > 5 * 1024 * 1024) {
    res.status(400).json({ error: 'Prescription file size must be under 5 MB.' });
    return;
  }

  const record = {
    id: `RX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    type: 'patient_uploaded' as const,
    patientUserId: req.currentUser!.id,
    patientName: req.currentUser!.fullName,
    doctorName: doctorName || 'External Doctor (Pending Verification)',
    issuedDate: sanitizeText(req.body.issuedDate, 20) || new Date().toISOString().slice(0, 10),
    medicines: [],
    doctorNotes: sanitizeText(req.body.notes, 400) || undefined,
    fileName,
    fileMimeType,
    fileSizeBytes,
    verificationStatus: 'pending' as const,
    lockedReadOnly: false,
    createdAt: new Date().toISOString(),
  };

  db.prescriptions.unshift(record);
  persistStore();
  addAuditLog(req.currentUser!.role, 'RX_UPLOADED', `Uploaded prescription ${record.id} for pharmacist review.`, req.currentUser!.id);
  res.status(201).json({ prescription: record });
});

// ONLY authorized Doctor accounts can issue digital prescriptions
app.post('/api/prescriptions/issue', requireAuth, requireRole('doctor'), (req: AuthedRequest, res) => {
  const doctor = req.currentUser!;
  const patientName = sanitizeText(req.body.patientName, 120);
  const patientUserId = sanitizeText(req.body.patientUserId, 80) || doctor.id;
  const medicinesRaw = Array.isArray(req.body.medicines) ? req.body.medicines : [];

  if (!patientName || medicinesRaw.length === 0) {
    res.status(400).json({ error: 'Patient name and at least one medicine entry are required.' });
    return;
  }

  const medicines = medicinesRaw.slice(0, 15).map((m: Record<string, unknown>) => ({
    name: sanitizeText(m.name, 120),
    strength: sanitizeText(m.strength, 60),
    dosage: sanitizeText(m.dosage, 60),
    frequency: sanitizeText(m.frequency, 80),
    duration: sanitizeText(m.duration, 60),
    instructions: sanitizeText(m.instructions, 200),
  }));

  const requestedDoctorName = sanitizeText(req.body.doctorName, 120);
  const resolvedDoctorName = isSharedDoctorUser(doctor) && requestedDoctorName
    ? (requestedDoctorName.startsWith('Dr.') ? requestedDoctorName : `Dr. ${requestedDoctorName}`)
    : doctor.fullName.startsWith('Dr.') ? doctor.fullName : `Dr. ${doctor.fullName}`;

  const record = {
    id: `DRX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    type: 'doctor_issued' as const,
    patientUserId,
    patientName,
    doctorUserId: doctor.id,
    doctorName: resolvedDoctorName,
    doctorQualification: doctor.qualification || 'MBBS',
    doctorRegistrationNumber: doctor.registrationNumber || 'PENDING-VERIFICATION',
    stateMedicalCouncil: doctor.stateMedicalCouncil || 'Pending Council Verification',
    appointmentId: sanitizeText(req.body.appointmentId, 40) || undefined,
    issuedDate: new Date().toISOString().slice(0, 10),
    diagnosisSummary: sanitizeText(req.body.diagnosisSummary, 300) || undefined,
    medicines,
    doctorNotes: sanitizeText(req.body.doctorNotes, 500) || undefined,
    followUpDate: sanitizeText(req.body.followUpDate, 20) || undefined,
    verificationStatus: doctor.verificationStatus === 'verified' ? ('verified' as const) : ('pending' as const),
    digitalAuthCode: crypto.randomBytes(6).toString('hex').toUpperCase(),
    lockedReadOnly: true,
    createdAt: new Date().toISOString(),
  };

  db.prescriptions.unshift(record);
  persistStore();
  if (patientUserId && patientUserId !== doctor.id) {
    addNotification({
      recipientRole: 'patient',
      recipientUserId: patientUserId,
      appointmentId: record.appointmentId,
      type: 'prescription_issued',
      title: 'New Digital Prescription Ready',
      message: `${record.doctorName} issued prescription ${record.id} for ${patientName}. View it in Prescriptions & Reports.`,
    });
  }
  addAuditLog('doctor', 'RX_ISSUED', `Issued read-only digital prescription ${record.id} for ${patientName}.`, doctor.id);
  res.status(201).json({ prescription: record });
});

app.patch('/api/prescriptions/:id/verify', requireAuth, requireRole('pharmacy', 'admin'), (req: AuthedRequest, res) => {
  const rx = db.prescriptions.find((p) => p.id === req.params.id);
  if (!rx) {
    res.status(404).json({ error: 'Prescription not found.' });
    return;
  }
  const decision = req.body.status === 'verified' ? 'verified' : req.body.status === 'rejected' ? 'rejected' : null;
  if (!decision) {
    res.status(400).json({ error: 'Decision must be verified or rejected.' });
    return;
  }
  rx.verificationStatus = decision;
  rx.verifiedByName = req.currentUser!.fullName;
  rx.verificationNotes = sanitizeText(req.body.notes, 300) || undefined;

  // Sync linked orders
  for (const order of db.orders) {
    if (order.prescriptionId === rx.id) {
      order.prescriptionStatus = decision;
      if (decision === 'verified' && order.orderStatus === 'awaiting_rx_review') {
        order.orderStatus = 'accepted';
      } else if (decision === 'rejected') {
        order.orderStatus = 'rejected';
      }
      order.updatedAt = new Date().toISOString();
    }
  }

  persistStore();
  addAuditLog(req.currentUser!.role, 'RX_VERIFIED', `Marked ${rx.id} as ${decision}.`, req.currentUser!.id);
  res.json({ prescription: rx });
});

app.get('/api/reports', requireAuth, (req: AuthedRequest, res) => {
  res.json({ reports: db.labReports.filter((r) => r.patientUserId === req.currentUser!.id) });
});

app.post('/api/reports', requireAuth, (req: AuthedRequest, res) => {
  const title = sanitizeText(req.body.title, 140);
  const fileName = sanitizeText(req.body.fileName, 180).replace(/[^\w.\-\s()]/g, '_');
  const fileMimeType = sanitizeText(req.body.fileMimeType, 80);
  const fileSizeBytes = Number(req.body.fileSizeBytes || 0);

  if (!title || !fileName || !ALLOWED_DOC_MIMES.has(fileMimeType) || fileSizeBytes <= 0 || fileSizeBytes > 5 * 1024 * 1024) {
    res.status(400).json({ error: 'Provide a report title and a valid PDF/JPG/PNG file under 5 MB.' });
    return;
  }

  const report = {
    id: `LAB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    patientUserId: req.currentUser!.id,
    title,
    labName: sanitizeText(req.body.labName, 120) || 'Diagnostic Center',
    reportDate: sanitizeText(req.body.reportDate, 20) || new Date().toISOString().slice(0, 10),
    category: sanitizeText(req.body.category, 60) || 'General Lab Report',
    fileName,
    fileMimeType,
    fileSizeBytes,
    notes: sanitizeText(req.body.notes, 300) || undefined,
    createdAt: new Date().toISOString(),
  };

  db.labReports.unshift(report);
  persistStore();
  res.status(201).json({ report });
});

app.delete('/api/reports/:id', requireAuth, (req: AuthedRequest, res) => {
  db.labReports = db.labReports.filter((r) => !(r.id === req.params.id && r.patientUserId === req.currentUser!.id));
  persistStore();
  res.json({ ok: true });
});

// ---------- ADDRESSES ----------
app.get('/api/addresses', requireAuth, (req: AuthedRequest, res) => {
  res.json({ addresses: db.addresses.filter((a) => a.userId === req.currentUser!.id) });
});

app.post('/api/addresses', requireAuth, (req: AuthedRequest, res) => {
  const recipientName = sanitizeText(req.body.recipientName, 100);
  const line1 = sanitizeText(req.body.line1, 200);
  const city = sanitizeText(req.body.city, 80);
  const state = sanitizeText(req.body.state, 80);
  const pinCode = sanitizeText(req.body.pinCode, 10);
  const mobile = sanitizeText(req.body.mobile, 20);

  if (!recipientName || !line1 || !city || !pinCode || !isValidMobile(mobile)) {
    res.status(400).json({ error: 'Complete all delivery address fields with a valid mobile number.' });
    return;
  }

  const address = {
    id: crypto.randomUUID(),
    userId: req.currentUser!.id,
    label: sanitizeText(req.body.label, 40) || 'Home',
    recipientName,
    mobile,
    line1,
    city,
    state: state || 'India',
    pinCode,
  };
  db.addresses.push(address);
  persistStore();
  res.status(201).json({ address });
});

app.delete('/api/addresses/:id', requireAuth, (req: AuthedRequest, res) => {
  db.addresses = db.addresses.filter((a) => !(a.id === req.params.id && a.userId === req.currentUser!.id));
  persistStore();
  res.json({ ok: true });
});

// ---------- PHARMACY INVENTORY ----------
app.post('/api/medicines', requireAuth, requireRole('pharmacy', 'admin'), (req: AuthedRequest, res) => {
  const name = sanitizeText(req.body.name, 140);
  const genericName = sanitizeText(req.body.genericName, 120);
  const mrp = Number(req.body.mrp || 0);
  const sellingPrice = Number(req.body.sellingPrice || mrp);
  const stockQty = Math.max(0, Math.round(Number(req.body.stockQty || 0)));

  if (!name || !genericName || mrp <= 0 || sellingPrice <= 0) {
    res.status(400).json({ error: 'Provide medicine name, generic name, and valid prices.' });
    return;
  }

  const phListing = db.pharmacies.find((p) => p.userId === req.currentUser!.id);
  const med = {
    id: `med-${crypto.randomBytes(3).toString('hex')}`,
    name,
    brandName: sanitizeText(req.body.brandName, 120) || name,
    genericName,
    activeIngredients: sanitizeText(req.body.activeIngredients, 180) || genericName,
    composition: sanitizeText(req.body.composition, 180) || genericName,
    strength: sanitizeText(req.body.strength, 60) || 'Standard',
    dosageForm: sanitizeText(req.body.dosageForm, 50) || 'Tablet',
    category: (sanitizeText(req.body.category, 60) || 'Healthcare Products') as MedicineCategory,
    manufacturer: sanitizeText(req.body.manufacturer, 100) || 'Pharmacy Listing',
    mrp,
    sellingPrice,
    packSize: sanitizeText(req.body.packSize, 80) || '1 Pack',
    batchNumber: sanitizeText(req.body.batchNumber, 50) || 'BATCH-PENDING',
    mfgDate: sanitizeText(req.body.mfgDate, 20) || new Date().toISOString().slice(0, 7),
    expiryDate: sanitizeText(req.body.expiryDate, 20) || '2028-12',
    storageInstructions: sanitizeText(req.body.storageInstructions, 180) || 'Store in a cool, dry place.',
    prescriptionRequired: Boolean(req.body.prescriptionRequired),
    scheduleClass: (req.body.prescriptionRequired ? 'Schedule H' : 'OTC') as 'OTC' | 'Schedule H',
    sideEffectsInfo: sanitizeText(req.body.sideEffectsInfo, 250) || 'Refer to product leaflet or pharmacist.',
    stockQty,
    inStock: stockQty > 0,
    pharmacyId: phListing?.id || 'ph-1',
    pharmacyName: phListing?.pharmacyName || req.currentUser!.pharmacyName || req.currentUser!.fullName,
    isGeneric: Boolean(req.body.isGeneric),
    isSampleReference: false,
  };

  db.medicines.unshift(med);
  persistStore();
  addAuditLog(req.currentUser!.role, 'MEDICINE_ADDED', `Added ${med.name} to inventory.`, req.currentUser!.id);
  res.status(201).json({ medicine: med });
});

app.patch('/api/medicines/:id', requireAuth, requireRole('pharmacy', 'admin'), (req: AuthedRequest, res) => {
  const med = db.medicines.find((m) => m.id === req.params.id);
  if (!med) {
    res.status(404).json({ error: 'Medicine not found.' });
    return;
  }
  if (typeof req.body.stockQty === 'number') {
    med.stockQty = Math.max(0, Math.round(req.body.stockQty));
    med.inStock = med.stockQty > 0;
  }
  if (typeof req.body.sellingPrice === 'number' && req.body.sellingPrice > 0) {
    med.sellingPrice = req.body.sellingPrice;
  }
  if (typeof req.body.expiryDate === 'string' && req.body.expiryDate.trim()) {
    med.expiryDate = sanitizeText(req.body.expiryDate, 20);
  }
  persistStore();
  res.json({ medicine: med });
});

// ---------- ORDERS ----------
app.get('/api/orders', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  if (user.role === 'admin' || user.role === 'pharmacy') {
    res.json({ orders: db.orders });
    return;
  }
  res.json({ orders: db.orders.filter((o) => o.userId === user.id) });
});

app.post('/api/orders', requireAuth, (req: AuthedRequest, res) => {
  const itemsRaw = Array.isArray(req.body.items) ? req.body.items : [];
  const addressId = sanitizeText(req.body.addressId, 80);
  const prescriptionId = sanitizeText(req.body.prescriptionId, 80) || undefined;
  const paymentMode =
    req.body.paymentMode === 'cod' || req.body.paymentMode === 'cod_preview' ? 'cod' : 'razorpay';

  if (itemsRaw.length === 0) {
    res.status(400).json({ error: 'Your cart is empty.' });
    return;
  }

  const address = db.addresses.find((a) => a.id === addressId && a.userId === req.currentUser!.id);
  if (!address) {
    res.status(400).json({ error: 'Please select a valid delivery address.' });
    return;
  }

  let subtotal = 0;
  let requiresPrescription = false;
  const orderItems = [];

  for (const raw of itemsRaw) {
    const med = db.medicines.find((m) => m.id === sanitizeText(raw.medicineId, 60));
    const qty = Math.max(1, Math.min(20, Math.round(Number(raw.quantity || 1))));
    if (!med) {
      res.status(400).json({ error: 'One of the medicines in your cart is unavailable.' });
      return;
    }
    if (med.prescriptionRequired) requiresPrescription = true;
    subtotal += med.sellingPrice * qty;
    orderItems.push({
      medicineId: med.id,
      name: med.name,
      brandName: med.brandName,
      quantity: qty,
      unitPrice: med.sellingPrice,
      prescriptionRequired: med.prescriptionRequired,
      pharmacyId: med.pharmacyId,
    });
  }

  if (requiresPrescription) {
    if (!prescriptionId) {
      res.status(400).json({
        error: 'Prescription-only medicines require attaching a valid prescription for pharmacist review.',
      });
      return;
    }
    const rx = db.prescriptions.find((p) => p.id === prescriptionId && p.patientUserId === req.currentUser!.id);
    if (!rx) {
      res.status(400).json({ error: 'Selected prescription was not found in your account.' });
      return;
    }
  }

  const deliveryFee = subtotal >= 499 ? 0 : 40;
  const now = new Date().toISOString();
  const isCod = paymentMode === 'cod';
  const normalizedMode: 'razorpay' | 'cod' = isCod ? 'cod' : 'razorpay';
  const invoiceNumber = nextInvoiceNumber();

  const order = {
    id: `ORD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    userId: req.currentUser!.id,
    customerName: req.currentUser!.fullName,
    items: orderItems,
    subtotal,
    deliveryFee,
    totalAmount: subtotal + deliveryFee,
    address,
    requiresPrescription,
    prescriptionId,
    prescriptionStatus: requiresPrescription ? ('pending_review' as const) : ('not_required' as const),
    paymentMode: normalizedMode,
    paymentStatus: isCod ? ('cod_pending' as const) : ('pending' as const),
    orderStatus: requiresPrescription ? ('awaiting_rx_review' as const) : ('placed' as const),
    invoiceNumber,
    createdAt: now,
    updatedAt: now,
  };

  db.orders.unshift(order);
  let invoice: InvoiceRecord | undefined;
  if (isCod) {
    invoice = issueInvoiceForOrder(order, req.currentUser!, 'cod', 'cod_pending');
  }
  persistStore();
  addAuditLog(
    req.currentUser!.role,
    'ORDER_PLACED',
    `Placed order ${order.id} (${normalizedMode}, Rx required: ${requiresPrescription ? 'Yes' : 'No'}).`,
    req.currentUser!.id,
  );
  res.status(201).json({ order, invoice });
});

app.patch('/api/orders/:id/status', requireAuth, requireRole('pharmacy', 'admin'), (req: AuthedRequest, res) => {
  const order = db.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const next = sanitizeText(req.body.status, 30);
  const allowed = ['accepted', 'packed', 'out_for_delivery', 'delivered', 'rejected'] as const;
  if (!allowed.includes(next as (typeof allowed)[number])) {
    res.status(400).json({ error: 'Invalid order status.' });
    return;
  }
  order.orderStatus = next as (typeof allowed)[number];
  if (next === 'delivered' && order.paymentStatus === 'cod_pending') {
    order.paymentStatus = 'paid';
    order.paidAt = new Date().toISOString();
    const inv = db.invoices.find((i) => i.targetType === 'order' && i.targetId === order.id);
    if (inv) {
      inv.paymentStatus = 'paid';
      inv.paidAt = order.paidAt;
    }
  }
  order.updatedAt = new Date().toISOString();
  persistStore();
  addAuditLog(req.currentUser!.role, 'ORDER_UPDATED', `Order ${order.id} moved to ${next}.`, req.currentUser!.id);
  res.json({ order });
});

// ---------- RAZORPAY PAYMENTS & AUTOMATIC INVOICES ----------
function roundCurrency(n: number): number {
  return Math.round(n * 100) / 100;
}

function issueInvoiceForOrder(
  order: (typeof db.orders)[number],
  customer: StoredUser | undefined,
  paymentMethod: InvoiceRecord['paymentMethod'],
  paymentStatus: InvoiceRecord['paymentStatus'],
  razorpayOrderId?: string,
  razorpayPaymentId?: string,
): InvoiceRecord {
  const existing = db.invoices.find((i) => i.targetType === 'order' && i.targetId === order.id);
  if (existing) {
    existing.paymentMethod = paymentMethod;
    existing.paymentStatus = paymentStatus;
    if (razorpayOrderId) existing.razorpayOrderId = razorpayOrderId;
    if (razorpayPaymentId) existing.razorpayPaymentId = razorpayPaymentId;
    if (paymentStatus === 'paid' || paymentStatus === 'test_paid') {
      existing.paidAt = existing.paidAt || new Date().toISOString();
    }
    order.invoiceId = existing.id;
    order.invoiceNumber = existing.invoiceNumber;
    persistStore();
    return existing;
  }

  // Inclusive 12% GST breakdown on medicines (6% CGST + 6% SGST)
  const taxableAmount = roundCurrency(order.subtotal / 1.12);
  const totalGst = roundCurrency(order.subtotal - taxableAmount);
  const cgstAmount = roundCurrency(totalGst / 2);
  const sgstAmount = roundCurrency(totalGst - cgstAmount);
  const now = new Date().toISOString();

  const invoice: InvoiceRecord = {
    id: `INV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    invoiceNumber: order.invoiceNumber || nextInvoiceNumber(),
    targetType: 'order',
    targetId: order.id,
    userId: order.userId,
    customerName: order.customerName,
    customerEmail: customer?.email,
    customerMobile: order.address.mobile || customer?.mobile,
    billingAddress: `${order.address.line1}, ${order.address.city}, ${order.address.state} - ${order.address.pinCode}`,
    items: order.items.map((item) => ({
      description: `${item.name}${item.prescriptionRequired ? ' (Rx)' : ''}`,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      amount: roundCurrency(item.unitPrice * item.quantity),
    })),
    subtotal: roundCurrency(order.subtotal),
    deliveryFee: roundCurrency(order.deliveryFee),
    taxableAmount,
    cgstAmount,
    sgstAmount,
    totalAmount: roundCurrency(order.totalAmount),
    paymentMethod,
    paymentStatus,
    razorpayOrderId,
    razorpayPaymentId,
    issuedAt: now,
    paidAt: paymentStatus === 'paid' || paymentStatus === 'test_paid' ? now : undefined,
    notes:
      paymentStatus === 'test_paid'
        ? 'Sandbox Test Preview Invoice — add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in Settings > Secrets for live Razorpay settlement.'
        : paymentStatus === 'cod_pending'
          ? 'Cash on Delivery — payment due upon delivery.'
          : 'Paid online via Razorpay. GST shown is inclusive (12% illustrative split: 6% CGST + 6% SGST).',
  };

  db.invoices.unshift(invoice);
  order.invoiceId = invoice.id;
  order.invoiceNumber = invoice.invoiceNumber;
  persistStore();

  addNotification({
    recipientRole: 'patient',
    recipientUserId: order.userId,
    type: 'payment_invoice',
    title: paymentStatus === 'cod_pending' ? 'Order Invoice Generated' : 'Payment Received & Invoice Ready',
    message: `Invoice ${invoice.invoiceNumber} for order ${order.id} (₹${invoice.totalAmount.toLocaleString('en-IN')}) is ready to view and print.`,
  });

  return invoice;
}

function issueInvoiceForAppointment(
  apt: (typeof db.appointments)[number],
  customer: StoredUser | undefined,
  paymentMethod: InvoiceRecord['paymentMethod'],
  paymentStatus: InvoiceRecord['paymentStatus'],
  razorpayOrderId?: string,
  razorpayPaymentId?: string,
): InvoiceRecord {
  const existing = db.invoices.find((i) => i.targetType === 'appointment' && i.targetId === apt.id);
  if (existing) {
    existing.paymentMethod = paymentMethod;
    existing.paymentStatus = paymentStatus;
    if (razorpayOrderId) existing.razorpayOrderId = razorpayOrderId;
    if (razorpayPaymentId) existing.razorpayPaymentId = razorpayPaymentId;
    if (paymentStatus === 'paid' || paymentStatus === 'test_paid') {
      existing.paidAt = existing.paidAt || new Date().toISOString();
    }
    apt.invoiceId = existing.id;
    apt.invoiceNumber = existing.invoiceNumber;
    persistStore();
    return existing;
  }

  const now = new Date().toISOString();
  const invoiceNumber = nextInvoiceNumber();
  const invoice: InvoiceRecord = {
    id: `INV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    invoiceNumber,
    targetType: 'appointment',
    targetId: apt.id,
    userId: apt.patientUserId,
    customerName: apt.forMemberName || apt.patientName,
    customerEmail: customer?.email,
    customerMobile: customer?.mobile,
    billingAddress: customer?.city ? `${customer.city}${customer.state ? `, ${customer.state}` : ''}` : undefined,
    items: [
      {
        description: `Doctor Consultation — ${apt.doctorName} (${apt.specialization}) · ${apt.date} ${apt.slot}`,
        quantity: 1,
        unitPrice: apt.fee,
        amount: roundCurrency(apt.fee),
      },
    ],
    subtotal: roundCurrency(apt.fee),
    deliveryFee: 0,
    taxableAmount: roundCurrency(apt.fee),
    cgstAmount: 0,
    sgstAmount: 0,
    totalAmount: roundCurrency(apt.fee),
    paymentMethod,
    paymentStatus,
    razorpayOrderId,
    razorpayPaymentId,
    issuedAt: now,
    paidAt: paymentStatus === 'paid' || paymentStatus === 'test_paid' ? now : undefined,
    notes:
      paymentStatus === 'test_paid'
        ? 'Sandbox Test Preview Receipt — healthcare consultation services are GST-exempt. Configure Razorpay keys for live payment.'
        : 'Paid online via Razorpay. Healthcare consultation services are GST-exempt in India.',
  };

  db.invoices.unshift(invoice);
  apt.invoiceId = invoice.id;
  apt.invoiceNumber = invoice.invoiceNumber;
  persistStore();

  addNotification({
    recipientRole: 'patient',
    recipientUserId: apt.patientUserId,
    appointmentId: apt.id,
    type: 'payment_invoice',
    title: 'Consultation Paid & Invoice Ready',
    message: `Invoice ${invoice.invoiceNumber} for ${apt.doctorName} (₹${invoice.totalAmount.toLocaleString('en-IN')}) is ready to view and print.`,
  });

  return invoice;
}

app.get('/api/payments/config', (_req, res) => {
  const live = isRazorpayConfigured();
  res.json({
    mode: live ? 'live' : 'test_preview',
    keyId: live ? getRazorpayKeyId() : null,
    webhookConfigured: isRazorpayWebhookConfigured(),
  });
});

app.post('/api/payments/razorpay/order', requireAuth, rateLimit(30, 60_000), async (req: AuthedRequest, res) => {
  const targetType = req.body.targetType === 'appointment' ? 'appointment' : req.body.targetType === 'order' ? 'order' : null;
  const targetId = sanitizeText(req.body.targetId, 80);
  if (!targetType || !targetId) {
    res.status(400).json({ error: 'Specify targetType (order or appointment) and targetId.' });
    return;
  }

  const user = req.currentUser!;
  let amountInr = 0;
  let receipt = targetId;

  if (targetType === 'order') {
    const order = db.orders.find((o) => o.id === targetId);
    if (!order || order.userId !== user.id) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.paymentStatus === 'paid' || order.paymentStatus === 'test_paid') {
      const existingInv = db.invoices.find((i) => i.id === order.invoiceId);
      res.json({ alreadyPaid: true, invoice: existingInv, order });
      return;
    }
    amountInr = order.totalAmount;
    receipt = order.id;

    const live = isRazorpayConfigured();
    if (live) {
      try {
        const rzpOrder = await createRazorpayOrder({
          amountPaise: Math.round(amountInr * 100),
          receipt,
          notes: { targetType, targetId, userId: user.id },
        });
        order.razorpayOrderId = rzpOrder.id;
        order.paymentMode = 'razorpay';
        order.paymentStatus = 'pending';
        persistStore();
        res.json({
          mode: 'live',
          keyId: getRazorpayKeyId(),
          razorpayOrderId: rzpOrder.id,
          amountPaise: rzpOrder.amount,
          currency: rzpOrder.currency,
          targetType,
          targetId,
          customer: { name: user.fullName, email: user.email, contact: order.address.mobile || user.mobile },
        });
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to reach Razorpay.' });
      }
      return;
    }

    const testOrderId = `order_test_${crypto.randomBytes(6).toString('hex')}`;
    order.razorpayOrderId = testOrderId;
    order.paymentMode = 'razorpay';
    order.paymentStatus = 'pending';
    persistStore();
    res.json({
      mode: 'test_preview',
      keyId: null,
      razorpayOrderId: testOrderId,
      amountPaise: Math.round(amountInr * 100),
      currency: 'INR',
      targetType,
      targetId,
      customer: { name: user.fullName, email: user.email, contact: order.address.mobile || user.mobile },
    });
    return;
  }

  // Appointment payment
  const apt = db.appointments.find((a) => a.id === targetId);
  if (!apt || apt.patientUserId !== user.id) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  if (apt.paymentStatus === 'paid' || apt.paymentStatus === 'test_paid') {
    const existingInv = db.invoices.find((i) => i.id === apt.invoiceId);
    res.json({ alreadyPaid: true, invoice: existingInv, appointment: apt });
    return;
  }
  amountInr = apt.fee;
  receipt = apt.id;

  const live = isRazorpayConfigured();
  if (live) {
    try {
      const rzpOrder = await createRazorpayOrder({
        amountPaise: Math.round(amountInr * 100),
        receipt,
        notes: { targetType, targetId, userId: user.id },
      });
      apt.razorpayOrderId = rzpOrder.id;
      apt.paymentStatus = 'pending';
      persistStore();
      res.json({
        mode: 'live',
        keyId: getRazorpayKeyId(),
        razorpayOrderId: rzpOrder.id,
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency,
        targetType,
        targetId,
        customer: { name: user.fullName, email: user.email, contact: user.mobile },
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to reach Razorpay.' });
    }
    return;
  }

  const testOrderId = `order_test_${crypto.randomBytes(6).toString('hex')}`;
  apt.razorpayOrderId = testOrderId;
  apt.paymentStatus = 'pending';
  persistStore();
  res.json({
    mode: 'test_preview',
    keyId: null,
    razorpayOrderId: testOrderId,
    amountPaise: Math.round(amountInr * 100),
    currency: 'INR',
    targetType,
    targetId,
    customer: { name: user.fullName, email: user.email, contact: user.mobile },
  });
});

app.post('/api/payments/razorpay/verify', requireAuth, rateLimit(30, 60_000), (req: AuthedRequest, res) => {
  const targetType = req.body.targetType === 'appointment' ? 'appointment' : req.body.targetType === 'order' ? 'order' : null;
  const targetId = sanitizeText(req.body.targetId, 80);
  const razorpayOrderId = sanitizeText(req.body.razorpay_order_id, 100);
  const razorpayPaymentId = sanitizeText(req.body.razorpay_payment_id, 100);
  const signature = sanitizeText(req.body.razorpay_signature, 200);

  if (!targetType || !targetId || !razorpayOrderId) {
    res.status(400).json({ error: 'Missing required payment verification details.' });
    return;
  }

  const user = req.currentUser!;
  const live = isRazorpayConfigured();

  if (targetType === 'order') {
    const order = db.orders.find((o) => o.id === targetId);
    if (!order || order.userId !== user.id) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.razorpayOrderId !== razorpayOrderId) {
      res.status(400).json({ error: 'Razorpay order ID mismatch.' });
      return;
    }

    if (live) {
      if (!verifyRazorpayPaymentSignature(razorpayOrderId, razorpayPaymentId, signature)) {
        order.paymentStatus = 'failed';
        persistStore();
        res.status(400).json({ error: 'Payment signature verification failed.' });
        return;
      }
      order.paymentStatus = 'paid';
      order.razorpayPaymentId = razorpayPaymentId;
      order.paidAt = new Date().toISOString();
      order.updatedAt = order.paidAt;
      const invoice = issueInvoiceForOrder(order, user, 'razorpay', 'paid', razorpayOrderId, razorpayPaymentId);
      addAuditLog(user.role, 'PAYMENT_VERIFIED', `Razorpay payment verified for ${order.id} (Invoice ${invoice.invoiceNumber}).`, user.id);
      res.json({ ok: true, mode: 'live', order, invoice });
      return;
    }

    // Test preview mode (only when live keys are unset)
    const testPayId = razorpayPaymentId || `pay_test_${crypto.randomBytes(6).toString('hex')}`;
    order.paymentStatus = 'test_paid';
    order.razorpayPaymentId = testPayId;
    order.paidAt = new Date().toISOString();
    order.updatedAt = order.paidAt;
    const invoice = issueInvoiceForOrder(order, user, 'razorpay_test', 'test_paid', razorpayOrderId, testPayId);
    addAuditLog(user.role, 'PAYMENT_TEST_COMPLETED', `Test preview payment completed for ${order.id} (Invoice ${invoice.invoiceNumber}).`, user.id);
    res.json({ ok: true, mode: 'test_preview', order, invoice });
    return;
  }

  // Appointment verification
  const apt = db.appointments.find((a) => a.id === targetId);
  if (!apt || apt.patientUserId !== user.id) {
    res.status(404).json({ error: 'Appointment not found.' });
    return;
  }
  if (apt.razorpayOrderId !== razorpayOrderId) {
    res.status(400).json({ error: 'Razorpay order ID mismatch.' });
    return;
  }

  if (live) {
    if (!verifyRazorpayPaymentSignature(razorpayOrderId, razorpayPaymentId, signature)) {
      apt.paymentStatus = 'failed';
      persistStore();
      res.status(400).json({ error: 'Payment signature verification failed.' });
      return;
    }
    apt.paymentStatus = 'paid';
    apt.razorpayPaymentId = razorpayPaymentId;
    apt.paidAt = new Date().toISOString();
    apt.paymentNote = 'Paid online via Razorpay';
    const invoice = issueInvoiceForAppointment(apt, user, 'razorpay', 'paid', razorpayOrderId, razorpayPaymentId);
    addAuditLog(user.role, 'PAYMENT_VERIFIED', `Razorpay payment verified for ${apt.id} (Invoice ${invoice.invoiceNumber}).`, user.id);
    res.json({ ok: true, mode: 'live', appointment: apt, invoice });
    return;
  }

  const testPayId = razorpayPaymentId || `pay_test_${crypto.randomBytes(6).toString('hex')}`;
  apt.paymentStatus = 'test_paid';
  apt.razorpayPaymentId = testPayId;
  apt.paidAt = new Date().toISOString();
  apt.paymentNote = 'Sandbox Test Preview Paid (Configure Razorpay keys for live payment)';
  const invoice = issueInvoiceForAppointment(apt, user, 'razorpay_test', 'test_paid', razorpayOrderId, testPayId);
  addAuditLog(user.role, 'PAYMENT_TEST_COMPLETED', `Test preview payment completed for ${apt.id} (Invoice ${invoice.invoiceNumber}).`, user.id);
  res.json({ ok: true, mode: 'test_preview', appointment: apt, invoice });
});

app.post('/api/payments/razorpay/webhook', (req: RawBodyRequest, res) => {
  const sig = typeof req.headers['x-razorpay-signature'] === 'string' ? req.headers['x-razorpay-signature'] : '';
  if (!verifyRazorpayWebhookSignature(req.rawBody, sig)) {
    res.status(400).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const event = typeof req.body?.event === 'string' ? req.body.event : '';
  if (event === 'payment.captured' || event === 'order.paid') {
    const paymentEntity = req.body?.payload?.payment?.entity;
    const rzpOrderId = typeof paymentEntity?.order_id === 'string' ? paymentEntity.order_id : '';
    const rzpPaymentId = typeof paymentEntity?.id === 'string' ? paymentEntity.id : '';

    if (rzpOrderId) {
      const order = db.orders.find((o) => o.razorpayOrderId === rzpOrderId);
      if (order && order.paymentStatus !== 'paid') {
        const customer = db.users.find((u) => u.id === order.userId);
        order.paymentStatus = 'paid';
        order.razorpayPaymentId = rzpPaymentId;
        order.paidAt = new Date().toISOString();
        order.updatedAt = order.paidAt;
        issueInvoiceForOrder(order, customer, 'razorpay', 'paid', rzpOrderId, rzpPaymentId);
      }

      const apt = db.appointments.find((a) => a.razorpayOrderId === rzpOrderId);
      if (apt && apt.paymentStatus !== 'paid') {
        const customer = db.users.find((u) => u.id === apt.patientUserId);
        apt.paymentStatus = 'paid';
        apt.razorpayPaymentId = rzpPaymentId;
        apt.paidAt = new Date().toISOString();
        apt.paymentNote = 'Paid online via Razorpay';
        issueInvoiceForAppointment(apt, customer, 'razorpay', 'paid', rzpOrderId, rzpPaymentId);
      }
    }
  }

  res.json({ ok: true });
});

app.get('/api/invoices', requireAuth, (req: AuthedRequest, res) => {
  const user = req.currentUser!;
  if (user.role === 'admin' || user.role === 'pharmacy') {
    res.json({ invoices: db.invoices });
    return;
  }
  res.json({ invoices: db.invoices.filter((i) => i.userId === user.id) });
});

app.get('/api/invoices/:id', requireAuth, (req: AuthedRequest, res) => {
  const inv = db.invoices.find((i) => i.id === req.params.id || i.invoiceNumber === req.params.id);
  if (!inv) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }
  const user = req.currentUser!;
  if (inv.userId !== user.id && user.role !== 'admin' && user.role !== 'pharmacy') {
    res.status(403).json({ error: 'Not authorized to view this invoice.' });
    return;
  }
  res.json({ invoice: inv });
});

// ---------- MEDICINE REMINDERS ----------
app.get('/api/reminders', requireAuth, (req: AuthedRequest, res) => {
  res.json({ reminders: db.reminders.filter((r) => r.userId === req.currentUser!.id) });
});

app.post('/api/reminders', requireAuth, (req: AuthedRequest, res) => {
  const medicineName = sanitizeText(req.body.medicineName, 120);
  const prescribedSchedule = sanitizeText(req.body.prescribedSchedule, 180);
  if (!medicineName || !prescribedSchedule) {
    res.status(400).json({ error: 'Medicine name and doctor-prescribed schedule are required.' });
    return;
  }
  const reminder = {
    id: crypto.randomUUID(),
    userId: req.currentUser!.id,
    medicineName,
    prescribedSchedule,
    startDate: sanitizeText(req.body.startDate, 20) || new Date().toISOString().slice(0, 10),
    endDate: sanitizeText(req.body.endDate, 20) || new Date().toISOString().slice(0, 10),
    reminderTimes: sanitizeStringArray(req.body.reminderTimes, 6, 15),
    active: true,
    refillReminder: Boolean(req.body.refillReminder),
    takenLogs: [],
    missedLogs: [],
    createdAt: new Date().toISOString(),
  };
  db.reminders.unshift(reminder);
  persistStore();
  res.status(201).json({ reminder });
});

app.patch('/api/reminders/:id', requireAuth, (req: AuthedRequest, res) => {
  const rem = db.reminders.find((r) => r.id === req.params.id && r.userId === req.currentUser!.id);
  if (!rem) {
    res.status(404).json({ error: 'Reminder not found.' });
    return;
  }
  if (typeof req.body.active === 'boolean') rem.active = req.body.active;
  if (req.body.action === 'log_taken') {
    rem.takenLogs.unshift(new Date().toISOString());
  } else if (req.body.action === 'log_missed') {
    rem.missedLogs.unshift(new Date().toISOString());
  }
  persistStore();
  res.json({ reminder: rem });
});

app.delete('/api/reminders/:id', requireAuth, (req: AuthedRequest, res) => {
  db.reminders = db.reminders.filter((r) => !(r.id === req.params.id && r.userId === req.currentUser!.id));
  persistStore();
  res.json({ ok: true });
});

// ---------- SUPPORT / COMPLAINTS ----------
app.post('/api/support', rateLimit(15, 60_000), (req: AuthedRequest, res) => {
  const name = sanitizeText(req.body.name, 100);
  const contact = sanitizeText(req.body.contact, 120);
  const message = sanitizeText(req.body.message, 800);
  if (!name || !contact || !message) {
    res.status(400).json({ error: 'Please complete your name, contact info, and message.' });
    return;
  }
  const token = getBearerToken(req);
  const session = getSession(token);
  const ticket = {
    id: `SUP-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    userId: session?.userId,
    name,
    contact,
    category: sanitizeText(req.body.category, 60) || 'General Inquiry',
    message,
    status: 'open' as const,
    createdAt: new Date().toISOString(),
  };
  db.supportTickets.unshift(ticket);
  persistStore();
  res.status(201).json({ ticket });
});

// ---------- ADMIN DASHBOARD ----------
app.get('/api/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const patients = db.users.filter((u) => u.role === 'patient');
  const verifiedDocs = db.doctors.filter((d) => d.verificationStatus === 'verified').length;
  const pendingDocs = db.doctors.filter((d) => d.verificationStatus === 'pending_verification').length;
  const verifiedPh = db.pharmacies.filter((p) => p.verificationStatus === 'verified').length;
  const pendingPh = db.pharmacies.filter((p) => p.verificationStatus === 'pending_verification').length;
  const pendingRx = db.prescriptions.filter((p) => p.verificationStatus === 'pending').length;
  const verifiedRx = db.prescriptions.filter((p) => p.verificationStatus === 'verified').length;
  const rejectedRx = db.prescriptions.filter((p) => p.verificationStatus === 'rejected').length;
  const completedOrders = db.orders.filter((o) => o.orderStatus === 'delivered').length;
  const demoOrderValue = db.orders.reduce((sum, o) => sum + o.totalAmount, 0);

  const monthlyStats = Array.from({ length: 6 }, (_unused, offset) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (5 - offset));
    const year = date.getFullYear();
    const monthIndex = date.getMonth();
    const month = date.toLocaleString('en-IN', { month: 'short' });
    const inMonth = (createdAt: string) => {
      const itemDate = new Date(createdAt);
      return itemDate.getFullYear() === year && itemDate.getMonth() === monthIndex;
    };
    return {
      month,
      registrations: patients.filter((user) => inMonth(user.createdAt)).length,
      orders: db.orders.filter((order) => inMonth(order.createdAt)).length,
      consultations: db.appointments.filter((appointment) => inMonth(appointment.createdAt)).length,
    };
  });

  res.json({
    overview: {
      totalPatients: patients.length,
      totalDoctors: db.doctors.length,
      verifiedDoctors: verifiedDocs,
      pendingDoctors: pendingDocs,
      totalPharmacies: db.pharmacies.length,
      verifiedPharmacies: verifiedPh,
      pendingPharmacies: pendingPh,
      totalMedicines: db.medicines.length,
      pendingPrescriptions: pendingRx,
      completedOrders,
      totalOrders: db.orders.length,
      demoOrderValue,
      totalAppointments: db.appointments.length,
      totalPrescriptions: db.prescriptions.length,
      totalLabReports: db.labReports.length,
      totalFamilyMembers: db.familyMembers.length,
      totalAddresses: db.addresses.length,
      totalReminders: db.reminders.length,
      totalInvoices: db.invoices.length,
      totalNotifications: db.notifications.length,
      totalSupportTickets: db.supportTickets.length,
      totalUsers: db.users.length,
      monthlyStats,
      rxBreakdown: [
        { label: 'Pending Review', count: pendingRx },
        { label: 'Verified', count: verifiedRx },
        { label: 'Rejected', count: rejectedRx },
      ],
    },
    users: db.users.map(toSafeUser),
    doctors: db.doctors,
    pharmacies: db.pharmacies,
    medicines: db.medicines,
    appointments: db.appointments,
    prescriptions: db.prescriptions,
    labReports: db.labReports,
    orders: db.orders,
    familyMembers: db.familyMembers,
    addresses: db.addresses,
    reminders: db.reminders,
    invoices: db.invoices,
    notifications: db.notifications,
    complaints: db.supportTickets,
    auditLogs: db.auditLogs.slice(0, 60),
  });
});

app.patch('/api/admin/doctors/:id/verify', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const doc = db.doctors.find((d) => d.id === req.params.id);
  if (!doc) {
    res.status(404).json({ error: 'Doctor listing not found.' });
    return;
  }
  const status = normalizeVerificationStatus(req.body.status);
  doc.verificationStatus = status;
  if (doc.userId) {
    const user = db.users.find((u) => u.id === doc.userId);
    if (user) user.verificationStatus = status;
  }
  persistStore();
  addAuditLog('admin', 'DOCTOR_VERIFICATION', `${doc.fullName} marked as ${status}.`, req.currentUser!.id);
  res.json({ doctor: doc });
});

app.patch('/api/admin/pharmacies/:id/verify', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const ph = db.pharmacies.find((p) => p.id === req.params.id);
  if (!ph) {
    res.status(404).json({ error: 'Pharmacy listing not found.' });
    return;
  }
  const status = normalizeVerificationStatus(req.body.status);
  ph.verificationStatus = status;
  if (ph.userId) {
    const user = db.users.find((u) => u.id === ph.userId);
    if (user) user.verificationStatus = status;
  }
  persistStore();
  addAuditLog('admin', 'PHARMACY_VERIFICATION', `${ph.pharmacyName} marked as ${status}.`, req.currentUser!.id);
  res.json({ pharmacy: ph });
});

app.patch('/api/admin/complaints/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const ticket = db.supportTickets.find((t) => t.id === req.params.id);
  if (!ticket) {
    res.status(404).json({ error: 'Ticket not found.' });
    return;
  }
  const st = sanitizeText(req.body.status, 20);
  if (st === 'open' || st === 'reviewed' || st === 'resolved') {
    ticket.status = st;
    persistStore();
  }
  res.json({ ticket });
});

// ---------- AI HEALTH ASSISTANT (GEMINI) ----------
app.post('/api/assistant', rateLimit(20, 60_000), async (req, res) => {
  const message = sanitizeText(req.body.message, 800);
  const language = req.body.language === 'hi' ? 'hi' : req.body.language === 'en' ? 'en' : undefined;
  const historyRaw = Array.isArray(req.body.history) ? req.body.history : [];
  const history = historyRaw
    .filter(
      (h: unknown): h is { role: 'user' | 'assistant'; text: string } =>
        Boolean(h) &&
        typeof h === 'object' &&
        ((h as Record<string, unknown>).role === 'user' || (h as Record<string, unknown>).role === 'assistant') &&
        typeof (h as Record<string, unknown>).text === 'string',
    )
    .slice(-6)
    .map((h: { role: 'user' | 'assistant'; text: string }) => ({ role: h.role, text: h.text.slice(0, 600) }));

  if (!message) {
    res.status(400).json({ error: 'Please describe your symptoms or health question.' });
    return;
  }

  try {
    const result = await runHealthAssistant(message, history, language);
    res.json({ result });
  } catch (err) {
    console.error('Assistant error:', err);
    const msg = err instanceof Error ? err.message : 'Unable to reach health assistant right now.';
    res.status(500).json({ error: msg });
  }
});

// ---------- VITE / STATIC SERVING ----------
async function startServer(): Promise<void> {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MedSaathi server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
