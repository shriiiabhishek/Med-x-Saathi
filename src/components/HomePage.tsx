import { useState, type FormEvent } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { APP_IMAGES } from '../lib/assets.ts';
import type { SafeUser } from '../types.ts';
import { SafeImage } from './SafeImage.tsx';
import { VoiceButton } from './VoiceButton.tsx';

interface HomePageProps {
  user: SafeUser | null;
  onSubmitProblem: (prompt: string, lang: 'en' | 'hi') => void;
  onSkipToDashboard: () => void;
  onOpenAuth: () => void;
}

export function HomePage({ user, onSubmitProblem, onSkipToDashboard, onOpenAuth }: HomePageProps) {
  const [heroQuery, setHeroQuery] = useState('');
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [voiceError, setVoiceError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = heroQuery.trim();
    if (!q) return;
    onSubmitProblem(q, voiceLang === 'hi-IN' ? 'hi' : 'en');
  };

  return (
    <section className="bg-white min-h-[calc(100vh-4rem)] flex items-center">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 w-full">
        {/* Quiet step guide */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mb-8">
          <span className="font-semibold text-blue-700">1. Tell your problem</span>
          <span aria-hidden="true">→</span>
          <span>2. Safe guidance</span>
          <span aria-hidden="true">→</span>
          <span>3. Open dashboard</span>
          <span aria-hidden="true">→</span>
          <span>4. Book care</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <h1
              className="font-display font-bold text-slate-900 tracking-tight leading-[1.1] max-w-2xl"
              style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.5rem)', textWrap: 'balance' }}
            >
              What health problem are you experiencing today?
            </h1>
            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Speak or type in Hindi or English. We will open a focused guidance window first, then take you straight to your dashboard to book a doctor or explore care.
            </p>

            {/* Primary Symptom Input */}
            <form onSubmit={handleSubmit} className="mt-8 max-w-2xl">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2 bg-white border border-slate-300 rounded-xl focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-shadow">
                <div className="flex items-center flex-1 min-w-0 px-2">
                  <Search className="w-5 h-5 text-slate-400 shrink-0 mr-2.5" />
                  <input
                    type="text"
                    value={heroQuery}
                    onChange={(e) => setHeroQuery(e.target.value)}
                    placeholder={
                      voiceLang === 'hi-IN'
                        ? 'उदा. मुझे तीन दिन से बुखार है…'
                        : 'e.g., I have had a fever for three days…'
                    }
                    className="w-full py-2.5 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0 justify-end">
                  <button
                    type="button"
                    onClick={() => setVoiceLang((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                    className="h-11 px-3 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    title="Switch voice recognition language"
                  >
                    {voiceLang === 'hi-IN' ? 'हिंदी' : 'EN'}
                  </button>
                  <VoiceButton
                    language={voiceLang}
                    onTranscript={(text) => {
                      setVoiceError('');
                      setHeroQuery(text);
                    }}
                    onError={(msg) => setVoiceError(msg)}
                  />
                  <button
                    type="submit"
                    disabled={!heroQuery.trim()}
                    className="h-11 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:bg-blue-300 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {voiceError && <p className="mt-2 text-xs text-red-700">{voiceError}</p>}

              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                <span>Quick examples:</span>
                <button
                  type="button"
                  onClick={() => onSubmitProblem('Mujhe teen din se bukhar hai', 'hi')}
                  className="text-blue-700 hover:underline cursor-pointer"
                >
                  “Mujhe teen din se bukhar hai”
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onSubmitProblem('Mild acidity and bloating since morning', 'en')}
                  className="text-blue-700 hover:underline cursor-pointer"
                >
                  “Acidity since morning”
                </button>
              </div>
            </form>

            {/* Clear secondary actions if no problem right now */}
            <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onSkipToDashboard}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>No problem right now? Open Dashboard</span>
                <ArrowRight className="w-4 h-4 text-slate-500" />
              </button>
              {!user && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="text-sm font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Sign In / Register (Email &amp; Password)
                </button>
              )}
            </div>

            <p className="mt-6 text-xs text-slate-500 max-w-lg leading-relaxed">
              Safety note: MedSaathi provides general health education and specialist referrals only. For chest pain, breathing trouble, or severe emergencies in India, call <strong className="font-mono text-red-700">108</strong> or <strong className="font-mono text-red-700">112</strong>.
            </p>
          </div>

          <div className="lg:col-span-5 flex">
            <div className="w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 min-h-[280px] lg:min-h-full">
              <SafeImage
                src={APP_IMAGES.heroCare}
                alt="Indian doctor listening carefully to a patient in a bright clinic"
                className="w-full h-full object-cover"
                fallbackLabel="MedSaathi Care"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
