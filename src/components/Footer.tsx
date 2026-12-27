import type { AppRoute } from '../types.ts';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="bg-white border-t border-slate-200 no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-slate-200">
          <div className="md:col-span-5">
            <span className="font-display font-bold text-lg text-slate-900">MedSaathi</span>
            <p className="mt-2 text-sm text-slate-600 max-w-sm leading-relaxed">
              India’s smart healthcare, doctor consultation, and online medicine platform built with clear medical safety boundaries and DPDP-aligned consent workflows.
            </p>
          </div>

          <div className="md:col-span-2 space-y-2 text-sm">
            <p className="font-semibold text-slate-900 mb-2">Platform</p>
            <button type="button" onClick={() => onNavigate('doctors')} className="block text-slate-600 hover:text-blue-700 cursor-pointer">Find Doctors</button>
            <button type="button" onClick={() => onNavigate('medicines')} className="block text-slate-600 hover:text-blue-700 cursor-pointer">Medicines</button>
            <button type="button" onClick={() => onNavigate('health-guide')} className="block text-slate-600 hover:text-blue-700 cursor-pointer">Health Guide</button>
            <button type="button" onClick={() => onNavigate('assistant')} className="block text-slate-600 hover:text-blue-700 cursor-pointer">Voice Assistant</button>
          </div>

          <div className="md:col-span-2 space-y-2 text-sm">
            <p className="font-semibold text-slate-900 mb-2">Portals</p>
            <button type="button" onClick={() => onNavigate('patient')} className="block text-slate-600 hover:text-blue-700 cursor-pointer">Patient Records</button>
            <button type="button" onClick={() => onNavigate('doctor-portal')} className="block text-slate-600 hover:text-blue-700 cursor-pointer">Doctor Portal</button>
            <button type="button" onClick={() => onNavigate('pharmacy-portal')} className="block text-slate-600 hover:text-blue-700 cursor-pointer">Pharmacy Portal</button>
            <button type="button" onClick={() => onNavigate('admin')} className="block text-slate-600 hover:text-blue-700 cursor-pointer">Admin Console</button>
          </div>

          <div className="md:col-span-3 space-y-2 text-xs text-slate-600 leading-relaxed">
            <p className="text-sm font-semibold text-slate-900 mb-2">Compliance &amp; Safety</p>
            <p>
              MedSaathi does not independently diagnose conditions or issue prescriptions through AI. Sample directory records and demo checkout flows are provided for preview only and require live verification, licensed pharmacies, and payment integration before commercial operation.
            </p>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p>© 2027 Abhishek Shrivastava. All rights reserved.</p>
          <p>Emergency India: 108 (Ambulance) · 112 (National Helpline)</p>
        </div>
      </div>
    </footer>
  );
}
