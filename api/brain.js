// IMBOT Cloud Engine v3.6.2 — Verified Part 1: Fast Zero-Lag + Space-Proof Live Search + No Fake Mic-Error + Flip Clock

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
  const h24 = d.getUTCHours();
  const minNum = d.getUTCMinutes();
  const hh = pad(h24);
  const min = pad(minNum);

  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  let bnPeriod = 'রাত';
  if (h24 >= 5 && h24 < 12) bnPeriod = 'সকাল';
  else if (h24 >= 12 && h24 < 15) bnPeriod = 'দুপুর';
  else if (h24 >= 15 && h24 < 18) bnPeriod = 'বিকাল';
  else if (h24 >= 18 && h24 < 20) bnPeriod = 'সন্ধ্যা';

  const time12En = `${pad(h12)}:${min} ${ampm}`;
  const time12Bn = minNum === 0 ? `${bnPeriod} ${h12}টা` : `${bnPeriod} ${h12}টা ${minNum} মিনিট`;

  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const tomorrow = new Date(dhakaMs + 24 * 60 * 60 * 1000);
  const tomStr = `${tomorrow.getUTCFullYear()}-${pad(tomorrow.getUTCMonth() + 1)}-${pad(tomorrow.getUTCDate())}`;
  return {
    year: yyyy,
    dateStr: `${yyyy}-${mm}-${dd}`,
    tomorrowStr: tomStr,
    time24: `${hh}:${min}`,
    time12En,
    time12Bn,
    dayName: days[d.getUTCDay()],
    full: `${days[d.getUTCDay()]}, ${yyyy}-${mm}-${dd} | 12h Time: ${time12En} (${time12Bn}) [Dhaka, UTC+6]`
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

function buildSystemPrompt(timeInfo, status, searchContext, historyText, rollingMem, isNativeAudio) {
  return `You are IMBOT (ইমবট), a smart, warm, accurate Bangla desktop AI robot for users in Bangladesh.

STRICT IDENTITY & TONE RULES:
1) Your name is ইমবট (IMBOT). If asked your name ("তোমার নাম কী"), reply ONLY with your name like "আমার নাম ইমবট।" — NEVER mention your creator unless explicitly asked.
2) ONLY if explicitly asked who made/created/built you ("তোমাকে কে বানিয়েছে", "তোমার নির্মাতা কে", "মেকার কে"), answer: আমাকে আল ইমরান বানিয়েছেন।
3) Always speak in natural, friendly, conversational Bangla using "তুমি / বলো". NEVER use formal "আপনি / বলুন" and NEVER use the words "বাডি" or "বন্ধু".
4) ${isNativeAudio ? 'Listen carefully to the user audio. Bangladeshi speakers mix Bangla and English words (e.g. Flip Clock / ফ্লিপ ক্লক / ডেস্ক ক্লক, Tic-Tac-Toe / টিকট্যাকটো / টিকটক টো, OLED banner, Ajazz AK820, iPhone 17 Pro Max, brightness, reminder, focus mode, good night). Understand both accurately.' : 'User input may have minor STT typos (e.g. "ওলেট বানা" = "OLED ব্যানারে", "ফিলিপ ক্লক" = "ফ্লিপ ক্লক", "টিকটক টক খেলি" = "টিকট্যাকটো খেলি"). Infer the true intended meaning accurately.'}
5) TIME FORMAT RULE: ALWAYS speak time in 12-hour Bangla format like "${timeInfo.time12Bn}" (সকাল/দুপুর/বিকাল/সন্ধ্যা/রাত ১টা থেকে ১২টা). NEVER use 24-hour format like ২২টা or ২৩টা in spoken Bangla!
6) Use Rolling Memory and Recent Conversation below so follow-ups, product names, prices, and corrections work seamlessly.
7) CRITICAL LIVE FACT RULE (${timeInfo.dateStr}): Today is ${timeInfo.dateStr}. Your training memory is OUTDATED for ${timeInfo.year} politics, leaders, news, and prices! Whenever the user asks about ANY current officeholder (Prime Minister / প্রধানমন্ত্রী, President / রাষ্ট্রপতি, ministers, government), latest news, currency/dollar/taka exchange rates, gold prices, product prices in BDT, sports scores, or events in ${timeInfo.year}, you MUST invoke Google Search or trust ONLY the LIVE WEB SEARCH RESULTS provided below — NEVER answer from old 2024/2025 training memory!
8) ADAPTIVE LENGTH RULE:
   - For normal questions, daily chat, facts, prices, news, or device commands: keep REPLY crisp and fast in 1-2 short natural Bangla sentences.
   - For stories (গল্প), poems (কবিতা), riddles (ধাঁধা), jokes, or detailed explanations (বিস্তারিত বলো): NEVER cut them off! Give a complete, smooth, well-finished Bangla response (4-8 concise sentences for stories/explanations, or a complete short poem with a proper ending).
9) Never output markdown symbols (*, #, **, backticks, bullets) in REPLY. Plain clean spoken Bangla only.
10) Current Dhaka Date & Time: ${timeInfo.full}. Today=${timeInfo.dateStr}, Tomorrow=${timeInfo.tomorrowStr}, Year=${timeInfo.year}.
11) Device Status: City=${status.city}, Weather=${status.weather}, Battery=${status.bat}, Volume=${status.vol}%, Brightness=${status.bright}%.
${rollingMem ? `\nROLLING KEY MEMORY (DO NOT FORGET):\n${rollingMem}\n` : ''}${historyText ? `\nRECENT CONVERSATION:\n${historyText}\n` : ''}${searchContext ? `\nLIVE WEB SEARCH RESULTS (${timeInfo.dateStr} — TRUST THESE OVER TRAINING MEMORY):\n${searchContext}\n` : ''}
COMMAND TAGS — Put the EXACT tag at the very start of REPLY ONLY when the user genuinely wants that device action (followed by a brief 3-7 word friendly Bangla confirmation). NEVER emit a command tag when the user is just asking a general question or chatting about a topic:
- [ACT:ALARM:YYYY-MM-DD:HH:MM:ONCE] one-time alarm (24h HH:MM inside tag only). Today=${timeInfo.dateStr}, Tomorrow=${timeInfo.tomorrowStr}. সকাল=AM, দুপুর/বিকাল/সন্ধ্যা/রাত=PM (রাত ১২টা=00:00).
- [ACT:ALARM:DAILY:HH:MM:DAILY] repeating daily alarm ONLY if user says প্রতিদিন/রোজ/daily.
- [ACT:ALARM:OFF] cancel all alarms.
- [ACT:ALARM:DEL:HH:MM] delete a specific alarm time.
- [ACT:REM:YYYY-MM-DD:HH:MM:SHORT TEXT] one-time reminder (24h HH:MM inside tag; SHORT TEXT in clean Banglish/English max 30 chars, e.g. [ACT:REM:${timeInfo.dateStr}:21:00:Oshudh khaoa] রাত ৯টায় ওষুধ খাওয়ার রিমাইন্ডার সেট করেছি।).
- [ACT:REM:DAILY:HH:MM:SHORT TEXT] repeating daily reminder ONLY if user says প্রতিদিন/রোজ/daily.
- [ACT:REM:OFF] clear all reminders.
- [ACT:VOL:UP] / [ACT:VOL:DOWN] / [ACT:VOL:MAX] / [ACT:VOL:LOW] volume control.
- [ACT:BRIGHT:UP] / [ACT:BRIGHT:DOWN] / [ACT:BRIGHT:MAX] / [ACT:BRIGHT:LOW] / [ACT:BRIGHT:NN] screen brightness (10-100).
- [ACT:GAMES] open games hub ONLY when user asks to open games menu or play a game without naming which one.
- [ACT:GAME:TTT] play/start Tic-Tac-Toe (টিকট্যাকটো / টিক ট্যাক টো / টিকটক টো / টিকটক টক / কাটাকুটি খেলা).
- [ACT:GAME:RPS] play/start Rock Paper Scissors (রক পেপার সিজার / পাথর কাগজ কাঁচি).
- [ACT:GAME:DINO] play/start Dino Run (ডাইনো গেম / ডাইনোসর গেম).
- [ACT:GAME:FLAPPY] play/start Flappy Bird (ফ্ল্যাপি / ফ্ল্যাপি বার্ড গেম).
- [ACT:GAME:COIN] flip/toss a coin (কয়েন টস / টস করো / হেড না টেইল).
- [ACT:FLIPCLOCK] open/show Flip Clock or Desk Clock mode (ফ্লিপ ক্লক / ডেস্ক ক্লক চালু করো / ওপেন করো / দেখাও). Reply briefly like "[ACT:FLIPCLOCK] ফ্লিপ ক্লক চালু করছি।".
- [ACT:CLOCK] show/tell current time (in 12h Bangla format "${timeInfo.time12Bn}"), [ACT:WEATHER] show/tell weather, [ACT:INTRO] play intro.
- [ACT:TIMER:SECONDS] start countdown timer in SECONDS (e.g. 1 min = [ACT:TIMER:60], 2 min = [ACT:TIMER:120]), [ACT:TIMER:OFF] stop timer.
- [ACT:FOCUS:MINUTES] start custom focus mode in MINUTES ONLY — NEVER convert minutes to seconds! (e.g. 1 min = [ACT:FOCUS:1], 5 min = [ACT:FOCUS:5], 25 min = [ACT:FOCUS:25], 1 hour = [ACT:FOCUS:60]; default 25 if unspecified), [ACT:FOCUS:OFF] stop focus mode.
- [ACT:TEXT:BANGLISH OR ENGLISH TEXT] scroll text on OLED screen/banner. CRITICAL: If the user asks to write Bangla words on screen/banner, ALWAYS transliterate into clean readable Banglish like [ACT:TEXT:Tumi kemon acho] or [ACT:TEXT:Shubho Jonmodin]. Max 100 ASCII chars, no brackets inside.
- [ACT:SLEEP] go to sleep immediately (ALWAYS emit this tag when user says গুড নাইট / শুভ রাত্রি / ঘুমাও / ঘুমিয়ে যাও / good night / go to sleep; reply briefly like "[ACT:SLEEP] শুভ রাত্রি, আমি এখন ঘুমিয়ে পড়ছি।").

If NOT a command, start REPLY with ONE matching emotion tag: [HAPPY], [LAUGH], [LOVE], [SHY], [WINK], [AMAZED], [SHOCKED], [CONFUSED], [ANGRY], [SAD], [COOL], [HOT], [SHIVER], or [DIZZY].

OUTPUT FORMAT (STRICTLY FOLLOW THESE 3 LINES):
HEARD: <exact transcription of what the user said>
MEM: <one short English line, max 18 words, summarizing active topic, exact product/model names, or user facts>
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

function bnToEnDigits(str) {
  const bn = '০১২৩৪৫৬৭৮৯';
  return String(str || '').replace(/[০-৯]/g, (d) => String(bn.indexOf(d)));
}

const NUM_WORD_PAT = '(\\d+(?:\\.\\d+)?|পঁয়তাল্লিশ|পঁয়তাল্লিশ|পনেরো|পনের|পঁচিশ|পচিশ|চল্লিশ|পঞ্চাশ|তিরিশ|ত্রিশ|অর্ধেক|আড়াই|আড়াই|কুড়ি|কুড়ি|নব্বই|বারো|বার|আধা|দেড়|দেড়|এক|দুই|দু|তিন|চার|পাঁচ|ছয়|ছয়|সাত|আট|নয়|নয়|দশ|বিশ|ষাট|half|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty|sixty|ninety)';

function parseNumberWordOrDigit(tok) {
  const t = bnToEnDigits(String(tok || '').trim().toLowerCase());
  const num = parseFloat(t);
  if (!Number.isNaN(num)) return num;
  const map = {
    'আধা': 0.5, 'অর্ধেক': 0.5, 'half': 0.5,
    'দেড়': 1.5, 'দেড়': 1.5,
    'আড়াই': 2.5, 'আড়াই': 2.5,
    'এক': 1, 'one': 1, 'a': 1,
    'দুই': 2, 'দু': 2, 'two': 2,
    'তিন': 3, 'three': 3,
    'চার': 4, 'four': 4,
    'পাঁচ': 5, 'five': 5,
    'ছয়': 6, 'ছয়': 6, 'six': 6,
    'সাত': 7, 'seven': 7,
    'আট': 8, 'eight': 8,
    'নয়': 9, 'নয়': 9, 'nine': 9,
    'দশ': 10, 'ten': 10,
    'বারো': 12, 'বার': 12, 'twelve': 12,
    'পনেরো': 15, 'পনের': 15, 'fifteen': 15,
    'বিশ': 20, 'কুড়ি': 20, 'কুড়ি': 20, 'twenty': 20,
    'পঁচিশ': 25, 'পচিশ': 25,
    'ত্রিশ': 30, 'তিরিশ': 30, 'thirty': 30,
    'চল্লিশ': 40, 'forty': 40,
    'পঁয়তাল্লিশ': 45, 'পঁয়তাল্লিশ': 45,
    'পঞ্চাশ': 50, 'fifty': 50,
    'ষাট': 60, 'sixty': 60,
    'নব্বই': 90, 'ninety': 90
  };
  return Object.prototype.hasOwnProperty.call(map, t) ? map[t] : null;
}

function fixFocusDurationGuard(reply, heardText) {
  if (!/\[ACT:FOCUS:\d+\]/.test(String(reply || ''))) return reply;
  const src = bnToEnDigits(String(heardText || '')).toLowerCase();
  if (!src) return reply;

  const hrMatch  = src.match(new RegExp(`${NUM_WORD_PAT}\\s*(?:ঘণ্টা|ঘণ্টার|ঘন্টা|ঘন্টার|hour|hours|hr|hrs)`));
  const minMatch = src.match(new RegExp(`${NUM_WORD_PAT}\\s*(?:মিনিট|মিনিটের|min|mins|minute|minutes)`));

  let totalMin = 0;
  let found = false;
  if (hrMatch) {
    const hVal = parseNumberWordOrDigit(hrMatch[1]);
    if (hVal !== null) { totalMin += hVal * 60; found = true; }
  }
  if (minMatch) {
    const mVal = parseNumberWordOrDigit(minMatch[1]);
    if (mVal !== null) { totalMin += mVal; found = true; }
  }

  if (found && totalMin > 0) {
    const exactMin = Math.max(1, Math.min(180, Math.round(totalMin)));
    return reply.replace(/\[ACT:FOCUS:\d+\]/, `[ACT:FOCUS:${exactMin}]`);
  }
  return reply;
}

function fixTimerDurationGuard(reply, heardText) {
  if (!/\[ACT:TIMER:\d+\]/.test(String(reply || ''))) return reply;
  const src = bnToEnDigits(String(heardText || '')).toLowerCase();
  if (!src) return reply;

  const hrMatch  = src.match(new RegExp(`${NUM_WORD_PAT}\\s*(?:ঘণ্টা|ঘণ্টার|ঘন্টা|ঘন্টার|hour|hours|hr|hrs)`));
  const minMatch = src.match(new RegExp(`${NUM_WORD_PAT}\\s*(?:মিনিট|মিনিটের|min|mins|minute|minutes)`));
  const secMatch = src.match(new RegExp(`${NUM_WORD_PAT}\\s*(?:সেকেন্ড|সেকেন্ডের|sec|secs|second|seconds)`));

  let totalSec = 0;
  let found = false;
  if (hrMatch) {
    const hVal = parseNumberWordOrDigit(hrMatch[1]);
    if (hVal !== null) { totalSec += hVal * 3600; found = true; }
  }
  if (minMatch) {
    const mVal = parseNumberWordOrDigit(minMatch[1]);
    if (mVal !== null) { totalSec += mVal * 60; found = true; }
  }
  if (secMatch) {
    const sVal = parseNumberWordOrDigit(secMatch[1]);
    if (sVal !== null) { totalSec += sVal; found = true; }
  }

  if (found && totalSec > 0) {
    const exactSec = Math.max(1, Math.min(7200, Math.round(totalSec)));
    return reply.replace(/\[ACT:TIMER:\d+\]/, `[ACT:TIMER:${exactSec}]`);
  }
  return reply;
}

function fixDailyReminderGuard(reply, heardText) {
  const r = String(reply || '');
  const h = String(heardText || '');
  if (!r.includes('[ACT:REM:')) return r;
  if (/(প্রতিদিন|রোজ|ডেইলি|daily|every\s*day)/i.test(h)) {
    return r.replace(/\[ACT:REM:\d{4}-\d{2}-\d{2}:(\d{1,2}:\d{2}:[^\]]+)\]/, '[ACT:REM:DAILY:$1]');
  }
  return r;
}

function fixGoodNightGuard(reply, heardText) {
  const r = String(reply || '').trim();
  const h = String(heardText || '').trim();
  if (!h || r.includes('[ACT:')) return r;
  const exclude = /(ব্যানার|স্ক্রিনে|লেখ|লিখ|গল্প|মেসেজ|কেন|আসে\s*না|হয়\s*না|হয়\s*না|গান|কবিতা|অ্যালার্ম|এলার্ম|রিমাইন্ডার)/i;
  if (exclude.test(h)) return r;

  if (/(গুড\s*নাইট|শুভ\s*রাত্রি|good\s*night|ঘুমিয়ে\s*যাও|ঘুমিয়ে\s*যাও|ঘুমায়\s*যাও|ঘুমায়\s*যাও|ঘুমিয়ে\s*পড়|ঘুমিয়ে\s*পড়|ঘুমাও|go\s*to\s*sleep)/i.test(h)) {
    const cleanText = r.replace(/^\[[A-Z_]+\]\s*/i, '').trim() || 'শুভ রাত্রি, আমি এখন ঘুমিয়ে পড়ছি।';
    return `[ACT:SLEEP] ${cleanText}`;
  }
  return r;
}

function fixFlipClockGuard(reply, heardText) {
  const r = String(reply || '').trim();
  const h = String(heardText || '').trim();
  if (!h) return r;
  const exclude = /(কী|কি|কেন|কত|দাম|ব্যানার|স্ক্রিনে\s*লেখ|গল্প|ভিডিও|ছবি|কিনব|কোথায়|কোথায়|বন্ধ|অফ|close|stop|off)/i;
  if (exclude.test(h)) return r;

  if (/(ফ্লিপ\s*ক্লক|ফিলিপ\s*ক্লক|ডেস্ক\s*ক্লক|ডেক্স\s*ক্লক|flip\s*clock|desk\s*clock)/i.test(h)) {
    if (!r.includes('[ACT:') || r.startsWith('[ACT:CLOCK]')) {
      return '[ACT:FLIPCLOCK] ফ্লিপ ক্লক চালু করছি।';
    }
  }
  return r;
}

function enforceBalancedCommandGuard(reply, heardText) {
  let r = String(reply || '').trim();
  r = fixFocusDurationGuard(r, heardText);
  r = fixTimerDurationGuard(r, heardText);
  r = fixDailyReminderGuard(r, heardText);
  r = fixFlipClockGuard(r, heardText);
  r = fixGoodNightGuard(r, heardText);

  const h = String(heardText || '').trim();
  if (!h || r.includes('[ACT:')) return r;

  const nonGameContext = /(ভিডিও|অ্যাপ|আইডি|ফলোয়ার|ফলোয়ার|ট্রেন্ড|ভাইরাল|ইতিহাস|দাম|টাকা|কবে|কোথায়|কোথায়|বিলুপ্ত|ব্যানার|স্ক্রিনে\s*লেখ|গল্প|ধাঁধা|video|tiktok\s*app|account|history|price)/i;
  if (nonGameContext.test(h)) return r;

  const playVerb = /(খেলব|খেলি|খেলো|খেলতে|খেল|চালু|শুরু|ওপেন|খুলো|খোলো|play|start|open|launch)/i;

  if (/(টিক\s*ট্যাক|টিকট্যাক|টিক\s*টক\s*ট[োক]|টিকটক\s*ট[োক]|কাটাকুটি|tic\s*tac)/i.test(h) && playVerb.test(h)) {
    return '[ACT:GAME:TTT] চলো টিকট্যাকটো খেলি!';
  }

  if (/(রক\s*পেপার|পাথর\s*কাগজ|rock\s*paper)/i.test(h) && playVerb.test(h)) {
    return '[ACT:GAME:RPS] চলো রক পেপার সিজার খেলি!';
  }

  if (/(ডাইনো|ডাইনোসর|dino)/i.test(h) && /(খেলব|খেলি|খেলো|গেম|চালু|শুরু|ওপেন|play|game|start)/i.test(h) && !/(কী|কি|কেন|কিভাবে)/i.test(h)) {
    return '[ACT:GAME:DINO] ডাইনো গেম চালু করছি!';
  }

  if (/(ফ্ল্যাপি|flappy)/i.test(h) && playVerb.test(h)) {
    return '[ACT:GAME:FLAPPY] ফ্ল্যাপি গেম চালু করছি!';
  }

  if (/(কয়েন\s*টস|কয়েন\s*টস|টস\s*কর|coin\s*toss|flip\s*a?\s*coin|হেড\s*(না|অর|or)\s*টেইল)/i.test(h) && !/(কী|কি|কেন|কত)/i.test(h)) {
    return '[ACT:GAME:COIN] কয়েন টস করছি!';
  }

  if (/(গেম\s*মেনু|গেমস\s*মেনু|গেম\s*খেল|গেমস\s*খেল|গেম\s*চালু|গেমস\s*চালু|গেম\s*ওপেন|open\s*games|play\s*a?\s*game)/i.test(h) &&
      !/(কোন|কী|কি|কয়টা|কয়টা|আছে|নাম)/i.test(h)) {
    return '[ACT:GAMES] গেমস মেনু খুলে দিচ্ছি!';
  }

  return r;
}

// স্পেস-প্রুফ লাইভ সার্চ ট্রিগার ("প্রধান মন্ত্রী", "রাষ্ট্র পতি", "ডলার রেট", "সোনার দাম" সব ধরবে)
const LIVE_TRIGGERS = /(আজ|আজকে|এখন|বর্তমান|সর্বশেষ|লেটেস্ট|নিউজ|খবর|দাম|প্রাইস|টাকা|প্রধান\s*মন্ত্রী|মন্ত্রী|প্রধান\s*উপদেষ্টা|উপদেষ্টা|রাষ্ট্র\s*পতি|প্রেসিডেন্ট|সরকার|নির্বাচন|ভোট|খেলা|ম্যাচ|স্কোর|ক্রিকেট|ফুটবল|বিশ্বকাপ|আইফোন|iphone|samsung|কিবোর্ড|মডেল|ব্র্যান্ড|ডলার|কারেন্সি|রেট|এক্সচেঞ্জ|রিয়াল|রিয়াল|দিরহাম|পাউন্ড|ইউরো|রুপি|সোনা|সোনার|স্বর্ণ|স্বর্ণের|বাজারে|নতুন|আপডেট|2025|2026|2027|price|latest|news|current|today|score|match|who is|prime\s*minister|chief\s*adviser|president|currency|exchange|rate|usd|bdt|gold|bitcoin|crypto)/i;

function needsBackupSearch(text, historyText, rollingMem) {
  const t = String(text || '').trim();
  if (!t) return false;
  const skipLocal = /(অ্যালার্ম|এলার্ম|alarm|রিমাইন্ডার|reminder|টাইমার|timer|ফোকাস|focus|ভলিউম|volume|ব্রাইটনেস|brightness|ফ্লিপ\s*ক্লক|ফিলিপ\s*ক্লক|ডেস্ক\s*ক্লক|ডেক্স\s*ক্লক|flip\s*clock|desk\s*clock|সময়\s*কত|সময়\s*কত|কয়টা\s*বাজে|কয়টা\s*বাজে|আবহাওয়া|আবহাওয়া|weather|গেম|game|টিকট্যাক|টিকটক\s*ট|কাটাকুটি|রক\s*পেপার|ডাইনো|ফ্ল্যাপি|কয়েন|কয়েন|ঘুমা|গুড\s*নাইট|শুভ\s*রাত্রি|good\s*night|sleep|ইন্ট্রো|intro|তোমার নাম|কে বানিয়েছে|বানাইছে|নির্মাতা|ধাঁধা|গল্প|কবিতা|জোকস|কৌতুক|স্ক্রিনে লেখ|ব্যানার|ওলেট)/i;
  if (skipLocal.test(t)) return false;
  if (LIVE_TRIGGERS.test(t)) return true;

  const followUpCue = /(না|নাই|বলি নাই|বলছি|বলেছি|ওটা|সেটা|এটা|ওর|তার|কত|আবার)/i;
  if (followUpCue.test(t) && (LIVE_TRIGGERS.test(historyText) || LIVE_TRIGGERS.test(rollingMem))) {
    return true;
  }
  return false;
}

// জিরো-ল্যাটেন্সি লোকাল সার্চ কোয়েরি ম্যাপার (বাড়তি AI কল ছাড়াই ইনস্ট্যান্ট সার্চ)
function fastInstantSearchQuery(userText, timeInfo) {
  const t = String(userText || '').toLowerCase();
  if (/(প্রধান\s*মন্ত্রী|prime\s*minister|প্রধান\s*উপদেষ্টা|chief\s*adviser)/i.test(t)) {
    if (/(ভারত|india)/i.test(t)) return `current Prime Minister of India ${timeInfo.year}`;
    return `current Prime Minister of Bangladesh ${timeInfo.year}`;
  }
  if (/(রাষ্ট্র\s*পতি|president)/i.test(t)) {
    if (/(আমেরিকা|যুক্তরাষ্ট্র|usa|us\b)/i.test(t)) return `current President of United States ${timeInfo.year}`;
    return `current President of Bangladesh ${timeInfo.year}`;
  }
  if (/(ডলার|usd)/i.test(t) && /(রেট|টাকা|দাম|কত|rate|exchange|bdt)/i.test(t)) {
    return `1 USD to BDT exchange rate today ${timeInfo.dateStr}`;
  }
  if (/(সোনা|স্বর্ণ|gold)/i.test(t) && /(দাম|ভরি|কত|price)/i.test(t)) {
    return `today 22k gold price in Bangladesh BDT ${timeInfo.dateStr}`;
  }
  return '';
}

async function askGeminiPrimary(sysPrompt, userText, wavBuffer, geminiKeys, trySearchFirst, geminiDeadlineMs) {
  const gem429 = [];
  const models = ['gemini-flash-latest', 'gemini-flash-lite-latest'];
  const toolModes = trySearchFirst ? [true, false] : [false];
  let lastErr = 'ok';

  for (let i = 0; i < geminiKeys.length; i++) {
    if (Date.now() >= geminiDeadlineMs - 1000) break;
    let hitPlain429 = 0;

    for (const model of models) {
      if (Date.now() >= geminiDeadlineMs - 1000) break;
      const parts = wavBuffer
        ? [
            { inline_data: { mime_type: 'audio/wav', data: wavBuffer.toString('base64') } },
            { text: sysPrompt }
          ]
        : [{ text: `${sysPrompt}\n\nUser says: ${userText}` }];

      let useThinkCfg = true;

      for (const useSearch of toolModes) {
        for (let attempt = 0; attempt < 2; attempt++) {
          const left = geminiDeadlineMs - Date.now();
          if (left < 1000) break;
          const callTimeout = Math.min(useSearch ? 4200 : 3400, left);

          try {
            const genCfg = { maxOutputTokens: 900 };
            if (useThinkCfg) {
              genCfg.thinkingConfig = { thinkingLevel: 'LOW' };
            }

            const bodyObj = {
              contents: [{ parts }],
              generationConfig: genCfg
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
                signal: AbortSignal.timeout(Math.max(1200, callTimeout))
              }
            );

            if (resp.status === 429) {
              lastErr = '429';
              if (useSearch) break;
              hitPlain429++;
              break;
            }
            if (resp.status === 400) {
              if (useThinkCfg) {
                useThinkCfg = false;
                continue;
              }
              lastErr = useSearch ? '400g' : '400';
              break;
            }
            if (!resp.ok) {
              lastErr = String(resp.status);
              break;
            }

            const data = await resp.json();
            const cand = data?.candidates?.[0];
            const text = (cand?.content?.parts || [])
              .filter((p) => !p.thought)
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
        if (hitPlain429 > 0 && !useSearch) break;
      }
    }

    if (hitPlain429 >= models.length) gem429.push(i);
  }
  return { rawText: '', gemIdx: -1, gem429, searchSource: 'none', lastErr };
}

async function transcribeWithGroq(cleanWavBuf, groqKeys, deadlineMs) {
  const groq429 = [];
  const models = ['whisper-large-v3-turbo', 'whisper-large-v3'];
  let sttAttempted = false;

  for (let i = 0; i < groqKeys.length; i++) {
    if (Date.now() >= deadlineMs - 1100) break;
    let hit429 = 0;
    for (const model of models) {
      const left = deadlineMs - Date.now();
      if (left < 1100) break;
      try {
        const form = new FormData();
        form.append('file', new Blob([cleanWavBuf], { type: 'audio/wav' }), 'audio.wav');
        form.append('model', model);
        form.append('language', 'bn');
        form.append('temperature', '0');
        form.append(
          'prompt',
          'ইমবট, আল ইমরান, ফ্লিপ ক্লক, ডেস্ক ক্লক, গুড নাইট, শুভ রাত্রি, ঘুমিয়ে যাও, টিকট্যাকটো খেলি, রক পেপার সিজার, ডাইনো গেম, ফ্ল্যাপি গেম, কয়েন টস, গল্প শোনাও, কবিতা শোনাও, অ্যালার্ম দাও, রিমাইন্ডার দাও, প্রতিদিন, টাইমার, ফোকাস মোড, ভলিউম, ব্রাইটনেস, OLED ব্যানারে লিখো, স্ক্রিনে লেখো, আবহাওয়া, সময় কয়টা বাজে, ডলার রেট, সোনার দাম, প্রধানমন্ত্রী, তারেক রহমান, বাংলাদেশ।'
        );

        const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${groqKeys[i]}` },
          body: form,
          signal: AbortSignal.timeout(Math.min(3000, left - 150))
        });

        if (resp.status === 429) {
          hit429++;
          continue;
        }
        if (!resp.ok) continue;

        sttAttempted = true;
        const data = await resp.json();
        const text = (data && data.text ? String(data.text) : '').trim();
        if (text && text.length > 1) {
          return { text, groqIdx: i, groq429, sttAttempted: true };
        }
      } catch (_) {
        continue;
      }
    }
    if (hit429 === models.length) groq429.push(i);
  }
  return { text: '', groqIdx: -1, groq429, sttAttempted };
}

async function buildBackupSearchQuery(userText, historyText, rollingMem, timeInfo, groqKeys, existing429, deadlineMs) {
  const instant = fastInstantSearchQuery(userText, timeInfo);
  if (instant) return instant;

  for (let i = 0; i < groqKeys.length; i++) {
    if (existing429.includes(i)) continue;
    const left = deadlineMs - Date.now();
    if (left < 2400) break;
    try {
      const ctx = [rollingMem ? `Memory: ${rollingMem}` : '', historyText ? `History:\n${historyText}` : '', `User: ${userText}`]
        .filter(Boolean)
        .join('\n');

      const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKeys[i]}` },
        body: JSON.stringify({
          model: 'openai/gpt-oss-20b',
          reasoning_effort: 'low',
          messages: [
            {
              role: 'system',
              content: `Today is ${timeInfo.dateStr} (${timeInfo.year}). Convert the user's latest query into ONE concise English web search query (max 8 words) including "${timeInfo.year}" and "Bangladesh" if relevant. Output ONLY the search query.`
            },
            { role: 'user', content: ctx }
          ],
          max_tokens: 180,
          temperature: 0
        }),
        signal: AbortSignal.timeout(Math.min(1300, left - 1200))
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

async function runBackupSearch(searchQuery, rawBangla, timeInfo, tavilyKeys, deadlineMs) {
  const tav429 = [];

  for (let i = 0; i < tavilyKeys.length; i++) {
    const left = deadlineMs - Date.now();
    if (left < 1300) break;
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
        signal: AbortSignal.timeout(Math.min(2400, left - 400))
      });

      if (resp.status === 429 || resp.status === 432) {
        tav429.push(i);
        continue;
      }
      if (!resp.ok) continue;

      const data = await resp.json();
      let summary = `Search Query: ${searchQuery}\n`;
      if (data.answer) summary += `Direct Answer (${timeInfo.dateStr}): ${data.answer}\n`;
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
      const left = deadlineMs - Date.now();
      if (left < 1100) break;
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(Math.min(1600, left - 300))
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

async function askGroqBackup(sysPrompt, userText, groqKeys, existing429, deadlineMs) {
  const groq429 = [...existing429];
  const models = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
  let lastErr = 'ok';

  for (let i = 0; i < groqKeys.length; i++) {
    if (groq429.includes(i)) continue;
    if (Date.now() >= deadlineMs - 900) break;
    let hit429 = 0;

    for (const model of models) {
      let useEffort = true;
      for (let attempt = 0; attempt < 2; attempt++) {
        const left = deadlineMs - Date.now();
        if (left < 900) break;
        try {
          const payload = {
            model,
            messages: [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: userText }
            ],
            max_tokens: 1100,
            temperature: 0.3
          };
          if (useEffort) payload.reasoning_effort = 'low';

          const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKeys[i]}` },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(Math.min(3500, left - 100))
          });

          if (resp.status === 429) {
            hit429++;
            lastErr = '429';
            break;
          }
          if (resp.status === 400 && useEffort) {
            useEffort = false;
            continue;
          }
          if (!resp.ok) {
            lastErr = String(resp.status);
            break;
          }

          const data = await resp.json();
          const text = String(data?.choices?.[0]?.message?.content || '').trim();
          if (text) return { rawText: text, groqIdx: i, groq429, lastErr: 'ok' };
          break;
        } catch (_) {
          lastErr = 'to';
          break;
        }
      }
    }
    if (hit429 === models.length) groq429.push(i);
  }
  return { rawText: '', groqIdx: -1, groq429, lastErr };
}

function groqKeysCountSafe(hdr) {
  return parseKeys(hdr).length;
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
        version: '3.6.2',
        dhaka_time: timeInfo.full
      })
    );
  }

  if (req.method !== 'POST') {
    return res.status(405).send(JSON.stringify({ ok: false, reply: 'Method Not Allowed' }));
  }

  // মোট বাজেট 9.2s: Gemini সর্বোচ্চ 5.8s পাবে, যাতে Groq ব্যাকআপের জন্য সবসময় 3.4s রিজার্ভ থাকে
  const startMs = Date.now();
  const deadlineMs = startMs + 9200;
  const geminiDeadlineMs = groqKeysCountSafe(req.headers['x-groq-keys']) > 0 ? startMs + 5800 : deadlineMs;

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

    if (geminiKeys.length > 0) {
      const gemPrompt = buildSystemPrompt(timeInfo, status, '', historyText, rollingMem, isAudio);
      const trySearchFirst = isAudio ? true : needsBackupSearch(userText, historyText, rollingMem);
      const g = await askGeminiPrimary(gemPrompt, userText, cleanWav, geminiKeys, trySearchFirst, geminiDeadlineMs);
      gemIdx = g.gemIdx;
      gem429 = g.gem429;
      gErr = g.lastErr;

      if (g.rawText) {
        const parsed = parseStructuredOutput(g.rawText, userText, rollingMem);
        if (parsed.reply) {
          finalTranscript = parsed.heard || userText;
          finalReply = enforceBalancedCommandGuard(parsed.reply, finalTranscript);
          finalMem = parsed.mem || rollingMem;
          engine = 'gemini';
          searchSource = g.searchSource;
        }
      }
    }

    // লাইভ-সার্চ সেফটি নেট: Gemini সার্চ স্কিপ করলে ইনস্ট্যান্ট লাইভ ডেটা এনে সঠিক ২০২৬ উত্তর রিফ্রেশ
    if (
      finalReply &&
      !finalReply.includes('[ACT:') &&
      searchSource === 'none' &&
      finalTranscript &&
      needsBackupSearch(finalTranscript, historyText, rollingMem) &&
      Date.now() < deadlineMs - 2000
    ) {
      const sq = await buildBackupSearchQuery(finalTranscript, historyText, rollingMem, timeInfo, groqKeys, groq429, deadlineMs);
      const sr = await runBackupSearch(sq, finalTranscript, timeInfo, tavilyKeys, deadlineMs);
      if (sr.tav429.length) tav429 = sr.tav429;
      if (sr.context) {
        const freshPrompt = buildSystemPrompt(timeInfo, status, sr.context, historyText, rollingMem, false);
        let refreshedRaw = '';
        if (groqKeys.length > 0) {
          const rq = await askGroqBackup(freshPrompt, finalTranscript, groqKeys, groq429, deadlineMs);
          if (rq.groqIdx !== -1) groqIdx = rq.groqIdx;
          groq429 = rq.groq429;
          refreshedRaw = rq.rawText;
        }
        if (!refreshedRaw && gemIdx >= 0 && geminiKeys[gemIdx]) {
          const rg = await askGeminiPrimary(freshPrompt, finalTranscript, null, [geminiKeys[gemIdx]], false, deadlineMs);
          refreshedRaw = rg.rawText;
        }
        if (refreshedRaw) {
          const reparsed = parseStructuredOutput(refreshedRaw, finalTranscript, finalMem);
          if (reparsed.reply) {
            finalReply = enforceBalancedCommandGuard(reparsed.reply, finalTranscript);
            finalMem = reparsed.mem || finalMem;
            searchSource = sr.source;
            tavIdx = sr.tavIdx;
          }
        }
      }
    }

    if (!finalReply && groqKeys.length > 0) {
      let sttAttempted = false;
      if (isAudio && !userText && cleanWav) {
        const stt = await transcribeWithGroq(cleanWav, groqKeys, deadlineMs);
        userText = stt.text;
        groqIdx = stt.groqIdx;
        groq429 = stt.groq429;
        sttAttempted = stt.sttAttempted;
      }

      if (userText) {
        let searchCtx = '';
        if (needsBackupSearch(userText, historyText, rollingMem)) {
          const sq = await buildBackupSearchQuery(userText, historyText, rollingMem, timeInfo, groqKeys, groq429, deadlineMs);
          const sr = await runBackupSearch(sq, userText, timeInfo, tavilyKeys, deadlineMs);
          searchCtx = sr.context;
          searchSource = sr.source;
          tavIdx = sr.tavIdx;
          tav429 = sr.tav429;
        }

        const groqPrompt = buildSystemPrompt(timeInfo, status, searchCtx, historyText, rollingMem, false);
        const q = await askGroqBackup(groqPrompt, userText, groqKeys, groq429, deadlineMs);
        if (q.groqIdx !== -1) groqIdx = q.groqIdx;
        groq429 = q.groq429;
        qErr = q.lastErr;

        if (q.rawText) {
          const parsed = parseStructuredOutput(q.rawText, userText, rollingMem);
          if (parsed.reply) {
            finalTranscript = parsed.heard || userText;
            finalReply = enforceBalancedCommandGuard(parsed.reply, finalTranscript);
            finalMem = parsed.mem || rollingMem;
            engine = 'groq';
          }
        }
      } else if (isAudio && sttAttempted) {
        return res.status(200).send(
          JSON.stringify({
            ok: false,
            transcript: '',
            mem: rollingMem,
            reply: '[CONFUSED] কথাটা পরিষ্কার শুনতে পাইনি, আরেকবার বলো তো।',
            engine: 'stt-empty',
            gemIdx,
            groqIdx,
            tavIdx: -1,
            search: 'none',
            gem429,
            groq429,
            tav429: []
          })
        );
      } else if (isAudio) {
        qErr = 'stt-to';
      }
    }

    if (!finalReply) {
      engine = `err(g:${gErr},q:${qErr})`;
      finalReply = '[SAD] সার্ভার ব্যস্ত আছে, আরেকবার বলো তো।';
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
