import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  PhoneCall,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { AssistantResponse, ChatMessage } from '../types.ts';
import { speakHealthText, stopHealthSpeech, VoiceButton } from './VoiceButton.tsx';

interface AssistantViewProps {
  initialPrompt?: { text: string; lang: 'en' | 'hi'; nonce: number } | null;
  onBack: () => void;
  onOpenDashboard: (problem?: string, specialist?: string) => void;
  onFindSpecialist: (specialization: string, problem?: string) => void;
}

const STARTER_PROMPTS = [
  { text: 'Mujhe teen din se bukhar hai.', lang: 'hi' as const },
  { text: 'I have had mild acidity and bloating after dinner for two days.', lang: 'en' as const },
  { text: 'मेरे बच्चे को हल्की खांसी और जुकाम है, कब डॉक्टर को दिखाना चाहिए?', lang: 'hi' as const },
  { text: 'What are the emergency warning signs of chest pain or stroke?', lang: 'en' as const },
];

export function AssistantView({
  initialPrompt,
  onBack,
  onOpenDashboard,
  onFindSpecialist,
}: AssistantViewProps) {
  const [language, setLanguage] = useState<'en' | 'hi'>(initialPrompt?.lang || 'en');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const handledNonceRef = useRef<number>(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (textToSend: string, langOverride?: 'en' | 'hi') => {
    const clean = textToSend.trim();
    if (!clean || loading) return;

    const chosenLang = langOverride || language;
    setError('');
    setInput('');

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
      timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const res = await apiRequest<{ result: AssistantResponse }>('/api/assistant', {
        method: 'POST',
        body: JSON.stringify({
          message: clean,
          language: chosenLang,
          history: historyPayload,
        }),
      });

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.result.reply,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        structured: res.result,
      };

      setMessages((prev) => [...prev, assistantMsg]);

      if (autoSpeak) {
        setSpeakingId(assistantMsg.id);
        speakHealthText(
          `${res.result.isEmergency && res.result.emergencyWarning ? res.result.emergencyWarning + '. ' : ''}${res.result.reply}`,
          res.result.language,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to get a response from MedSaathi Assistant.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && initialPrompt.nonce !== handledNonceRef.current) {
      handledNonceRef.current = initialPrompt.nonce;
      setLanguage(initialPrompt.lang);
      void sendMessage(initialPrompt.text, initialPrompt.lang);
    }
  }, [initialPrompt]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const toggleSpeak = (msg: ChatMessage) => {
    if (speakingId === msg.id) {
      stopHealthSpeech();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(msg.id);
    speakHealthText(msg.text, msg.structured?.language || language);
  };

  const lastUserText = [...messages].reverse().find((m) => m.role === 'user')?.text;
  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant')?.structured;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      {/* Step header */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 mb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 hover:text-blue-700 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-blue-700">2. Health Guidance</span>
          <span aria-hidden="true">→</span>
          <span>3. Dashboard</span>
        </div>

        <button
          type="button"
          onClick={() => onOpenDashboard(lastUserText, lastAssistant?.recommendedSpecialist)}
          className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline cursor-pointer"
        >
          Continue to Dashboard <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 tracking-tight">
            Health Guidance Window
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review safe guidance for your problem, then open your dashboard or book a doctor.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                language === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('hi')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                language === 'hi' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              हिंदी / Hinglish
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !autoSpeak;
              setAutoSpeak(next);
              if (!next) {
                stopHealthSpeech();
                setSpeakingId(null);
              }
            }}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              autoSpeak
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>{autoSpeak ? 'Voice On' : 'Read Aloud'}</span>
          </button>
        </div>
      </div>

      <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-700 leading-relaxed">
          Education &amp; guidance only — never diagnoses or prescribes medicines. In an emergency, call <strong className="font-mono text-red-700">108</strong> or <strong className="font-mono text-red-700">112</strong>.
        </p>
      </div>

      <div className="mt-5 border border-slate-200 rounded-2xl bg-white overflow-hidden flex flex-col min-h-[380px]">
        <div className="flex-1 p-5 sm:p-6 space-y-5 overflow-y-auto max-h-[500px]">
          {messages.length === 0 && (
            <div className="py-4">
              <p className="text-sm font-medium text-slate-900 mb-3">
                Choose a starter prompt or type below:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {STARTER_PROMPTS.map((sp) => (
                  <button
                    key={sp.text}
                    type="button"
                    onClick={() => {
                      setLanguage(sp.lang);
                      void sendMessage(sp.text, sp.lang);
                    }}
                    className="text-left p-4 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-colors cursor-pointer"
                  >
                    <p className="text-xs text-slate-500 mb-1">
                      {sp.lang === 'hi' ? 'Hindi / Hinglish' : 'English'}
                    </p>
                    <p className="text-sm font-medium text-slate-800">{sp.text}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'user' ? (
                <div className="max-w-[85%] sm:max-w-[72%] bg-blue-700 text-white rounded-2xl rounded-tr-sm px-4 py-3">
                  <p className="text-sm leading-relaxed">{msg.text}</p>
                  <p className="text-[11px] text-blue-100 mt-1 text-right tabular-nums">{msg.timestamp}</p>
                </div>
              ) : (
                <div className="w-full max-w-[94%] sm:max-w-[86%] space-y-3">
                  {msg.structured?.isEmergency && (
                    <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3">
                      <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-red-900">Emergency Warning</p>
                        <p className="text-sm text-red-800 mt-1 leading-relaxed">
                          {msg.structured.emergencyWarning}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <a href="tel:108" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold">
                            <PhoneCall className="w-3.5 h-3.5" /> Call 108 Ambulance
                          </a>
                          <a href="tel:112" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-red-300 text-red-800 text-xs font-semibold">
                            Call 112
                          </a>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="rounded-2xl rounded-tl-sm bg-slate-50 border border-slate-200 p-4 sm:p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm text-slate-900 leading-relaxed">{msg.text}</p>
                      <button
                        type="button"
                        onClick={() => toggleSpeak(msg)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 shrink-0 cursor-pointer"
                        aria-label="Listen to response"
                      >
                        {speakingId === msg.id ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      </button>
                    </div>

                    {msg.structured && msg.structured.followUpQuestions.length > 0 && (
                      <div className="pt-3 border-t border-slate-200">
                        <p className="text-xs font-semibold text-slate-700 mb-2">
                          {msg.structured.language === 'hi' ? 'अतिरिक्त जानकारी जो मदद कर सकती है:' : 'Helpful questions to consider:'}
                        </p>
                        <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                          {msg.structured.followUpQuestions.map((q) => (
                            <li key={q}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {msg.structured && msg.structured.generalCareTips.length > 0 && (
                      <div className="pt-3 border-t border-slate-200">
                        <p className="text-xs font-semibold text-emerald-800 mb-2">
                          {msg.structured.language === 'hi' ? 'सामान्य देखभाल सुझाव:' : 'General supportive care (non-prescription):'}
                        </p>
                        <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                          {msg.structured.generalCareTips.map((tip) => (
                            <li key={tip}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {msg.structured && (
                      <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <p className="text-xs text-slate-500">Recommended Specialist</p>
                          <p className="text-sm font-semibold text-slate-900">
                            {msg.structured.recommendedSpecialist}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenDashboard(lastUserText, msg.structured!.recommendedSpecialist)}
                            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            Open Dashboard
                          </button>
                          <button
                            type="button"
                            onClick={() => onFindSpecialist(msg.structured!.recommendedSpecialist, lastUserText)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            Book {msg.structured.recommendedSpecialist} <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {msg.structured?.safetyNote && (
                      <p className="text-[11px] text-slate-500">
                        {msg.structured.safetyNote} · {msg.timestamp}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm text-slate-600">
                Preparing safe health guidance…
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="border-t border-slate-200 p-3 sm:p-4 bg-slate-50/70 flex items-center gap-2"
        >
          <VoiceButton
            language={language === 'hi' ? 'hi-IN' : 'en-IN'}
            onTranscript={(text) => {
              setError('');
              setInput(text);
            }}
            onError={(msg) => setError(msg)}
          />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              language === 'hi'
                ? 'कोई और लक्षण लिखें या बोलें…'
                : 'Ask a follow-up question or describe symptoms…'
            }
            className="flex-1 h-11 px-4 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="h-11 px-4 sm:px-5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
