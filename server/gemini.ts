import { GoogleGenAI } from '@google/genai';
import type { AssistantResponse } from '../src/types.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const EMERGENCY_PATTERNS = [
  /chest\s*pain/i,
  /seene\s*mein\s*dard/i,
  /chhati\s*mein\s*dard/i,
  /सीने\s*में\s*दर्द/,
  /छाती\s*में\s*दर्द/,
  /breath(ing|less)/i,
  /saans\s*(lene|nahi|phool)/i,
  /सांस\s*(लेने|नहीं|फूल)/,
  /unconscious/i,
  /behosh/i,
  /बेहोश/,
  /stroke/i,
  /slurred\s*speech/i,
  /facial\s*droop/i,
  /lakwa/i,
  /लकवा/,
  /severe\s*bleeding/i,
  /seizure/i,
  /mirgi/i,
  /fits/i,
  /suicid/i,
  /poison/i,
  /zeher/i,
];

function detectEmergencyKeywords(text: string): boolean {
  return EMERGENCY_PATTERNS.some((rx) => rx.test(text));
}

function detectHindi(text: string, preferred?: string): 'hi' | 'en' {
  if (preferred === 'hi') return 'hi';
  if (preferred === 'en') return 'en';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/\b(mujhe|bukhar|dard|khansi|pet|saans|din se|chahiye|batao|kya karun|sar dard|ulti)\b/i.test(text)) {
    return 'hi';
  }
  return 'en';
}

const SYSTEM_INSTRUCTION = `You are MedSaathi's Health Education & Triage Guidance Assistant for users in India.

STRICT MEDICAL SAFETY RULES (NON-NEGOTIABLE):
1. NEVER diagnose a disease or medical condition definitively.
2. NEVER prescribe, select, or recommend specific prescription medicines, antibiotics, steroids, or dosages. (Do NOT tell the user to take Amoxicillin, Azithromycin, Ibuprofen, etc.)
3. You may ONLY provide:
   - Warm, calm general health education
   - Clarifying follow-up questions about symptom duration, severity, age group, and warning signs
   - Basic safe non-prescription comfort/hygiene/hydration guidance and first-aid awareness
   - Emergency red-flag warnings (advise immediate 108 or 112 ambulance / nearest hospital ER in India)
   - Recommendation of the right medical specialist (choose from: General Physician, Cardiologist, Dermatologist, Neurologist, Orthopedic, Gynecologist, Pediatrician, ENT Specialist, Dentist, Psychiatrist, Endocrinologist)
4. LANGUAGE RULE: Respond in the SAME language the user asks in. If the user writes in Hindi (Devanagari or Hinglish like "Mujhe teen din se bukhar hai"), respond clearly in simple, polite Hindi/Hinglish matching their style, and set language="hi". Otherwise respond in clear Indian English and set language="en".
5. Keep your reply concise (2–4 clear short sentences) and practical. Always include a safetyNote reminding the user that MedSaathi AI provides health information only and treatment/prescriptions require a qualified registered doctor.`;

export async function runHealthAssistant(
  message: string,
  history: { role: 'user' | 'assistant'; text: string }[] = [],
  preferredLanguage?: 'en' | 'hi',
): Promise<AssistantResponse> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.');
  }

  const language = detectHindi(message, preferredLanguage);
  const keywordEmergency = detectEmergencyKeywords(message);

  const historyContext = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Patient' : 'Assistant'}: ${m.text}`)
    .join('\n');

  const prompt = [
    historyContext ? `Previous conversation:\n${historyContext}\n` : '',
    `Preferred UI language: ${language === 'hi' ? 'Hindi (simple Hindi/Hinglish as natural)' : 'English'}`,
    `Patient message: "${message}"`,
    'Respond strictly following the medical safety rules and JSON schema.',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: SYSTEM_INSTRUCTION,
    input: prompt,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reply: { type: 'string', description: 'Warm, safe educational guidance in the user language without diagnosing or prescribing.' },
          language: { type: 'string', enum: ['en', 'hi'] },
          isEmergency: { type: 'boolean', description: 'True if symptoms indicate potential emergency requiring urgent 108/112 care.' },
          emergencyWarning: { type: 'string', description: 'Clear urgent advice to call 108/112 or visit nearest ER when isEmergency is true; empty string otherwise.' },
          followUpQuestions: {
            type: 'array',
            items: { type: 'string' },
            description: '2 to 3 helpful clarifying questions about duration, severity, or associated signs.',
          },
          generalCareTips: {
            type: 'array',
            items: { type: 'string' },
            description: '2 to 4 safe general comfort, hydration, hygiene, or first-aid tips (NO prescription drugs or antibiotics).',
          },
          recommendedSpecialist: {
            type: 'string',
            description: 'Most appropriate medical specialist type for consultation.',
          },
          safetyNote: {
            type: 'string',
            description: 'One-sentence reminder that AI does not diagnose or prescribe medicines.',
          },
        },
        required: [
          'reply',
          'language',
          'isEmergency',
          'followUpQuestions',
          'generalCareTips',
          'recommendedSpecialist',
          'safetyNote',
        ],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Assistant returned an empty response. Please try again.');
  }

  const parsed = JSON.parse(rawText) as AssistantResponse;
  const isEmergency = Boolean(parsed.isEmergency || keywordEmergency);

  return {
    reply: parsed.reply,
    language: parsed.language === 'hi' ? 'hi' : language,
    isEmergency,
    emergencyWarning:
      isEmergency && !parsed.emergencyWarning
        ? language === 'hi'
          ? 'ये लक्षण गंभीर हो सकते हैं। कृपया तुरंत 108 या 112 पर कॉल करें या नजदीकी अस्पताल की इमरजेंसी में जाएं।'
          : 'These symptoms may signal a medical emergency. Please call 108 or 112 immediately or visit the nearest hospital emergency department.'
        : parsed.emergencyWarning || undefined,
    followUpQuestions: Array.isArray(parsed.followUpQuestions) ? parsed.followUpQuestions.slice(0, 4) : [],
    generalCareTips: Array.isArray(parsed.generalCareTips) ? parsed.generalCareTips.slice(0, 5) : [],
    recommendedSpecialist: parsed.recommendedSpecialist || 'General Physician',
    safetyNote:
      parsed.safetyNote ||
      (language === 'hi'
        ? 'यह केवल सामान्य स्वास्थ्य जानकारी है। निदान और दवा के लिए योग्य डॉक्टर से परामर्श लें।'
        : 'This is general health education only. Diagnosis and prescriptions must be made by a qualified doctor.'),
  };
}
