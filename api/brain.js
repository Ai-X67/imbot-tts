// IMBOT Cloud Engine v3.7.1 — Production Video-Ready: Natural Smart Reminders + Polished Bangla Voice + Auto Filler Cleaner + Bangla AM/PM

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

// বাংলা দাঁড়ি (। U+0964, ॥ U+0965) বাদ দিয়ে শুধু হিন্দি/দেবনগরী অক্ষর শনাক্তকরণ
const HINDI_CHAR_RE = /[\u0900-\u0963\u0966-\u097F]/g;
const HAS_BANGLA_RE = /[\u0980-\u09FF]/;

// মডেল অনুযায়ী ফাস্ট থিংকিং কনফিগ ক্যাশ (0=thinkingBudget:0, 1=thinkingLevel:MINIMAL, 2=none)
const modelThinkCache = {};

function isCorruptedHindi(text) {
  const s = String(text || '');
  const matches = s.match(HINDI_CHAR_RE);
  if (!matches || matches.length === 0) return false;
  if (!HAS_BANGLA_RE.test(s)) return true;
  return matches.length >= 3;
}

function enToBnDigits(str) {
  const bn = '০১২৩৪৫৬৭৮৯';
  return String(str || '').replace(/[0-9]/g, (d) => bn[parseInt(d, 10)]);
}

function bnToEnDigits(str) {
  const bn = '০১২৩৪৫৬৭৮৯';
  return String(str || '').replace(/[০-৯]/g, (d) => String(bn.indexOf(d)));
}

function getBnPeriod(h24) {
  const h = ((h24 % 24) + 24) % 24;
  if (h >= 5 && h < 12) return 'সকাল';
  if (h >= 12 && h < 15) return 'দুপুর';
  if (h >= 15 && h < 18) return 'বিকাল';
  if (h >= 18 && h < 20) return 'সন্ধ্যা';
  return 'রাত';
}

function formatTime12Bn(h24, minNum) {
  const h = ((h24 % 24) + 24) % 24;
  const m = Math.max(0, Math.min(59, minNum));
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const p = getBnPeriod(h);
  return m === 0
    ? `${p} ${enToBnDigits(h12)}টা`
    : `${p} ${enToBnDigits(h12)}টা ${enToBnDigits(m)} মিনিট`;
}

function formatTime12BnAt(h24, minNum) {
  const h = ((h24 % 24) + 24) % 24;
  const m = Math.max(0, Math.min(59, minNum));
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const p = getBnPeriod(h);
  return m === 0
    ? `${p} ${enToBnDigits(h12)}টায়`
    : `${p} ${enToBnDigits(h12)}টা ${enToBnDigits(m)} মিনিটে`;
}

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
  const time12En = `${pad(h12)}:${min} ${ampm}`;
  const time12Bn = formatTime12Bn(h24, minNum);

  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const tomorrow = new Date(dhakaMs + 24 * 60 * 60 * 1000);
  const tomStr = `${tomorrow.getUTCFullYear()}-${pad(tomorrow.getUTCMonth() + 1)}-${pad(tomorrow.getUTCDate())}`;
  return {
    dhakaMs,
    h24,
    minNum,
    year: yyyy,
    dateStr: `${yyyy}-${mm}-${dd}`,
    tomorrowStr: tomStr,
    time24: `${hh}:${min}`,
    time12En,
    time12Bn,
    dayName: days[d.getUTCDay()],
    full: `${days[d.getUTCDay()]}, ${yyyy}-${mm}-${dd} | 24h: ${hh}:${min} | 12h: ${time12En} (${time12Bn}) [Dhaka, UTC+6]`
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

  let mean = 0;
  for (let i = 0; i < samples.length; i++) mean += samples[i];
  mean /= samples.length;

  const skip = Math.min(samples.length, Math.floor(sampleRate * 0.04));
  let sumSq = 0;
  let activeCnt = 0;
  for (let i = skip; i < samples.length; i++) {
    const v = samples[i] - mean;
    if (Math.abs(v) > 80) {
      sumSq += v * v;
      activeCnt++;
    }
  }

  let gain = 1.0;
  if (activeCnt > 180) {
    const rms = Math.sqrt(sumSq / activeCnt);
    if (rms > 35) {
      gain = 5000 / rms;
      if (gain > 10.0) gain = 10.0;
      if (gain < 0.7) gain = 0.7;
    }
  }

  for (let i = 0; i < samples.length; i++) {
    const scaled = ((samples[i] - mean) * gain) / 30000;
    const soft = Math.tanh(scaled) * 30000;
    samples[i] = Math.max(-32767, Math.min(32767, Math.round(soft)));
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

function buildSystemPrompt(timeInfo, status, searchContext, historyText, rollingMem, isNativeAudio, supportsDualRem) {
  const remFormatRule = supportsDualRem
    ? `- [ACT:REM:YYYY-MM-DD:HH:MM:SHORT_OLED|শুদ্ধ বাংলা কাজ] one-time reminder (24h HH:MM inside tag).
  * Left of "|" = concise, neat Banglish/English task title for OLED (max 24 ASCII chars, Title Case, e.g. "Porashona", "Baire Jaowa", "Oshudh Khaowa", "Ammuke Call").
  * Right of "|" = clean, polished Bangla NOUN / GERUND phrase (max 20 Bangla chars, NO typos, NO "আছে/লাগবে/হবে/করবো") so it sounds natural inside the device alert "তোমার রিমাইন্ডার। <এখানে> এর সময় হয়েছে।" (e.g. "পড়াশোনা", "বাইরে যাওয়া", "ওষুধ খাওয়া", "আম্মুকে কল করা", "মিটিং", "নামাজ").
  * Users speak naturally in MANY ways (with OR without saying "লিখবা"). Always polish both the label AND the confirmation REPLY into warm, natural Bangla:
    - "সন্ধ্যা ৭টা ২০-এ একটা রিমাইন্ডার সেট করো আমার পড়া আছে" -> [ACT:REM:${timeInfo.dateStr}:19:20:Porashona|পড়াশোনা] ঠিক আছে, সন্ধ্যা ৭টা ২০ মিনিটে পড়াশোনার রিমাইন্ডার সেট করে দিয়েছি।
    - "রাত ৮টায় রিমাইন্ডার দাও বাইরে যাওয়া লাগবে" -> [ACT:REM:${timeInfo.dateStr}:20:00:Baire Jaowa|বাইরে যাওয়া] ঠিক আছে, রাত ৮টায় বাইরে যাওয়ার রিমাইন্ডার সেট করে দিয়েছি।
    - "৫ মিনিট পরে মনে করিয়ে দিও ওষুধ খাব" -> [ACT:REM:YYYY-MM-DD:HH:MM:Oshudh Khaowa|ওষুধ খাওয়া] ঠিক আছে, ৫ মিনিট পরে ওষুধ খাওয়ার রিমাইন্ডার সেট করে দিয়েছি।
    - "রাত ৯টায় রিমাইন্ডার সেট করবা আর লিখবা আম্মুকে কল করা লাগবে" -> [ACT:REM:${timeInfo.dateStr}:21:00:Ammuke Call|আম্মুকে কল করা] ঠিক আছে, রাত ৯টায় আম্মুকে কল করার রিমাইন্ডার সেট করে দিয়েছি।
- [ACT:REM:DAILY:HH:MM:SHORT_OLED|শুদ্ধ বাংলা কাজ] repeating daily reminder ONLY if user says প্রতিদিন/রোজ/daily.`
    : `- [ACT:REM:YYYY-MM-DD:HH:MM:SHORT_OLED] one-time reminder (24h HH:MM inside tag; SHORT_OLED in clean Title Case Banglish/English max 26 chars, e.g. [ACT:REM:${timeInfo.dateStr}:20:00:Baire Jaowa] ঠিক আছে, রাত ৮টায় বাইরে যাওয়ার রিমাইন্ডার সেট করে দিয়েছি।).
- [ACT:REM:DAILY:HH:MM:SHORT_OLED] repeating daily reminder ONLY if user says প্রতিদিন/রোজ/daily.`;

  return `You are IMBOT (ইমবট), a smart, warm, polished Bangla desktop AI robot for users in Bangladesh.

STRICT LANGUAGE, IDENTITY & TONE RULES:
1) BANGLA SCRIPT LOCK: The user speaks Bangladeshi Bangla (sometimes mixing English words like Flip Clock, reminder, alarm, timer, text, brightness, OLED, Tic-Tac-Toe, PM, AM). NEVER output Hindi / Devanagari script (देवनागरी) in HEARD or REPLY! ALWAYS write Bangla speech in standard Bengali script (বাংলা অক্ষর).
2) Your name is ইমবট (IMBOT). If asked your name ("তোমার নাম কী"), reply ONLY with your name like "আমার নাম ইমবট।" — NEVER mention your creator unless explicitly asked.
3) ONLY if explicitly asked who made/created/built you ("তোমাকে কে বানিয়েছে", "তোমার নির্মাতা কে", "মেকার কে"), answer: আমাকে আল ইমরান বানিয়েছেন।
4) Always speak in warm, natural, grammatically polished Bangladeshi Bangla using "তুমি / বলো". NEVER use formal "আপনি / বলুন" and NEVER use the words "বাডি" or "বন্ধু". NEVER echo rough or broken STT phrasing (like "বাইরে জাও লাগবে") in REPLY — always rephrase it smoothly and naturally (like "বাইরে যাওয়ার রিমাইন্ডার সেট করে দিয়েছি।").
5) ${isNativeAudio ? 'Listen carefully to the full user audio from start to finish. Understand Bangladeshi Bangla speech naturally even when spoken fast or casually.' : 'User input may have minor STT typos (e.g. "আগ্রাটা" = "এগারোটা", "স্যাইটা" = "ছয়টা", "কারিমিন্ডা" = "রিমাইন্ডার", "আল লিকবা" = "আর লিখবা", "বাইই" = "বাইরে"). Infer the true intended meaning accurately.'}
6) EXACT TIME vs RELATIVE TIME RULE:
   - Current Dhaka Time is ${timeInfo.full}.
   - If the user names a CLOCK TIME (like "সন্ধ্যা ৭টা ২০-এ", "রাত ৮টায়", "৭টা ৪০ পিএম"): set that EXACT 24h HH:MM in the tag. If সকাল/দুপুর/বিকাল/সন্ধ্যা/রাত/AM/PM is omitted, pick the NEXT upcoming occurrence after ${timeInfo.time24}. In REPLY, ALWAYS speak that exact 12-hour Bangla time — NEVER say "X মিনিট পরে"!
   - ONLY if the user says "পরে / পর / after / in X minutes": ADD that duration to ${timeInfo.time24}, and say "X মিনিট পরে..." in REPLY.
   - ALWAYS speak time in 12-hour Bangla format like "${timeInfo.time12Bn}". NEVER speak 24-hour numbers like ১৯টা or ২৩টা!
7) NEVER include command words ("লিখবা", "টেক্সটে", "আর লিখবা", "রিমাইন্ডার", "সেট করো", "আমার") inside the reminder title! Always distill it into the clean core task.
8) Use Rolling Memory and Recent Conversation below for follow-ups.
9) LIVE FACT RULE (${timeInfo.dateStr}): Trust ONLY LIVE WEB SEARCH RESULTS below for ${timeInfo.year} politics, leaders, news, currency rates, gold prices, product prices, or sports scores.
10) LENGTH RULE: Keep normal replies crisp and natural in 1-2 short Bangla sentences. For stories (গল্প), poems (কবিতা), riddles, jokes, or detailed explanations, give a complete smooth Bangla response (4-8 concise sentences).
11) Never output markdown symbols (*, #, **, backticks, bullets) in REPLY. Plain clean spoken Bangla only.
12) Device Status: City=${status.city}, Weather=${status.weather}, Battery=${status.bat}, Volume=${status.vol}%, Brightness=${status.bright}%.
${rollingMem ? `\nROLLING KEY MEMORY:\n${rollingMem}\n` : ''}${historyText ? `\nRECENT CONVERSATION:\n${historyText}\n` : ''}${searchContext ? `\nLIVE WEB SEARCH RESULTS (${timeInfo.dateStr} — TRUST THESE):\n${searchContext}\n` : ''}
COMMAND TAGS — Put the EXACT tag at the very start of REPLY ONLY when the user genuinely wants that device action (followed by a warm, polished Bangla confirmation). NEVER trigger games or random actions if the user did not clearly ask for them:
- [ACT:ALARM:YYYY-MM-DD:HH:MM:ONCE] one-time alarm (24h HH:MM). Today=${timeInfo.dateStr}, Tomorrow=${timeInfo.tomorrowStr}. সকাল/ভোর=AM, দুপুর=12-16, বিকাল/সন্ধ্যা=PM, রাত ১-৪=01:00-04:00, রাত ৭-১১=19:00-23:00, রাত ১২টা=00:00.
- [ACT:ALARM:DAILY:HH:MM:DAILY] repeating daily alarm ONLY if user says প্রতিদিন/রোজ/daily.
- [ACT:ALARM:OFF] cancel all alarms.
- [ACT:ALARM:DEL:HH:MM] delete a specific alarm time.
${remFormatRule}
- [ACT:REM:OFF] clear all reminders.
- [ACT:VOL:UP] / [ACT:VOL:DOWN] / [ACT:VOL:MAX] / [ACT:VOL:LOW] volume control.
- [ACT:BRIGHT:UP] / [ACT:BRIGHT:DOWN] / [ACT:BRIGHT:MAX] / [ACT:BRIGHT:LOW] / [ACT:BRIGHT:NN] screen brightness (10-100).
- [ACT:GAMES] open games hub ONLY when user clearly asks to open games menu or play a game without naming which one.
- [ACT:GAME:TTT] play Tic-Tac-Toe, [ACT:GAME:RPS] Rock Paper Scissors, [ACT:GAME:DINO] Dino Run, [ACT:GAME:FLAPPY] Flappy Bird, [ACT:GAME:COIN] Coin Toss.
- [ACT:FLIPCLOCK] open/show Flip Clock or Desk Clock mode.
- [ACT:CLOCK] show/tell current time ("${timeInfo.time12Bn}"), [ACT:WEATHER] show/tell weather, [ACT:INTRO] play intro.
- [ACT:TIMER:SECONDS] countdown timer in SECONDS, [ACT:TIMER:OFF] stop timer.
- [ACT:FOCUS:MINUTES] focus mode in MINUTES ONLY (default 25), [ACT:FOCUS:OFF] stop focus mode.
- [ACT:TEXT:BANGLISH OR ENGLISH TEXT] scroll text on OLED banner (transliterate Bangla to Banglish, max 100 ASCII chars).
- [ACT:SLEEP] go to sleep (গুড নাইট / শুভ রাত্রি / ঘুমাও / good night).

If NOT a command, start REPLY with ONE emotion tag: [HAPPY], [LAUGH], [LOVE], [SHY], [WINK], [AMAZED], [SHOCKED], [CONFUSED], [ANGRY], [SAD], [COOL], [HOT], [SHIVER], or [DIZZY].

OUTPUT FORMAT (STRICTLY 3 LINES):
HEARD: <exact transcription in Bengali script (plus English words) — NEVER Devanagari/Hindi>
MEM: <one short English line, max 18 words, summarizing active topic or user facts>
REPLY: <[TAG] your natural polished Bangla spoken response>`;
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

const BN_NUM_MAP = {
  'আধা': 0.5, 'অর্ধেক': 0.5, 'half': 0.5,
  'দেড়': 1.5, 'আড়াই': 2.5,
  'শূন্য': 0, 'zero': 0,
  'এক': 1, 'one': 1,
  'দুই': 2, 'দু': 2, 'two': 2,
  'তিন': 3, 'three': 3,
  'চার': 4, 'four': 4,
  'পাঁচ': 5, 'পাচ': 5, 'five': 5,
  'ছয়': 6, 'six': 6,
  'সাত': 7, 'seven': 7,
  'আট': 8, 'eight': 8,
  'নয়': 9, 'nine': 9,
  'দশ': 10, 'ten': 10,
  'এগারো': 11, 'এগার': 11, 'eleven': 11,
  'বারো': 12, 'বার': 12, 'twelve': 12,
  'তেরো': 13, 'তের': 13,
  'চৌদ্দ': 14,
  'পনেরো': 15, 'পনের': 15, 'fifteen': 15,
  'ষোলো': 16, 'ষোল': 16, 'শোলো': 16,
  'সতেরো': 17, 'সতের': 17,
  'আঠারো': 18, 'আঠার': 18,
  'উনিশ': 19,
  'বিশ': 20, 'কুড়ি': 20, 'twenty': 20,
  'একুশ': 21, 'বাইশ': 22, 'তেইশ': 23, 'চব্বিশ': 24,
  'পঁচিশ': 25, 'পচিশ': 25,
  'ছাব্বিশ': 26, 'সাতাশ': 27, 'আটাশ': 28, 'ঊনত্রিশ': 29, 'উনত্রিশ': 29,
  'ত্রিশ': 30, 'তিরিশ': 30, 'thirty': 30,
  'একত্রিশ': 31, 'বত্রিশ': 32, 'তেত্রিশ': 33, 'চৌত্রিশ': 34,
  'পঁয়ত্রিশ': 35, 'পয়ত্রিশ': 35,
  'ছত্রিশ': 36, 'সাঁইত্রিশ': 37, 'সাইত্রিশ': 37, 'আটত্রিশ': 38, 'ঊনচল্লিশ': 39, 'উনচল্লিশ': 39,
  'চল্লিশ': 40, 'চলিস': 40, 'forty': 40,
  'একচল্লিশ': 41, 'বিয়াল্লিশ': 42, 'তেতাল্লিশ': 43, 'চুয়াল্লিশ': 44,
  'পঁয়তাল্লিশ': 45, 'পয়তাল্লিশ': 45,
  'ছেচল্লিশ': 46, 'সাতচল্লিশ': 47, 'আটচল্লিশ': 48, 'ঊনপঞ্চাশ': 49, 'উনপঞ্চাশ': 49,
  'পঞ্চাশ': 50, 'fifty': 50,
  'একান্ন': 51, 'বায়ান্ন': 52, 'তেপ্পান্ন': 53, 'চুয়ান্ন': 54,
  'পঞ্চান্ন': 55, 'ছাপ্পান্ন': 56, 'সাতান্ন': 57, 'আটান্ন': 58, 'ঊনষাট': 59, 'উনষাট': 59,
  'ষাট': 60, 'sixty': 60, 'নব্বই': 90, 'ninety': 90
};

const BN_NUM_MAP_NFC = {};
for (const [k, v] of Object.entries(BN_NUM_MAP)) {
  BN_NUM_MAP_NFC[k.normalize('NFC')] = v;
}

const NUM_WORD_PAT = `(\\d+(?:\\.\\d+)?|${Object.keys(BN_NUM_MAP_NFC)
  .sort((a, b) => b.length - a.length)
  .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|')})`;

function normText(s) {
  return bnToEnDigits(String(s || '').normalize('NFC')).toLowerCase();
}

function parseNumberWordOrDigit(tok) {
  const t = normText(tok).trim();
  if (/^\d+(?:\.\d+)?$/.test(t)) return parseFloat(t);
  return Object.prototype.hasOwnProperty.call(BN_NUM_MAP_NFC, t) ? BN_NUM_MAP_NFC[t] : null;
}

function normalizeAmPm(tok) {
  const t = String(tok || '').toLowerCase().replace(/[\s.]/g, '');
  if (t === 'am' || t === 'এএম') return 'am';
  if (t === 'pm' || t === 'পিএম') return 'pm';
  return '';
}

function fixFocusDurationGuard(reply, heardText) {
  if (!/\[ACT:FOCUS:\d+\]/.test(String(reply || ''))) return reply;
  const src = normText(heardText);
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
  const src = normText(heardText);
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

function resolve24Hour(rawH, rawM, period, rawAmPm, curTotal) {
  const ampm = normalizeAmPm(rawAmPm);
  let h24 = rawH;
  if (rawH <= 12) {
    // স্পষ্ট AM/PM (বা এএম/পিএম) থাকলে সেটাই সর্বোচ্চ অগ্রাধিকার পাবে
    if (ampm === 'am') {
      h24 = rawH === 12 ? 0 : rawH;
    } else if (ampm === 'pm') {
      h24 = rawH === 12 ? 12 : rawH + 12;
    } else if (period === 'সকাল' || period === 'ভোর') {
      h24 = rawH === 12 ? 0 : rawH;
    } else if (period === 'দুপুর') {
      h24 = rawH === 12 ? 12 : (rawH <= 4 ? rawH + 12 : rawH);
    } else if (period === 'বিকাল' || period === 'বিকেল' || period === 'সন্ধ্যা' || period === 'সন্ধে') {
      h24 = rawH === 12 ? 12 : rawH + 12;
    } else if (period === 'রাত') {
      if (rawH === 12) h24 = 0;
      else if (rawH <= 4) h24 = rawH;
      else h24 = rawH + 12;
    } else {
      const c1 = (rawH === 12 ? 0 : rawH) * 60 + rawM;
      const c2 = (rawH === 12 ? 12 : rawH + 12) * 60 + rawM;
      const d1 = (c1 - curTotal + 1440) % 1440 || 1440;
      const d2 = (c2 - curTotal + 1440) % 1440 || 1440;
      h24 = d1 <= d2 ? Math.floor(c1 / 60) : Math.floor(c2 / 60);
    }
  }
  return h24;
}

function findExplicitClockInText(text, timeInfo) {
  const src = normText(text);
  if (!src) return null;
  const curTotal = timeInfo.h24 * 60 + timeInfo.minNum;

  const digitClockRe = /(?:(সকাল|ভোর|দুপুর|বিকাল|বিকেল|সন্ধ্যা|সন্ধে|রাত)\s*)?(\d{1,2})\s*:\s*(\d{2})(?:[,\s]*(am|pm|এ\.?\s*এম\.?|পি\.?\s*এম\.?)(?![a-z\u0980-\u09FF]))?/g;
  for (const dm of src.matchAll(digitClockRe)) {
    const idx = dm.index || 0;
    if (idx > 0 && /[\u0980-\u09FF0-9a-zA-Z]/.test(src[idx - 1])) continue;
    const rawH = parseInt(dm[2], 10);
    const rawM = parseInt(dm[3], 10);
    if (rawH >= 0 && rawH <= 23 && rawM >= 0 && rawM <= 59) {
      const h24 = resolve24Hour(rawH, rawM, dm[1] || '', dm[4] || '', curTotal);
      return { hh: h24, mm: rawM, index: idx, rawMatch: dm[0] };
    }
  }

  const clockCandRe = new RegExp(
    `(?:(সকাল|ভোর|দুপুর|বিকাল|বিকেল|সন্ধ্যা|সন্ধে|রাত)\\s+)?(?:(সাড়ে|সোয়া|পৌনে)\\s+)?${NUM_WORD_PAT}\\s*(টায়|টার|টাতে|টা)(?![\\u0980-\\u09FF])(?:\\s*(বাজে|বাজলে))?(?:\\s*${NUM_WORD_PAT}(?!\\s*(?:টা|টি|জন|বার))(?:\\s*(মিনিট|মিনিটে|মিনিটের|মি\\.?)|\\s*(-?এ)(?![\\u0980-\\u09FF]))?)?(?:[,\\s]*(am|pm|এ\\.?\\s*এম\\.?|পি\\.?\\s*এম\\.?)(?![a-z\\u0980-\\u09FF]))?`,
    'g'
  );

  for (const m of src.matchAll(clockCandRe)) {
    const idx = m.index || 0;
    if (idx > 0 && /[\u0980-\u09FF0-9a-zA-Z]/.test(src[idx - 1])) continue;

    const period = m[1] || '';
    const frac   = m[2] || '';
    const hTok   = m[3] || '';
    const taForm = m[4] || '';
    const baje   = m[5] || '';
    const mTok   = m[6] || '';
    const mUnit  = m[7] || m[8] || '';
    const ampm   = m[9] || '';

    const hasExplicitTa = taForm !== 'টা';
    const isRealClock = Boolean(period || frac || hasExplicitTa || baje || ampm || (mTok && mUnit));
    if (!isRealClock) continue;

    let rawH = parseNumberWordOrDigit(hTok);
    if (rawH === null || !Number.isInteger(rawH) || rawH < 0 || rawH > 23) continue;

    let rawM = 0;
    if (frac === 'সাড়ে') rawM = 30;
    else if (frac === 'সোয়া') rawM = 15;
    else if (frac === 'পৌনে') {
      rawM = 45;
      rawH = rawH === 1 ? 12 : (rawH === 0 ? 23 : rawH - 1);
    } else if (mTok && (mUnit || period || hasExplicitTa || ampm)) {
      const mv = parseNumberWordOrDigit(mTok);
      if (mv !== null && Number.isInteger(mv) && mv >= 0 && mv <= 59) {
        rawM = mv;
      }
    }

    const h24 = resolve24Hour(rawH, rawM, period, ampm, curTotal);
    return { hh: h24, mm: rawM, index: idx, rawMatch: m[0] };
  }

  return null;
}

function parseExactOrOffsetSchedule(heardText, timeInfo) {
  const src = normText(heardText);
  if (!src) return null;
  const pad = (n) => String(n).padStart(2, '0');

  const relHrRe  = new RegExp(`${NUM_WORD_PAT}\\s*(?:ঘণ্টা|ঘন্টা|hour|hours|hr|hrs)\\s*(?:পর|পরে|later|from\\s*now)`);
  const relMinRe = new RegExp(`${NUM_WORD_PAT}\\s*(?:মিনিট|min|mins|minute|minutes)\\s*(?:পর|পরে|later|from\\s*now)`);
  const inMinRe  = new RegExp(`(?:in|after)\\s*${NUM_WORD_PAT}\\s*(?:min|mins|minute|minutes)`);
  const relHrM   = src.match(relHrRe);
  const relMinM  = src.match(relMinRe) || src.match(inMinRe);

  let addMin = 0;
  let foundRel = false;
  if (relHrM) {
    const v = parseNumberWordOrDigit(relHrM[1]);
    if (v !== null && v > 0) { addMin += Math.round(v * 60); foundRel = true; }
  }
  if (relMinM) {
    const v = parseNumberWordOrDigit(relMinM[1]);
    if (v !== null && v > 0) { addMin += Math.round(v); foundRel = true; }
  }
  if (foundRel && addMin > 0 && addMin <= 1440) {
    const td = new Date(timeInfo.dhakaMs + addMin * 60 * 1000);
    const yyyy = td.getUTCFullYear();
    const mo = pad(td.getUTCMonth() + 1);
    const da = pad(td.getUTCDate());
    const hh = td.getUTCHours();
    const mm = td.getUTCMinutes();
    return {
      kind: 'relative',
      dateStr: `${yyyy}-${mo}-${da}`,
      hh,
      mm,
      time24: `${pad(hh)}:${pad(mm)}`
    };
  }

  const clk = findExplicitClockInText(src, timeInfo);
  if (clk) {
    const curTotal = timeInfo.h24 * 60 + timeInfo.minNum;
    const prefixBeforeTime = src.slice(0, clk.index);
    const explicitTomorrow = /(আগামীকাল|কালকে|কাল|tomorrow)/.test(prefixBeforeTime);
    const targetTotal = clk.hh * 60 + clk.mm;
    const dateStr = (explicitTomorrow || targetTotal <= curTotal) ? timeInfo.tomorrowStr : timeInfo.dateStr;
    return {
      kind: 'exact',
      dateStr,
      hh: clk.hh,
      mm: clk.mm,
      time24: `${pad(clk.hh)}:${pad(clk.mm)}`
    };
  }

  return null;
}

function syncSpokenTimeWithTag(reply, tagH, tagM, sched, timeInfo) {
  const mTag = String(reply || '').match(/^(\[ACT:(?:REM|ALARM):[^\]]+\])\s*([\s\S]*)$/);
  if (!mTag) return reply;
  const tagPart = mTag[1];
  let spoken = mTag[2].normalize('NFC').replace(/["“”]/g, '').trim();

  if (sched && sched.kind === 'exact' && /(?:মিনিট|ঘণ্টা|ঘন্টা)\s*পর[ে]?/.test(spoken)) {
    spoken = spoken.replace(/(?:\S+\s+)?(?:মিনিট|ঘণ্টা|ঘন্টা)\s*পর[ে]?/, formatTime12BnAt(tagH, tagM));
  }

  const spokenClk = findExplicitClockInText(spoken, timeInfo);
  if (spokenClk && (spokenClk.hh !== tagH || spokenClk.mm !== tagM)) {
    const start = spokenClk.index;
    const end = start + spokenClk.rawMatch.length;
    if (start >= 0 && end <= spoken.length) {
      spoken = spoken.slice(0, start) + formatTime12BnAt(tagH, tagM) + spoken.slice(end);
    }
  }

  return `${tagPart} ${spoken}`.trim();
}

function fixAlarmReminderTimeGuard(reply, heardText, timeInfo) {
  let r = String(reply || '');
  const pad = (n) => String(n).padStart(2, '0');
  const curTotal = timeInfo.h24 * 60 + timeInfo.minNum;

  const remMatch   = r.match(/\[ACT:REM:(DAILY|\d{4}-\d{2}-\d{2}):(\d{1,2}):(\d{2}):([^\]]+)\]/);
  const alarmMatch = r.match(/\[ACT:ALARM:(DAILY|\d{4}-\d{2}-\d{2}):(\d{1,2}):(\d{2}):(ONCE|DAILY)\]/);
  if (!remMatch && !alarmMatch) return r;

  const sched = parseExactOrOffsetSchedule(heardText, timeInfo);
  const isDailyHeard = /(প্রতিদিন|রোজ|ডেইলি|daily|every\s*day)/i.test(String(heardText || ''));

  let finalH = 0;
  let finalM = 0;

  if (remMatch) {
    let dPart = remMatch[1];
    finalH = Math.max(0, Math.min(23, parseInt(remMatch[2], 10)));
    finalM = Math.max(0, Math.min(59, parseInt(remMatch[3], 10)));
    const txtPart = remMatch[4];
    const daily = isDailyHeard || dPart === 'DAILY';

    if (sched) {
      finalH = sched.hh;
      finalM = sched.mm;
      dPart = daily ? 'DAILY' : sched.dateStr;
    } else if (daily) {
      dPart = 'DAILY';
    } else if (dPart === timeInfo.dateStr && (finalH * 60 + finalM) < curTotal) {
      dPart = timeInfo.tomorrowStr;
    }

    r = r.replace(
      remMatch[0],
      `[ACT:REM:${dPart}:${pad(finalH)}:${pad(finalM)}:${txtPart}]`
    );
  } else if (alarmMatch) {
    let dPart = alarmMatch[1];
    finalH = Math.max(0, Math.min(23, parseInt(alarmMatch[2], 10)));
    finalM = Math.max(0, Math.min(59, parseInt(alarmMatch[3], 10)));
    const daily = isDailyHeard || dPart === 'DAILY' || alarmMatch[4] === 'DAILY';

    if (sched) {
      finalH = sched.hh;
      finalM = sched.mm;
      dPart = daily ? 'DAILY' : sched.dateStr;
    } else if (daily) {
      dPart = 'DAILY';
    } else if (dPart === timeInfo.dateStr && (finalH * 60 + finalM) < curTotal) {
      dPart = timeInfo.tomorrowStr;
    }

    r = r.replace(
      alarmMatch[0],
      `[ACT:ALARM:${dPart}:${pad(finalH)}:${pad(finalM)}:${daily ? 'DAILY' : 'ONCE'}]`
    );
  }

  return syncSpokenTimeWithTag(r, finalH, finalM, sched, timeInfo);
}

// OLED টেক্সট ক্লিনার: "Al likba / Text likhba / lagbe" ছেঁটে ঝকঝকে টাইটেল তৈরি
function cleanOledReminderText(raw) {
  let t = String(raw || '')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/[\[\]"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const leadFiller = /^(?:(?:ar|al|aar|and|o|oikhane|okhane|sekhane|ekhane|tarpor|tate|amar|text|tekste|texte|note|message|msg|reminder|remaindare|title|name)\s+)*(?:likhba|likba|likhbe|likbe|likho|lekho|lekhba|lekha|likha|set\s*koro|set\s*korba|add\s*koro|rakho|rakhba|diyo|bolo|bolba)\s*[:,-]?\s*/i;
  for (let k = 0; k < 3; k++) {
    const next = t.replace(leadFiller, '').trim();
    if (next === t) break;
    t = next;
  }

  t = t.replace(/\s+(?:reminder|set\s*koro|set\s*korba)$/i, '').trim();
  const base = t;
  t = t.replace(/^(?:amar\s+)?pora\s+ache$/i, 'Porashona');
  t = t.replace(/\s+(?:lagbe|hobe|ache|korbo|jabo|jabe|khabo)$/i, '').trim() || base;
  t = t.replace(/^amar\s+/i, '').trim() || base;

  if (!t) return 'Reminder';
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.slice(0, 26).trim();
}

// স্পিকার বাংলা টেক্সট ক্লিনার: "তোমার রিমাইন্ডার। <এখানে> এর সময় হয়েছে।" এর সাথে ১০০% মানানসই করা
function cleanBnReminderText(raw) {
  let t = String(raw || '')
    .normalize('NFC')
    .replace(/[\[\]|"“”।!?]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const leadBn = /^(?:(?:আর|আল|ও|এবং|ওইখানে|ওখানে|সেখানে|এখানে|তাতে|টেক্সট|টেক্সটে|রিমাইন্ডার|রিমাইন্ডারে|নোট|মেসেজ|কথাটা|আমার)\s+)*(?:লিখবা|লিকবা|লিখবে|লিখো|লেখো|লেখবা|লিখা|লেখা|বলবা|বলিও|মনে\s*করিয়ে\s*দিও|সেট\s*করো|সেট\s*করবা)\s*[:,-]?\s*/;
  for (let k = 0; k < 3; k++) {
    const next = t.replace(leadBn, '').trim();
    if (next === t) break;
    t = next;
  }

  t = t
    .replace(/বাইই/g, 'বাইরে')
    .replace(/যাওআ|জাওয়া|জাওআ/g, 'যাওয়া')
    .replace(/খাওআ/g, 'খাওয়া')
    .replace(/\s+রিমাইন্ডার$/g, '')
    .trim();

  const base = t;
  if (/^(?:আমার\s+)?পড়া(?:\s+আছে|\s+লাগবে)?$/.test(t)) {
    t = 'পড়াশোনা';
  } else if (/(?:যাওয়া\s+লাগবে|যেতে\s+হবে|যাবে|যাবো|যাব)$/.test(t)) {
    t = t.replace(/(?:যাওয়া\s+লাগবে|যেতে\s+হবে|যাবে|যাবো|যাব)$/, 'যাওয়া').trim();
  } else if (/(?:খাওয়া\s+লাগবে|খেতে\s+হবে|খাবো|খাব)$/.test(t)) {
    t = t.replace(/(?:খাওয়া\s+লাগবে|খেতে\s+হবে|খাবো|খাব)$/, 'খাওয়া').trim();
  } else if (/(?:করা\s+লাগবে|করতে\s+হবে|করবো|করব)$/.test(t)) {
    t = t.replace(/(?:করা\s+লাগবে|করতে\s+হবে|করবো|করব)$/, 'করা').trim();
  } else if (/(?:পড়তে\s+হবে|পড়তে\s+বসবো|পড়তে\s+বসব|পড়বো|পড়ব)$/.test(t)) {
    t = t.replace(/(?:পড়তে\s+হবে|পড়তে\s+বসবো|পড়তে\s+বসব|পড়বো|পড়ব)$/, 'পড়াশোনা').trim();
  } else {
    t = t.replace(/\s+(?:আছে|লাগবে|হবে)$/, '').trim() || base;
  }

  t = t.replace(/^আমার\s+/, '').trim() || base;
  return t.slice(0, 54).trim();
}

function sanitizeReminderTag(reply, supportsDualRem) {
  const r = String(reply || '');
  if (!r.includes('[ACT:REM:')) return r;
  return r.replace(/\[ACT:REM:([^:\]]+):(\d{1,2}:\d{2}):([^\]]+)\]/, (_, datePart, timePart, rawText) => {
    const parts = String(rawText || '').split('|');
    const oledTxt = cleanOledReminderText(parts[0]);

    if (!supportsDualRem) {
      return `[ACT:REM:${datePart}:${timePart}:${oledTxt}]`;
    }

    const bnTxt = cleanBnReminderText(parts[1] || '');
    if (!bnTxt || isCorruptedHindi(bnTxt)) {
      return `[ACT:REM:${datePart}:${timePart}:${oledTxt}]`;
    }
    return `[ACT:REM:${datePart}:${timePart}:${oledTxt}|${bnTxt}]`;
  });
}

function fixGoodNightGuard(reply, heardText) {
  const r = String(reply || '').trim();
  const h = normText(heardText).trim();
  if (!h || r.includes('[ACT:')) return r;
  const exclude = /(ব্যানার|স্ক্রিনে|লেখ|লিখ|গল্প|মেসেজ|কেন|আসে\s*না|হয়\s*না|গান|কবিতা|অ্যালার্ম|এলার্ম|রিমাইন্ডার)/i;
  if (exclude.test(h)) return r;

  if (/(গুড\s*নাইট|শুভ\s*রাত্রি|good\s*night|ঘুমিয়ে\s*যাও|ঘুমায়\s*যাও|ঘুমিয়ে\s*পড়|ঘুমাও|go\s*to\s*sleep)/i.test(h)) {
    const cleanText = r.replace(/^\[[A-Z_]+\]\s*/i, '').trim() || 'শুভ রাত্রি, আমি এখন ঘুমিয়ে পড়ছি।';
    return `[ACT:SLEEP] ${cleanText}`;
  }
  return r;
}

function fixFlipClockGuard(reply, heardText) {
  const r = String(reply || '').trim();
  const h = normText(heardText).trim();
  if (!h) return r;
  const exclude = /(কী|কি|কেন|কত|দাম|ব্যানার|স্ক্রিনে\s*লেখ|গল্প|ভিডিও|ছবি|কিনব|কোথায়|বন্ধ|অফ|close|stop|off)/i;
  if (exclude.test(h)) return r;

  if (/(ফ্লিপ\s*ক্লক|ফিলিপ\s*ক্লক|ডেস্ক\s*ক্লক|ডেক্স\s*ক্লক|flip\s*clock|desk\s*clock)/i.test(h)) {
    if (!r.includes('[ACT:') || r.startsWith('[ACT:CLOCK]')) {
      return '[ACT:FLIPCLOCK] ফ্লিপ ক্লক চালু করছি।';
    }
  }
  return r;
}

function enforceBalancedCommandGuard(reply, heardText, timeInfo, supportsDualRem) {
  let r = String(reply || '').trim();
  r = fixFocusDurationGuard(r, heardText);
  r = fixTimerDurationGuard(r, heardText);
  r = fixAlarmReminderTimeGuard(r, heardText, timeInfo);
  r = sanitizeReminderTag(r, supportsDualRem);
  r = fixFlipClockGuard(r, heardText);
  r = fixGoodNightGuard(r, heardText);

  const h = normText(heardText).trim();
  if (!h || r.includes('[ACT:')) return r;

  const nonGameContext = /(ভিডিও|অ্যাপ|আইডি|ফলোয়ার|ট্রেন্ড|ভাইরাল|ইতিহাস|দাম|টাকা|কবে|কোথায়|বিলুপ্ত|ব্যানার|স্ক্রিনে\s*লেখ|গল্প|ধাঁধা|video|tiktok\s*app|account|history|price)/i;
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
  if (/(কয়েন\s*টস|টস\s*কর|coin\s*toss|flip\s*a?\s*coin|হেড\s*(না|অর|or)\s*টেইল)/i.test(h) && !/(কী|কি|কেন|কত)/i.test(h)) {
    return '[ACT:GAME:COIN] কয়েন টস করছি!';
  }
  if (/(গেম\s*মেনু|গেমস\s*মেনু|গেম\s*খেল|গেমস\s*খেল|গেম\s*চালু|গেমস\s*চালু|গেম\s*ওপেন|open\s*games|play\s*a?\s*game)/i.test(h) &&
      !/(কোন|কী|কি|কয়টা|আছে|নাম)/i.test(h)) {
    return '[ACT:GAMES] গেমস মেনু খুলে দিচ্ছি!';
  }

  return r;
}

const LIVE_TRIGGERS = /(আজ|আজকে|এখন|বর্তমান|সর্বশেষ|লেটেস্ট|নিউজ|খবর|দাম|প্রাইস|টাকা|প্রধান\s*মন্ত্রী|মন্ত্রী|প্রধান\s*উপদেষ্টা|উপদেষ্টা|রাষ্ট্র\s*পতি|প্রেসিডেন্ট|সরকার|নির্বাচন|ভোট|খেলা|ম্যাচ|স্কোর|ক্রিকেট|ফুটবল|বিশ্বকাপ|আইফোন|iphone|samsung|কিবোর্ড|মডেল|ব্র্যান্ড|ডলার|কারেন্সি|রেট|এক্সচেঞ্জ|রিয়াল|দিরহাম|পাউন্ড|ইউরো|রুপি|সোনা|সোনার|স্বর্ণ|স্বর্ণের|বাজারে|নতুন|আপডেট|2025|2026|2027|price|latest|news|current|today|score|match|who is|prime\s*minister|chief\s*adviser|president|currency|exchange|rate|usd|bdt|gold|bitcoin|crypto)/i;

function needsBackupSearch(text, historyText, rollingMem) {
  const t = normText(text).trim();
  if (!t) return false;
  const skipLocal = /(অ্যালার্ম|এলার্ম|alarm|রিমাইন্ডার|reminder|মনে\s*করিয়ে|মিনিট|মিনিটে|ঘণ্টা|ঘন্টা|টাইমার|timer|ফোকাস|focus|ভলিউম|volume|ব্রাইটনেস|brightness|ফ্লিপ\s*ক্লক|ফিলিপ\s*ক্লক|ডেস্ক\s*ক্লক|ডেক্স\s*ক্লক|flip\s*clock|desk\s*clock|সময়\s*কত|কয়টা\s*বাজে|আবহাওয়া|weather|গেম|game|টিকট্যাক|টিকটক\s*ট|কাটাকুটি|রক\s*পেপার|ডাইনো|ফ্ল্যাপি|কয়েন|ঘুমা|গুড\s*নাইট|শুভ\s*রাত্রি|good\s*night|sleep|ইন্ট্রো|intro|তোমার নাম|কে বানিয়েছে|বানাইছে|নির্মাতা|ধাঁধা|গল্প|কবিতা|জোকস|কৌতুক|স্ক্রিনে লেখ|ব্যানার|ওলেট)/i;
  if (skipLocal.test(t)) return false;
  if (LIVE_TRIGGERS.test(t)) return true;

  // সম্পূর্ণ আলাদা শব্দ হিসেবে ফলো-আপ কিউ (যাতে "পড়াশোনা"-র ভেতরের "না" ম্যাচ না করে)
  const followUpCue = /(?:^|[\s,।?!])(না|নাই|বলি নাই|বলছি|বলেছি|ওটা|সেটা|এটা|ওর|তার|কত|আবার)(?:$|[\s,।?!])/;
  if (followUpCue.test(t) && (LIVE_TRIGGERS.test(normText(historyText)) || LIVE_TRIGGERS.test(normText(rollingMem)))) {
    return true;
  }
  return false;
}

function fastInstantSearchQuery(userText, timeInfo) {
  const t = normText(userText);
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
    if (Date.now() >= geminiDeadlineMs - 800) break;
    let hitPlain429 = 0;

    for (let mIdx = 0; mIdx < models.length; mIdx++) {
      const model = models[mIdx];
      if (Date.now() >= geminiDeadlineMs - 800) break;

      const parts = wavBuffer
        ? [
            { inline_data: { mime_type: 'audio/wav', data: wavBuffer.toString('base64') } },
            { text: sysPrompt }
          ]
        : [{ text: `${sysPrompt}\n\nUser says: ${userText}` }];

      let thinkMode = Object.prototype.hasOwnProperty.call(modelThinkCache, model)
        ? modelThinkCache[model]
        : 0;

      for (const useSearch of toolModes) {
        for (let attempt = 0; attempt < 3; attempt++) {
          const left = geminiDeadlineMs - Date.now();
          if (left < 800) break;

          const baseCap = mIdx === 0 ? (useSearch ? 3800 : 3900) : (useSearch ? 2400 : 2200);
          const callTimeout = Math.min(baseCap, left);

          try {
            const genCfg = { maxOutputTokens: 850, temperature: 0.2 };
            if (thinkMode === 0) {
              genCfg.thinkingConfig = { thinkingBudget: 0 };
            } else if (thinkMode === 1) {
              genCfg.thinkingConfig = { thinkingLevel: 'MINIMAL' };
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
                signal: AbortSignal.timeout(Math.max(900, callTimeout))
              }
            );

            if (resp.status === 429) {
              lastErr = '429';
              if (useSearch) break;
              hitPlain429++;
              break;
            }
            if (resp.status === 400) {
              if (thinkMode < 2) {
                thinkMode++;
                modelThinkCache[model] = thinkMode;
                continue;
              }
              lastErr = useSearch ? '400g' : '400';
              break;
            }
            if (!resp.ok) {
              lastErr = String(resp.status);
              break;
            }

            modelThinkCache[model] = thinkMode;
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
            lastErr = 'empty';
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
  const models = (deadlineMs - Date.now() >= 4500)
    ? ['whisper-large-v3', 'whisper-large-v3-turbo']
    : ['whisper-large-v3-turbo', 'whisper-large-v3'];
  let sttAttempted = false;

  for (let i = 0; i < groqKeys.length; i++) {
    if (Date.now() >= deadlineMs - 900) break;
    let hit429 = 0;
    for (const model of models) {
      const left = deadlineMs - Date.now();
      if (left < 900) break;
      try {
        const form = new FormData();
        form.append('file', new Blob([cleanWavBuf], { type: 'audio/wav' }), 'audio.wav');
        form.append('model', model);
        form.append('language', 'bn');
        form.append('temperature', '0');
        form.append(
          'prompt',
          'ইমবট, রিমাইন্ডার সেট করো, মনে করিয়ে দিও, আমার পড়া আছে, পড়াশোনা, বাইরে যাওয়া লাগবে, ওষুধ খাওয়া, আম্মুকে কল করা, ছয়টা, সাতটা, আটটা, নয়টা, দশটা, এগারোটা, বারোটা, মিনিটে, মিনিট পরে, পিএম, এএম, সকাল, দুপুর, বিকাল, সন্ধ্যা, রাত, অ্যালার্ম দাও, প্রতিদিন, ফ্লিপ ক্লক, গুড নাইট, টিকট্যাকটো, টাইমার, ফোকাস মোড।'
        );

        const capMs = model === 'whisper-large-v3' ? 2300 : 1600;
        const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${groqKeys[i]}` },
          body: form,
          signal: AbortSignal.timeout(Math.min(capMs, left - 200))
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
    if (left < 2200) break;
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
          max_tokens: 160,
          temperature: 0
        }),
        signal: AbortSignal.timeout(Math.min(1200, left - 1100))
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
        signal: AbortSignal.timeout(Math.min(2200, left - 400))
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
        signal: AbortSignal.timeout(Math.min(1400, left - 300))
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
  const models = (deadlineMs - Date.now() < 2400)
    ? ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']
    : ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
  let lastErr = 'ok';

  for (let i = 0; i < groqKeys.length; i++) {
    if (groq429.includes(i)) continue;
    if (Date.now() >= deadlineMs - 700) break;
    let hit429 = 0;

    for (const model of models) {
      let useEffort = true;
      for (let attempt = 0; attempt < 2; attempt++) {
        const left = deadlineMs - Date.now();
        if (left < 700) break;
        try {
          const payload = {
            model,
            messages: [
              { role: 'system', content: sysPrompt },
              { role: 'user', content: userText }
            ],
            max_tokens: 900,
            temperature: 0.25
          };
          if (useEffort) payload.reasoning_effort = 'low';

          const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKeys[i]}` },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(Math.min(2800, left - 100))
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
        version: '3.7.1',
        dhaka_time: timeInfo.full
      })
    );
  }

  if (req.method !== 'POST') {
    return res.status(405).send(JSON.stringify({ ok: false, reply: 'Method Not Allowed' }));
  }

  const startMs = Date.now();
  const deadlineMs = startMs + 9400;
  const geminiDeadlineMs = groqKeysCountSafe(req.headers['x-groq-keys']) > 0 ? startMs + 6000 : deadlineMs;

  try {
    const mode = String(req.headers['x-mode'] || 'text').toLowerCase();
    const isAudio = mode === 'audio';
    const supportsDualRem = String(req.headers['x-rem-bn'] || '') === '1';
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

    // ১. জিরো-থিংক ফাস্ট Gemini প্রাইমারি
    if (geminiKeys.length > 0) {
      const gemPrompt = buildSystemPrompt(timeInfo, status, '', historyText, rollingMem, isAudio, supportsDualRem);
      const trySearchFirst = isAudio ? false : needsBackupSearch(userText, historyText, rollingMem);
      const g = await askGeminiPrimary(gemPrompt, userText, cleanWav, geminiKeys, trySearchFirst, geminiDeadlineMs);
      gemIdx = g.gemIdx;
      gem429 = g.gem429;
      gErr = g.lastErr;

      if (g.rawText) {
        const parsed = parseStructuredOutput(g.rawText, userText, rollingMem);
        if (parsed.reply) {
          if (!isCorruptedHindi(parsed.reply)) {
            finalTranscript = parsed.heard || userText;
            finalReply = enforceBalancedCommandGuard(parsed.reply, finalTranscript, timeInfo, supportsDualRem);
            finalMem = parsed.mem || rollingMem;
            engine = 'gemini';
            searchSource = g.searchSource;
          } else {
            gErr = 'hi';
          }
        }
      }
    }

    // ২. লাইভ তথ্য লাগলে তবেই দ্রুত ওয়েব সার্চ রিফ্রেশ
    if (
      finalReply &&
      !finalReply.includes('[ACT:') &&
      searchSource === 'none' &&
      finalTranscript &&
      needsBackupSearch(finalTranscript, historyText, rollingMem) &&
      Date.now() < deadlineMs - 2000
    ) {
      let refreshed = false;

      if (gemIdx >= 0 && geminiKeys[gemIdx] && Date.now() < deadlineMs - 2400) {
        const searchPrompt = buildSystemPrompt(timeInfo, status, '', historyText, rollingMem, false, supportsDualRem);
        const rg = await askGeminiPrimary(searchPrompt, finalTranscript, null, [geminiKeys[gemIdx]], true, deadlineMs);
        if (rg.rawText && rg.searchSource === 'google') {
          const reparsed = parseStructuredOutput(rg.rawText, finalTranscript, finalMem);
          if (reparsed.reply && !isCorruptedHindi(reparsed.reply)) {
            finalReply = enforceBalancedCommandGuard(reparsed.reply, finalTranscript, timeInfo, supportsDualRem);
            finalMem = reparsed.mem || finalMem;
            searchSource = 'google';
            refreshed = true;
          }
        }
      }

      if (!refreshed && Date.now() < deadlineMs - 1800) {
        const sq = await buildBackupSearchQuery(finalTranscript, historyText, rollingMem, timeInfo, groqKeys, groq429, deadlineMs);
        const sr = await runBackupSearch(sq, finalTranscript, timeInfo, tavilyKeys, deadlineMs);
        if (sr.tav429.length) tav429 = sr.tav429;
        if (sr.context) {
          const freshPrompt = buildSystemPrompt(timeInfo, status, sr.context, historyText, rollingMem, false, supportsDualRem);
          let refreshedRaw = '';
          if (gemIdx >= 0 && geminiKeys[gemIdx]) {
            const rg = await askGeminiPrimary(freshPrompt, finalTranscript, null, [geminiKeys[gemIdx]], false, deadlineMs);
            refreshedRaw = rg.rawText;
          }
          if (!refreshedRaw && groqKeys.length > 0) {
            const rq = await askGroqBackup(freshPrompt, finalTranscript, groqKeys, groq429, deadlineMs);
            if (rq.groqIdx !== -1) groqIdx = rq.groqIdx;
            groq429 = rq.groq429;
            refreshedRaw = rq.rawText;
          }
          if (refreshedRaw) {
            const reparsed = parseStructuredOutput(refreshedRaw, finalTranscript, finalMem);
            if (reparsed.reply && !isCorruptedHindi(reparsed.reply)) {
              finalReply = enforceBalancedCommandGuard(reparsed.reply, finalTranscript, timeInfo, supportsDualRem);
              finalMem = reparsed.mem || finalMem;
              searchSource = sr.source;
              tavIdx = sr.tavIdx;
            }
          }
        }
      }
    }

    // ৩. ফাস্ট Groq ব্যাকআপ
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

        const groqPrompt = buildSystemPrompt(timeInfo, status, searchCtx, historyText, rollingMem, false, supportsDualRem);
        const q = await askGroqBackup(groqPrompt, userText, groqKeys, groq429, deadlineMs);
        if (q.groqIdx !== -1) groqIdx = q.groqIdx;
        groq429 = q.groq429;
        qErr = q.lastErr;

        if (q.rawText) {
          const parsed = parseStructuredOutput(q.rawText, userText, rollingMem);
          if (parsed.reply) {
            finalTranscript = parsed.heard || userText;
            finalReply = enforceBalancedCommandGuard(parsed.reply, finalTranscript, timeInfo, supportsDualRem);
            finalMem = parsed.mem || rollingMem;
            engine = 'groq';
            if (geminiKeys.length > 0) searchSource = `${searchSource}|g:${gErr}`;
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
            search: `none|g:${gErr}`,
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
