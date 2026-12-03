import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0';

const MAX_TEXT_CHARS = 15000;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.hiringplug.xyz',
  'https://hiringplug.xyz',
];
const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function getAllowedOrigins(): string[] {
  const extra = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return [...DEFAULT_ALLOWED_ORIGINS, ...extra];
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin');
  const allowed =
    origin && (LOCALHOST_ORIGIN_RE.test(origin) || getAllowedOrigins().includes(origin));
  return {
    'Access-Control-Allow-Origin': allowed ? origin! : DEFAULT_ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface ParsedExperience {
  title: string;
  company: string;
  duration: string;
  description: string;
}

interface ParsedEducation {
  school: string;
  degree: string;
  dates: string;
}

interface ParsedCv {
  skills: string[];
  experience: ParsedExperience[];
  education: ParsedEducation[];
}

function normalizeParsedCv(raw: Record<string, unknown>): ParsedCv {
  const skills = Array.isArray(raw.skills)
    ? raw.skills
        .map((s) => (typeof s === 'string' ? s.trim() : ''))
        .filter(Boolean)
        .slice(0, 40)
    : [];

  const experience = Array.isArray(raw.experience)
    ? raw.experience
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            title: typeof obj.title === 'string' ? obj.title.trim() : '',
            company: typeof obj.company === 'string' ? obj.company.trim() : '',
            duration: typeof (obj.duration ?? obj.dates) === 'string'
              ? String(obj.duration ?? obj.dates).trim()
              : '',
            description: typeof obj.description === 'string' ? obj.description.trim() : '',
          };
        })
        .filter((e) => e.title || e.company)
        .slice(0, 15)
    : [];

  const education = Array.isArray(raw.education)
    ? raw.education
        .map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            school: typeof obj.school === 'string' ? obj.school.trim() : '',
            degree: typeof obj.degree === 'string' ? obj.degree.trim() : '',
            dates: typeof obj.dates === 'string' ? obj.dates.trim() : '',
          };
        })
        .filter((e) => e.school || e.degree)
        .slice(0, 10)
    : [];

  return { skills, experience, education };
}

const SYSTEM_PROMPT = `Extract structured resume data from the CV text.
Return ONLY valid JSON matching this exact shape:
{
  "skills": ["string"],
  "experience": [
    { "title": "string", "company": "string", "duration": "string", "description": "string" }
  ],
  "education": [
    { "school": "string", "degree": "string", "dates": "string" }
  ]
}
Rules:
- Keep skills concise (1-3 words each).
- For experience, extract job title, company/organization, date range (e.g. "2022 - Present"), and a brief 1-sentence description if present.
- For education, extract institution name, degree/field, and date range.
- Never invent details not present in the CV text.`;

const GEMINI_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-flash-latest',
];

async function discoverGeminiModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
    );
    if (!res.ok) return [];
    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models : [];
    const supported = models
      .filter(
        (m: { name?: string; supportedGenerationMethods?: string[] }) =>
          typeof m?.name === 'string' &&
          Array.isArray(m?.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          !m.name.includes('embedding') &&
          !m.name.includes('tts') &&
          !m.name.includes('imagen'),
      )
      .map((m: { name: string }) => m.name.replace(/^models\//, ''));

    // Prefer cheapest/fastest flash-lite or flash models first
    supported.sort((a: string, b: string) => {
      const score = (name: string) => {
        if (name.includes('flash-lite')) return 0;
        if (name.includes('flash')) return 1;
        return 2;
      };
      return score(a) - score(b);
    });

    return supported.slice(0, 4);
  } catch {
    return [];
  }
}

async function callGeminiModel(cvText: string, apiKey: string, model: string) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: `${SYSTEM_PROMPT}\n\nCV TEXT:\n${cvText}` }],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            skills: { type: 'ARRAY', items: { type: 'STRING' } },
            experience: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING' },
                  company: { type: 'STRING' },
                  duration: { type: 'STRING' },
                  description: { type: 'STRING' },
                },
                required: ['title', 'company', 'duration', 'description'],
              },
            },
            education: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  school: { type: 'STRING' },
                  degree: { type: 'STRING' },
                  dates: { type: 'STRING' },
                },
                required: ['school', 'degree', 'dates'],
              },
            },
          },
          required: ['skills', 'experience', 'education'],
        },
      },
    }),
  });
}

async function parseWithGemini(cvText: string, apiKey: string): Promise<ParsedCv> {
  let lastError = 'Gemini API request failed.';
  const tried = new Set<string>();

  const tryModels = async (candidates: string[]): Promise<ParsedCv | null> => {
    for (const model of candidates) {
      if (tried.has(model)) continue;
      tried.add(model);

      const res = await callGeminiModel(cvText, apiKey, model);
      if (res.ok) {
        const data = await res.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          lastError = `Empty response from ${model}.`;
          continue;
        }
        return normalizeParsedCv(JSON.parse(rawText));
      }

      const errJson = await res.json().catch(() => null);
      const errDetail = errJson?.error?.message || res.statusText || 'Request failed';
      console.error(`[parse-cv] Gemini (${model}) error:`, res.status, errDetail);
      lastError = `Gemini error (${res.status}): ${errDetail}`;

      if (res.status === 401 || res.status === 403) {
        throw new Error(lastError);
      }
    }
    return null;
  };

  const firstPass = await tryModels(GEMINI_MODELS);
  if (firstPass) return firstPass;

  // Dynamically discover available models for this API key via ListModels
  const discovered = await discoverGeminiModels(apiKey);
  if (discovered.length > 0) {
    const secondPass = await tryModels(discovered);
    if (secondPass) return secondPass;
  }

  throw new Error(lastError);
}

async function parseWithOpenAI(cvText: string, apiKey: string): Promise<ParsedCv> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `CV TEXT:\n${cvText}` },
      ],
    }),
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    const errDetail = errJson?.error?.message || res.statusText || 'Request failed';
    console.error('[parse-cv] OpenAI API error:', res.status, errDetail);
    throw new Error(`OpenAI error (${res.status}): ${errDetail}`);
  }

  const data = await res.json();
  const rawText = data?.choices?.[0]?.message?.content;
  if (!rawText) throw new Error('Empty response from OpenAI CV parser.');
  return normalizeParsedCv(JSON.parse(rawText));
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
  }

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ error: 'Server configuration error' }, 500, corsHeaders);
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
    }

    const token = authHeader.slice(7).trim();
    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) {
      return jsonResponse({ error: 'Invalid or expired session' }, 401, corsHeaders);
    }

    const body = await req.json();
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, MAX_TEXT_CHARS) : '';
    if (!text || text.length < 20) {
      return jsonResponse({ error: 'Not enough readable text found in CV.' }, 400, corsHeaders);
    }

    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    const openaiKey = Deno.env.get('OPENAI_API_KEY');

    if (!geminiKey && !openaiKey) {
      console.error('[parse-cv] CV parser API key is not configured on the server.');
      return jsonResponse(
        { error: 'cv parsing service temporarily unavailable' },
        503,
        corsHeaders,
      );
    }

    let parsed: ParsedCv | null = null;
    let lastProviderError: Error | null = null;

    if (geminiKey) {
      try {
        parsed = await parseWithGemini(text, geminiKey);
      } catch (err) {
        lastProviderError = err instanceof Error ? err : new Error('Gemini parsing failed');
      }
    }

    if (!parsed && openaiKey) {
      try {
        parsed = await parseWithOpenAI(text, openaiKey);
      } catch (err) {
        lastProviderError = err instanceof Error ? err : new Error('OpenAI parsing failed');
      }
    }

    if (!parsed) {
      throw lastProviderError || new Error('CV parsing service temporarily unavailable.');
    }

    return jsonResponse({ success: true, parsed }, 200, corsHeaders);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to parse CV';
    console.error('[parse-cv] Error:', message);
    return jsonResponse({ error: 'cv parsing service temporarily unavailable' }, 400, corsHeaders);
  }
});
