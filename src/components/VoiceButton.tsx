import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

interface SpeechRecognitionResultLike {
  transcript: string;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<SpeechRecognitionResultLike>>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

interface VoiceButtonProps {
  language: 'en-IN' | 'hi-IN';
  onTranscript: (text: string) => void;
  onError?: (msg: string) => void;
  size?: 'sm' | 'md';
  label?: string;
}

export function VoiceButton({ language, onTranscript, onError, size = 'md', label }: VoiceButtonProps) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const toggleListening = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!Ctor) {
      onError?.('Voice input is not supported in this browser. Please type your symptoms or use Chrome/Edge.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = language;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      rec.onresult = (event) => {
        const result = event.results?.[0]?.[0]?.transcript;
        if (result) {
          onTranscript(result.trim());
        }
      };

      rec.onerror = (event) => {
        setListening(false);
        if (event.error === 'not-allowed') {
          onError?.('Microphone permission denied. Please allow microphone access to speak.');
        } else if (event.error !== 'aborted') {
          onError?.('Could not capture speech clearly. Please try again or type.');
        }
      };

      rec.onend = () => {
        setListening(false);
      };

      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      onError?.('Could not start voice recognition.');
    }
  };

  const sizeClass =
    size === 'sm' ? 'h-9 px-3 text-xs gap-1.5' : 'h-11 px-3.5 text-sm gap-2';

  return (
    <button
      type="button"
      onClick={toggleListening}
      aria-label={listening ? 'Stop voice input' : `Speak in ${language === 'hi-IN' ? 'Hindi' : 'English'}`}
      className={`inline-flex items-center justify-center rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 cursor-pointer ${sizeClass} ${
        listening
          ? 'bg-red-600 text-white hover:bg-red-700'
          : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
      }`}
    >
      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      {label ? <span>{listening ? 'Listening…' : label}</span> : null}
    </button>
  );
}

export function speakHealthText(text: string, language: 'en' | 'hi'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
  } catch {
    // Graceful silent fail if TTS unavailable
  }
}

export function stopHealthSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
