// IMBOT Cloud Engine v3.0 — Gemini Native Audio + Built-in Google Search + 8s IMA-ADPCM + Rolling Memory + Brightness & Long Banner

const parseKeys = (headerVal) =>
  String(headerVal || '')
    .split(',')
    .map((k) => k.trim())
    .filter((k) => k.length > 8);

const IMA_INDEX_TABLE = [
  -1, -1, -1, -1, 2, 4, 6, 8,
  -1, -1, -1, -1, 2, 4, 6, 8
];

const IMA_STEP_TABLE = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17,
  19, 21, 23, 25, 28, 31, 34, 37, 41, 45,
  50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
  130, 143, 157, 173, 190, 209, 230, 253, 279, 307,
  337, 371, 408, 449, 494, 544, 598, 658, 724, 796,
  876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066,
  2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358,
  5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899,
  15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767
];

function getDhakaTimeInfo() {
  const now = new Date();
  const dhakaMs = now.getTime() + 6 * 60 * 60 * 1000;
  const d = new Date(dhakaMs);
  const pad = (n) => String(n).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  const mm = pad(d.getUTCMonth() + 1);
  const dd = pad(d.getUTCDate());
  const hh = pad(d.getUTCHours());
  const min = pad(d.getUTCMinutes());
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const tomorrow = new Date(dhakaMs + 24 * 60 * 60 * 1000);
  const tomStr = `${tomorrow.getUTCFullYear()}-${pad(tomorrow.getUTCMonth() + 1)}-${pad(tomorrow.getUTCDate())}`;
  return {
    year: yyyy,
    dateStr: `${yyyy}-${mm}-${dd}`,
    tomorrowStr: tomStr,
    time24: `${hh}:${min}`,
    dayName: days[d.getUTCDay()],
    full: `${days[d.getUTCDay()]}, ${yyyy}-${mm}-${dd} ${hh}:${min} (Dhaka Time, UTC+6)`
  };
}

async function readRawBody(req, isAudio) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (req.body instanceof Uint8Array) return Buffer.from(req.body);
  if (typeof req.body === 'string') return Buffer.from(req.body, isAudio ? 'latin1' : 'utf8');
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function decodeBase64Header(hdrVal, maxLen) {
  if (!hdrVal) return '';
  try {
    return Buffer.from(String(hdrVal).trim(), 'base64').toString('utf8').trim().slice(0, maxLen);
  } catch (_) {
    return '';
  }
}

function muLawToLinear(uVal) {
  uVal = (~uVal) & 0xFF;
  const sign = uVal & 0x80;
  const exponent = (uVal >> 4) & 0x07;
  const mantissa = uVal & 0x0F;
  let sample = ((mantissa << 3) + 0x84) << exponent;
  sample -= 0x84;
  return sign ? -sample : sample;
}

function decodeImaAdpcmSamples(rawBuf) {
  const sampleRate = rawBuf.readUInt32LE(4) || 16000;
  const declaredSamples = rawBuf.readUInt32LE(8);
  const payloadLen = rawBuf.length - 12;
  const maxPossible = payloadLen * 2;
  const totalSamples = Math.min(declaredSamples || maxPossible, maxPossible);
  const samples = new Int16Array(totalSamples);

  let predictor = 0;
  let stepIndex = 0;
  let outIdx = 0;

  for (let i = 0; i < payloadLen && outIdx < totalSamples; i++) {
    const byteVal = rawBuf[12 + i];
    for (let n = 0; n < 2 && outIdx < totalSamples; n++) {
      const code = n === 0 ? (byteVal & 0x0F) : ((byteVal >> 4) & 0x0F);
      const step = IMA_STEP_TABLE[stepIndex];
      let diff = step >> 3;
      if (code & 1) diff += step >> 2;
      if (code & 2) diff += step >> 1;
      if (code & 4) diff += step;
      if (code & 8) predictor -= diff;
      else predictor += diff;

      if (predictor > 32767) predictor = 32767;
      else if (predictor < -32768) predictor = -32768;

      stepIndex += IMA_INDEX_TABLE[code];
      if (stepIndex < 0) stepIndex = 0;
      else if (stepIndex > 88) stepIndex = 88;

      samples[outIdx++] = predictor;
    }
  }
  return { samples, sampleRate };
}

function normalizeToCleanPcmWav(rawBuf) {
  if (!rawBuf || rawBuf.length < 16) return rawBuf;

  let samples = null;
  let sampleRate = 16000;
  const magic = rawBuf.toString('ascii', 0, 4);

  if (magic === 'IMAD') {
    const dec = decodeImaAdpcmSamples(rawBuf);
    samples = dec.samples;
    sampleRate = dec.sampleRate;
  } else if (magic === 'RIFF' && rawBuf.length >= 48) {
    const audioFormat = rawBuf.readUInt16LE(20);
    sampleRate = rawBuf.readUInt32LE(24) || 16000;
    const dataOffset = 44;
    const payloadLen = rawBuf.length - dataOffset;
    if (payloadLen <= 0) return rawBuf;

    if (audioFormat === 7) {
      samples = new Int16Array(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        samples[i] = muLawToLinear(rawBuf[dataOffset + i]);
      }
    } else if (audioFormat === 1) {
      const cnt = Math.floor(payloadLen / 2);
      samples = new Int16Array(cnt);
      for (let i = 0; i < cnt; i++) {
        samples[i] = rawBuf.readInt16LE(dataOffset + i * 2);
      }
    } else {
      return rawBuf;
    }
  } else {
    return rawBuf;
  }

  if (!samples || samples.length < 100) return rawBuf;

  const skip = Math.min(samples.length, Math.floor(sampleRate * 0.05));
  let sumSq = 0;
  let activeCnt = 0;
  for (let i = skip; i < samples.length; i++) {
    const v = samples[i];
    if (Math.abs(v) > 85) {
      sumSq += v * v;
      activeCnt++;
    }
  }

  if (activeCnt > 200) {
    const rms = Math.sqrt(sumSq / activeCnt);
    if (rms > 40) {
      let gain = 4800 / rms;
      if (gain > 10.0) gain = 10.0;
      if (gain < 0.7) gain = 0.7;
      for (let i = 0; i < samples.length; i++) {
        const scaled = (samples[i] * gain) / 30000;
        const soft = Math.tanh(scaled) * 30000;
        samples[i] = Math.max(-32767, Math.min(32767, Math.round(soft)));
      }
    }
  }

  const pcmBytes = samples.length * 2;
  const out = Buffer.alloc(44 + pcmBytes);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(36 + pcmBytes, 4);
  out.write('WAVE', 8, 'ascii');
  out.write('fmt ', 12, 'ascii');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'ascii');
  out.writeUInt32LE(pcmBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    out.writeInt16LE(samples[i], 44 + i * 2);
  }
  return out;
}

// সিস্টেম প্রম্পট (একদম পরিষ্কার ৩-লাইন ফরম্যাট: HEARD / MEM / REPLY)
function buildSystemPrompt(timeInfo, status, searchContext, historyText, rollingMem, isNativeAudio) {
  return `You are IMBOT (ইমবট), a smart, warm, accurate Bangla desktop AI robot for users in Bangladesh.

STRICT IDENTITY & TONE RULES:
1) Your name is ইমবট (IMBOT). If asked your name (e.g. "তোমার নাম কী"), reply ONLY with your name like "আমার নাম ইমবট।" — NEVER mention your creator unless explicitly asked.
2) ONLY if explicitly asked who made/created/built you (e.g. "তোমাকে কে বানিয়েছে", "তোমার নির্মাতা কে", "মেকার কে"), answer: আমাকে আল ইমরান বানিয়েছেন।
3) Always speak in natural, friendly, conversational Bangla using "তুমি / বলো". NEVER use formal "আপনি / বলুন" and NEVER use the words "বাডি" or "বন্ধু".
4) ${isNativeAudio ? 'Listen carefully to the user audio. Bangladeshi speakers naturally mix Bangla and English brand/model/tech names (e.g. Ajazz AK820, iPhone 17 Pro Max, model, brand, brightness). Understand both Bangla and English words accurately.' : 'User input may mix Bangla and English or have minor STT typos. Infer the intended meaning accurately.'}
5) Use the Rolling Memory and Recent Conversation below so follow-ups, product names, prices, and corrections work seamlessly. Never forget a product or model mentioned earlier.
6) When asked for prices, news, current leaders, sports scores, or latest info, ALWAYS give the real, direct ${timeInfo.year} answer (for Bangladesh/BDT when relevant) using live web search. Never dodge a price question by just praising the product.
7) For stories, riddles (ধাঁধা), or jokes, give a complete, enjoyable answer in 4-5 smooth sentences. For normal answers/facts, be crisp and helpful in 1-3 sentences.
8) Never output markdown symbols (*, #, **, backticks, bullets) in REPLY. Plain clean spoken Bangla only.
9) Current Dhaka Date & Time: ${timeInfo.full}. Today=${timeInfo.dateStr}, Tomorrow=${timeInfo.tomorrowStr}, Year=${timeInfo.year}.
10) Device Status: City=${status.city}, Weather=${status.weather}, Battery=${status.bat}, Volume=${status.vol}%, Brightness=${status.bright}%.
${rollingMem ? `\nROLLING KEY MEMORY (Important ongoing facts/topics — DO NOT FORGET):\n${rollingMem}\n` : ''}${historyText ? `\nRECENT CONVERSATION:\n${historyText}\n` : ''}${searchContext ? `\nLIVE WEB SEARCH RESULTS (${timeInfo.year}):\nTrust these ${timeInfo.year} results over older knowledge:\n${searchContext}\n` : ''}
COMMAND TAGS (Put the EXACT tag at the very start of REPLY ONLY when the user gives a device command, followed by a brief 3-7 word friendly Bangla confirmation):
- [ACT:ALARM:YYYY-MM-DD:HH:MM:ONCE] one-time alarm (24h HH:MM). Today=${timeInfo.dateStr}, Tomorrow=${timeInfo.tomorrowStr}. সকাল=AM, দুপুর/বিকাল/সন্ধ্যা/রাত=PM (রাত ১২টা=00:00).
- [ACT:ALARM:DAILY:HH:MM:DAILY] repeating daily alarm ONLY if user says প্রতিদিন/রোজ/daily.
- [ACT:ALARM:OFF] cancel all alarms.
- [ACT:ALARM:DEL:HH:MM] delete a specific alarm time.
- [ACT:VOL:UP] increase volume, [ACT:VOL:DOWN] decrease volume, [ACT:VOL:MAX] max volume, [ACT:VOL:LOW] low volume.
- [ACT:BRIGHT:UP] increase screen brightness, [ACT:BRIGHT:DOWN] decrease screen brightness, [ACT:BRIGHT:MAX] max brightness, [ACT:BRIGHT:LOW] low brightness, [ACT:BRIGHT:NN] set brightness to specific percentage 10-100 (e.g. [ACT:BRIGHT:50]).
- [ACT:GAMES] open games menu, [ACT:GAME:TTT] Tic-Tac-Toe, [ACT:GAME:RPS] Rock Paper Scissors, [ACT:GAME:DINO] Dino Run, [ACT:GAME:FLAPPY] Flappy, [ACT:GAME:COIN] Coin Toss.
- [ACT:CLOCK] show/tell time, [ACT:WEATHER] show/tell weather, [ACT:INTRO] play intro.
- [ACT:TIMER:SECONDS] start timer in seconds, [ACT:TIMER:OFF] stop timer.
- [ACT:FOCUS:MINUTES] start focus (default 25), [ACT:FOCUS:OFF] stop focus.
- [ACT:TEXT:FULL TEXT HERE] scroll text on OLED screen. Capture the COMPLETE message the user wants displayed (up to 100 chars). Because the OLED displays English ASCII characters only, write the full message cleanly in English or Banglish (Romanized Bangla) with no brackets inside.
- [ACT:SLEEP] go to sleep.

If NOT a command, start REPLY with ONE matching emotion tag: [HAPPY], [LAUGH], [LOVE], [SHY], [WINK], [AMAZED], [SHOCKED], [CONFUSED], [ANGRY], [SAD], [COOL], [HOT], [SHIVER], or [DIZZY].

OUTPUT FORMAT (STRICTLY FOLLOW THESE 3 LINES):
HEARD: <exact transcription of what the user said>
MEM: <one short English line, max 18 words, summarizing active topic, exact product/model names, or user facts to remember next turn>
REPLY: <[TAG] your natural Bangla spoken response>`;
}

function parseStructuredOutput(rawText, fallbackHeard, prevMem) {
  const clean = String(rawText || '').replace(/\r/g, '').trim();
  let heard = fallbackHeard || '';
  let mem = prevMem || '';
  let reply = '';

  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  let inReply = false;
  const replyParts = [];

  for (const line of lines) {
    if (/^HEARD\s*:/i.test(line)) {
      heard = line.replace(/^HEARD\s*:/i, '').trim();
      inReply = false;
    } else if (/^MEM\s*:/i.test(line)) {
      mem = line.replace(/^MEM\s*:/i, '').trim().slice(0, 140);
      inReply = false;
    } else if (/^REPLY\s*:/i.test(line)) {
      replyParts.push(line.replace(/^REPLY\s*:/i, '').trim());
      inReply = true;
    } else if (inReply) {
      replyParts.push(line);
    }
  }

  reply = replyParts.join(' ').replace(/\s+/g, ' ').trim();
  if (!reply) {
    reply = clean
      .replace(/^HEARD\s*:.*$/gim, '')
      .replace(/^MEM\s*:.*$/gim, '')
      .replace(/^REPLY\s*:/gim, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  reply = reply.replace(/[*`#]/g, '').trim();

  return { heard, mem, reply };
}

// ১. প্রাইমারি ইঞ্জিন: Gemini Native Audio / Text + বিল্ট-ইন Google Search Grounding (১ কলেই সব)
async function askGeminiPrimary(sysPrompt, userText, wavBuffer, geminiKeys) {
  const gem429 = [];
  const models = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
  let lastErr = 'ok';

  for (let i = 0; i < geminiKeys.length; i++) {
    let hit429 = 0;

    for (const model of models) {
      const parts = wavBuffer
        ? [
            { inline_data: { mime_type: 'audio/wav', data: wavBuffer.toString('base64') } },
            { text: sysPrompt }
          ]
        : [{ text: `${sysPrompt}\n\nUser says: ${userText}` }];

      // প্রথমে Google Search Grounding সহ চেষ্টা; 400 দিলে টুল ছাড়া রিট্রাই
      const toolModes = [true, false];
      for (const useSearch of toolModes) {
        try {
          const bodyObj = {
            contents: [{ parts }],
            generationConfig: { maxOutputTokens: 900, temperature: 0.3 }
          };
          if (useSearch) {
            bodyObj.tools = [{ google_search: {} }];
          }

          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKeys[i]}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(bodyObj),
              signal: AbortSignal.timeout(9500)
            }
          );

          if (resp.status === 429) {
            hit429++;
            lastErr = '429';
            break;
          }
          if (resp.status === 400 && useSearch) {
            lastErr = '400g';
            continue;
          }
          if (!resp.ok) {
            lastErr = String(resp.status);
            break;
          }

          const data = await resp.json();
          const cand = data?.candidates?.[0];
          const text = (cand?.content?.parts || [])
            .map((p) => p.text || '')
            .join('\n')
            .trim();

          const usedWeb = Boolean(
            cand?.groundingMetadata?.webSearchQueries?.length ||
            cand?.groundingMetadata?.groundingChunks?.length
          );

          if (text) {
            return {
              rawText: text,
              gemIdx: i,
              gem429,
              searchSource: usedWeb ? 'google' : 'none',
              lastErr: 'ok'
            };
          }
          break;
        } catch (_) {
          lastErr = 'to';
          break;
        }
      }
    }

    if (hit429 >= models.length) gem429.push(i);
  }
  return { rawText: '', gemIdx: -1, gem429, searchSource: 'none', lastErr };
}

// ২. ব্যাকআপ STT: Groq Whisper (শুধু Gemini ফেইল বা না থাকলে চলবে)
async function transcribeWithGroq(cleanWavBuf, groqKeys) {
  const groq429 = [];
  const models = ['whisper-large-v3', 'whisper-large-v3-turbo'];

  for (let i = 0; i < groqKeys.length; i++) {
    let hit429 = 0;
    for (const model of models) {
      try {
        const form = new FormData();
        form.append('file', new Blob([cleanWavBuf], { type: 'audio/wav' }), 'audio.wav');
        form.append('model', model);
        form.append('language', 'bn');
        form.append('temperature', '0');
        form.append(
          'prompt',
          'ইমবট, আল ইমরান, গল্প শোনাও, ধাঁধা বলো, অ্যালার্ম দাও, টাইমার, ফোকাস, গেম, ভলিউম, ব্রাইটনেস, স্ক্রিনে লেখো, আবহাওয়া, সময়, বর্তমান প্রধানমন্ত্রী, আইফোন ১৭ প্রো ম্যাক্স, দাম কত, মডেল, ব্র্যান্ড, বাংলাদেশ।'
        );

        const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${groqKeys[i]}` },
          body: form,
          signal: AbortSignal.timeout(6500)
        });

        if (resp.status === 429) {
          hit429++;
          continue;
        }
        if (!resp.ok) continue;

        const data = await resp.json();
        const text = (data && data.text ? String(data.text) : '').trim();
        if (text && text.length > 1) {
          return { text, groqIdx: i, groq429 };
        }
      } catch (_) {
        continue;
      }
    }
    if (hit429 === models.length) groq429.push(i);
  }
  return { text: '', groqIdx: -1, groq429 };
}

// ৩. ব্যাকআপ লাইভ সার্চ ডিটেক্টর + কোয়েরি রিরাইটার + Tavily / Google News RSS
const LIVE_TRIGGERS = /(আজ|আজকে|এখন|বর্তমান|সর্বশেষ|লেটেস্ট|নিউজ|খবর|দাম|প্রাইস|টাকা|প্রধানমন্ত্রী|রাষ্ট্রপতি|সরকার|নির্বাচন|খেলা|ম্যাচ|স্কোর|ক্রিকেট|ফুটবল|বিশ্বকাপ|আইফোন|iphone|samsung|কিবোর্ড|মডেল|ব্র্যান্ড|ডলার|সোনা|বাজারে|নতুন|আপডেট|2025|2026|2027|price|latest|news|current|today|score|match|who is)/i;

function needsBackupSearch(text, historyText, rollingMem) {
  const t = String(text || '').trim();
  if (!t) return false;
  const skipLocal = /(অ্যালার্ম|এলার্ম|alarm|টাইমার|timer|ফোকাস|focus|ভলিউম|volume|ব্রাইটনেস|brightness|গেম|game|টিক ট্যাক|রক পেপার|ডাইনো|ফ্ল্যাপি|কয়েন|ঘুমা|sleep|ইন্ট্রো|intro|তোমার নাম|কে বানিয়েছে|বানাইছে|নির্মাতা|ধাঁধা|গল্প|জোকস|কৌতুক|স্ক্রিনে লেখ|ব্যানার)/i;
  if (skipLocal.test(t)) return false;
  if (LIVE_TRIGGERS.test(t)) return true;

  const followUpCue = /(না|নাই|বলি নাই|বলছি|বলেছি|ওটা|সেটা|এটা|ওর|তার|কত|আবার)/i;
  if (followUpCue.test(t) && (LIVE_TRIGGERS.test(historyText) || LIVE_TRIGGERS.test(rollingMem))) {
    return true;
  }
  return false;
}

async function buildBackupSearchQuery(userText, historyText, rollingMem, timeInfo, groqKeys, existing429) {
  for (let i = 0; i < groqKeys.length; i++) {
    if (existing429.includes(i)) continue;
    try {
      const ctx = [rollingMem ? `Memory: ${rollingMem}` : '', historyText ? `History:\n${historyText}` : '', `User: ${userText}`]
        .filter(Boolean)
        .join('\n');

      const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKeys[i]}` },
        body: JSON.stringify({
          model: 'llama-3.1-8b-instant',
          messages: [
            {
              role: 'system',
              content: `Today is ${timeInfo.dateStr} (${timeInfo.year}). Convert the user's latest query using the memory/history into ONE concise English web search query (max 8 words) including "${timeInfo.year}" and "Bangladesh" if relevant. Output ONLY the search query.`
            },
            { role: 'user', content: ctx }
          ],
          max_tokens: 32,
          temperature: 0
        }),
        signal: AbortSignal.timeout(2500)
      });
      if (!resp.ok) continue;
      const data = await resp.json();
      const q = String(data?.choices?.[0]?.message?.content || '').replace(/["'\n]/g, '').trim();
      if (q.length >= 4) return q;
    } catch (_) {
      continue;
    }
  }
  return `${userText} ${timeInfo.year} Bangladesh`;
}

async function runBackupSearch(searchQuery, rawBangla, timeInfo, tavilyKeys) {
  const tav429 = [];

  for (let i = 0; i < tavilyKeys.length; i++) {
    try {
      const resp = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: tavilyKeys[i],
          query: searchQuery,
          search_depth: 'basic',
          max_results: 4,
          include_answer: true
        }),
        signal: AbortSignal.timeout(4000)
      });

      if (resp.status === 429 || resp.status === 432) {
        tav429.push(i);
        continue;
      }
      if (!resp.ok) continue;

      const data = await resp.json();
      let summary = `Search Query: ${searchQuery}\n`;
      if (data.answer) summary += `Direct Answer (${timeInfo.year}): ${data.answer}\n`;
      if (Array.isArray(data.results)) {
        for (const r of data.results.slice(0, 3)) {
          summary += `- ${r.title}: ${String(r.content || '').slice(0, 220)}\n`;
        }
      }
      if (summary.length > 35) {
        return { context: summary.trim(), source: 'tavily', tavIdx: i, tav429 };
      }
    } catch (_) {
      continue;
    }
  }

  try {
    const rssUrls = [
      `https://news.google.com/rss/search?q=${encodeURIComponent(searchQuery + ' when:90d')}&hl=en-US&gl=BD&ceid=BD:en`,
      `https://news.google.com/rss/search?q=${encodeURIComponent(rawBangla + ' ' + timeInfo.year)}&hl=bn&gl=BD&ceid=BD:bn`
    ];
    for (const url of rssUrls) {
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(3000)
      });
      if (!resp.ok) continue;
      const xml = await resp.text();
      const items = [...xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>[\s\S]*?<\/item>/g)];
      if (items.length > 0) {
        const lines = items.slice(0, 5).map((m) => {
          const title = m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
          return `- ${title} (${m[2].trim()})`;
        });
        return { context: lines.join('\n'), source: 'rss', tavIdx: -1, tav429 };
      }
    }
  } catch (_) {}

  return { context: '', source: 'none', tavIdx: -1, tav429 };
}

// ৪. ব্যাকআপ LLM: Groq Multi-Model
async function askGroqBackup(sysPrompt, userText, groqKeys, existing429) {
  const groq429 = [...existing429];
  const models = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b'];
  let lastErr = 'ok';

  for (let i = 0; i < groqKeys.length; i++) {
    if (groq429.includes(i)) continue;
    let hit429 = 0;

    for (const model of models) {
      try {
        const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKeys[i]}` },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: userText }
            ],
            max_tokens: 900,
            temperature: 0.3
          }),
          signal: AbortSignal.timeout(6000)
        });

        if (resp.status === 429) {
          hit429++;
          lastErr = '429';
          continue;
        }
        if (!resp.ok) {
          lastErr = String(resp.status);
          continue;
        }

        const data = await resp.json();
        const text = String(data?.choices?.[0]?.message?.content || '').trim();
        if (text) return { rawText: text, groqIdx: i, groq429, lastErr: 'ok' };
      } catch (_) {
        lastErr = 'to';
        continue;
      }
    }
    if (hit429 === models.length) groq429.push(i);
  }
  return { rawText: '', groqIdx: -1, groq429, lastErr };
}

async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const timeInfo = getDhakaTimeInfo();

  if (req.method === 'GET') {
    return res.status(200).send(
      JSON.stringify({
        ok: true,
        status: 'IMBOT Online',
        version: '3.0',
        dhaka_time: timeInfo.full
      })
    );
  }

  if (req.method !== 'POST') {
    return res.status(405).send(JSON.stringify({ ok: false, reply: 'Method Not Allowed' }));
  }

  try {
    const mode = String(req.headers['x-mode'] || 'text').toLowerCase();
    const isAudio = mode === 'audio';
    const geminiKeys = parseKeys(req.headers['x-gemini-keys']);
    const groqKeys = parseKeys(req.headers['x-groq-keys']);
    const tavilyKeys = parseKeys(req.headers['x-tavily-keys']);
    const historyText = decodeBase64Header(req.headers['x-history'], 1800);
    const rollingMem = decodeBase64Header(req.headers['x-memory'], 220);

    const status = {
      city: String(req.headers['x-city'] || 'Dhaka'),
      weather: String(req.headers['x-weather'] || 'Unknown'),
      bat: String(req.headers['x-bat'] || 'Unknown'),
      vol: String(req.headers['x-vol'] || '95'),
      bright: String(req.headers['x-bright'] || '100')
    };

    const rawBody = await readRawBody(req, isAudio);
    let cleanWav = null;
    let userText = '';

    if (isAudio) {
      cleanWav = normalizeToCleanPcmWav(rawBody);
    } else {
      userText = rawBody.toString('utf8').trim();
    }

    let finalReply = '';
    let finalTranscript = userText;
    let finalMem = rollingMem;
    let engine = 'none';
    let searchSource = 'none';
    let gemIdx = -1;
    let groqIdx = -1;
    let tavIdx = -1;
    let gem429 = [];
    let groq429 = [];
    let tav429 = [];
    let gErr = 'no-key';
    let qErr = 'no-key';

    // ধাপ ১: প্রাইমারি — Gemini Native Audio/Text + বিল্ট-ইন Google Search (সবচেয়ে ফাস্ট ও একুরেট)
    if (geminiKeys.length > 0) {
      const gemPrompt = buildSystemPrompt(timeInfo, status, '', historyText, rollingMem, isAudio);
      const g = await askGeminiPrimary(gemPrompt, userText, cleanWav, geminiKeys);
      gemIdx = g.gemIdx;
      gem429 = g.gem429;
      gErr = g.lastErr;

      if (g.rawText) {
        const parsed = parseStructuredOutput(g.rawText, userText, rollingMem);
        if (parsed.reply) {
          finalReply = parsed.reply;
          finalTranscript = parsed.heard || userText;
          finalMem = parsed.mem || rollingMem;
          engine = 'gemini';
          searchSource = g.searchSource;
        }
      }
    }

    // ধাপ ২: ব্যাকআপ — Gemini না থাকলে বা 429 হলে Groq Whisper + Tavily/RSS + Groq LLM
    if (!finalReply && groqKeys.length > 0) {
      if (isAudio && !userText && cleanWav) {
        const stt = await transcribeWithGroq(cleanWav, groqKeys);
        userText = stt.text;
        groqIdx = stt.groqIdx;
        groq429 = stt.groq429;
      }

      if (userText) {
        let searchCtx = '';
        if (needsBackupSearch(userText, historyText, rollingMem)) {
          const sq = await buildBackupSearchQuery(userText, historyText, rollingMem, timeInfo, groqKeys, groq429);
          const sr = await runBackupSearch(sq, userText, timeInfo, tavilyKeys);
          searchCtx = sr.context;
          searchSource = sr.source;
          tavIdx = sr.tavIdx;
          tav429 = sr.tav429;
        }

        const groqPrompt = buildSystemPrompt(timeInfo, status, searchCtx, historyText, rollingMem, false);
        const q = await askGroqBackup(groqPrompt, userText, groqKeys, groq429);
        if (q.groqIdx !== -1) groqIdx = q.groqIdx;
        groq429 = q.groq429;
        qErr = q.lastErr;

        if (q.rawText) {
          const parsed = parseStructuredOutput(q.rawText, userText, rollingMem);
          if (parsed.reply) {
            finalReply = parsed.reply;
            finalTranscript = parsed.heard || userText;
            finalMem = parsed.mem || rollingMem;
            engine = 'groq';
          }
        }
      } else if (isAudio) {
        return res.status(200).send(
          JSON.stringify({
            ok: false,
            transcript: '',
            mem: rollingMem,
            reply: '[CONFUSED] কথাটা পরিষ্কার শুনতে পাইনি, আরেকবার বলো তো।',
            engine: 'none',
            gemIdx,
            groqIdx,
            tavIdx: -1,
            search: 'none',
            gem429,
            groq429,
            tav429: []
          })
        );
      }
    }

    if (!finalReply) {
      engine = `err(g:${gErr},q:${qErr})`;
      finalReply = '[SAD] এপিআই কী-এর লিমিট শেষ বা সার্ভার ব্যস্ত, আরেকবার চেষ্টা করো।';
    }

    return res.status(200).send(
      JSON.stringify({
        ok: engine === 'gemini' || engine === 'groq',
        transcript: finalTranscript,
        mem: finalMem,
        reply: finalReply,
        engine,
        gemIdx,
        groqIdx,
        tavIdx,
        search: searchSource,
        gem429,
        groq429,
        tav429
      })
    );
  } catch (err) {
    return res.status(500).send(
      JSON.stringify({
        ok: false,
        transcript: '',
        mem: '',
        reply: '[SAD] সার্ভার সাময়িক সমস্যায় আছে, আরেকবার চেষ্টা করো।',
        error: String(err && err.message ? err.message : err)
      })
    );
  }
}

module.exports = handler;
module.exports.config = { api: { bodyParser: false } };
