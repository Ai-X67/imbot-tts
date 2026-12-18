// IMBOT Cloud Engine v4.0 — Audio DSP Filter + Silence Trim + Smart Bangla Intent Refinement + Deterministic 12h Time Sync

// ====== টাইমিং বাজেট (Vercel ১০s লিমিটেও নিরাপদ; বড় প্ল্যান হলে 13500 / 9000 করা যাবে) ======
const TOTAL_DEADLINE_MS   = 9500;
const GEMINI_BUDGET_MS    = 6300;
const FLASH_LITE_CAP_MS   = 3300;
const FLASH_CAP_MS        = 4800;
// =========================================================================================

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

const HINDI_CHAR_RE = /[\u0900-\u0963\u0966-\u097F]/g;
const HAS_BANGLA_RE = /[\u0980-\u09FF]/;
const VALID_EMOTIONS = new Set([
  'HAPPY', 'LAUGH', 'LOVE', 'SHY', 'WINK', 'AMAZED', 'SHOCKED',
  'CONFUSED', 'ANGRY', 'SAD', 'COOL', 'HOT', 'SHIVER', 'DIZZY'
]);

const modelThinkCache = {};

function normBn(s) {
  return String(s || '')
    .normalize('NFC')
    .replace(/\u09AF\u09BC/g, '\u09DF')
    .replace(/\u09A1\u09BC/g, '\u09DC')
    .replace(/\u09A2\u09BC/g, '\u09DD');
}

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

function normText(s) {
  return bnToEnDigits(normBn(s)).toLowerCase();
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
  const sampleRate = rawBuf.length >= 8 ? (rawBuf.readUInt32LE(4) || 16000) : 16000;
  const declaredSamples = rawBuf.length >= 12 ? rawBuf.readUInt32LE(8) : 0;
  const payloadLen = Math.max(0, rawBuf.length - 12);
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

function extractSamplesAndRate(rawBuf) {
  if (!rawBuf || rawBuf.length < 16) return null;
  const magic = rawBuf.toString('ascii', 0, 4);

  if (magic === 'IMAD') {
    return decodeImaAdpcmSamples(rawBuf);
  }

  if (magic === 'RIFF' && rawBuf.length >= 44 && rawBuf.toString('ascii', 8, 12) === 'WAVE') {
    let pos = 12;
    let audioFormat = 1;
    let channels = 1;
    let sampleRate = 16000;
    let bitsPerSample = 16;
    let dataOffset = -1;
    let dataSize = 0;

    while (pos + 8 <= rawBuf.length) {
      const id = rawBuf.toString('ascii', pos, pos + 4);
      const sz = rawBuf.readUInt32LE(pos + 4);
      const next = pos + 8 + sz + (sz & 1);
      if (id === 'fmt ' && pos + 24 <= rawBuf.length && sz >= 16) {
        audioFormat = rawBuf.readUInt16LE(pos + 8);
        channels = Math.max(1, rawBuf.readUInt16LE(pos + 10));
        sampleRate = rawBuf.readUInt32LE(pos + 12) || 16000;
        bitsPerSample = rawBuf.readUInt16LE(pos + 22) || 16;
      } else if (id === 'data') {
        dataOffset = pos + 8;
        dataSize = Math.min(sz, rawBuf.length - dataOffset);
        break;
      }
      if (next <= pos) break;
      pos = next;
    }

    if (dataOffset < 0 || dataSize <= 0) return null;

    if (audioFormat === 7) {
      const totalFrames = Math.floor(dataSize / channels);
      const samples = new Int16Array(totalFrames);
      for (let i = 0; i < totalFrames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += muLawToLinear(rawBuf[dataOffset + i * channels + c]);
        samples[i] = Math.round(sum / channels);
      }
      return { samples, sampleRate };
    }

    if (audioFormat === 1 && bitsPerSample === 16) {
      const bytesPerFrame = 2 * channels;
      const totalFrames = Math.floor(dataSize / bytesPerFrame);
      const samples = new Int16Array(totalFrames);
      for (let i = 0; i < totalFrames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) {
          sum += rawBuf.readInt16LE(dataOffset + i * bytesPerFrame + c * 2);
        }
        samples[i] = Math.round(sum / channels);
      }
      return { samples, sampleRate };
    }
  }

  return null;
}

// সার্ভার-সাইড DSP: DC রিমুভ + 100Hz হাই-পাস ফিল্টার + সেফ সাইলেন্স ট্রিম + জেন্টল RMS লেভেলিং (নো AGC পাম্পিং)
function preprocessAudioToCleanWav(rawBuf) {
  const dec = extractSamplesAndRate(rawBuf);
  if (!dec || !dec.samples || dec.samples.length < 200) {
    return { wav: rawBuf, info: 'pass' };
  }

  const { samples, sampleRate } = dec;
  const origSec = samples.length / sampleRate;

  // ১. DC অফসেট ও 100Hz হাই-পাস ফিল্টার (রুমের গুমগুম শব্দ ও স্টার্টআপ DC ড্রিফ্ট কমানোর জন্য)
  const hpfAlpha = 1.0 / (1.0 + (2.0 * Math.PI * 100.0) / sampleRate);
  const filtered = new Float32Array(samples.length);
  let prevX = samples[0];
  let prevY = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const y = hpfAlpha * (prevY + x - prevX);
    prevX = x;
    prevY = y;
    filtered[i] = y;
  }

  // ২. ২০তম পার্সেন্টাইল ফ্রেম RMS ধরে আসল নয়েজ ফ্লোর নির্ণয় ও শুরুর/শেষের বাড়তি নীরবতা ট্রিম
  const frameLen = Math.max(80, Math.floor(sampleRate * 0.01)); // ১০ms ফ্রেম
  const numFrames = Math.floor(filtered.length / frameLen);
  let startIdx = 0;
  let endIdx = filtered.length;
  let activeThreshold = 320;
  let frameRmsArr = null;

  if (numFrames >= 25) {
    frameRmsArr = new Float32Array(numFrames);
    for (let f = 0; f < numFrames; f++) {
      let sq = 0;
      const base = f * frameLen;
      for (let j = 0; j < frameLen; j++) {
        const v = filtered[base + j];
        sq += v * v;
      }
      frameRmsArr[f] = Math.sqrt(sq / frameLen);
    }

    const sorted = Array.from(frameRmsArr).sort((a, b) => a - b);
    const noiseRms = sorted[Math.floor(sorted.length * 0.2)] || 120;
    activeThreshold = Math.max(noiseRms * 2.5, 320);

    let firstActive = -1;
    let lastActive = -1;
    for (let f = 0; f < numFrames; f++) {
      if (frameRmsArr[f] >= activeThreshold) {
        if (firstActive === -1) firstActive = f;
        lastActive = f;
      }
    }

    if (firstActive !== -1 && lastActive > firstActive) {
      const prePadFrames = 22;  // ২২০ms সেফ মার্জিন
      const postPadFrames = 25; // ২৫০ms সেফ মার্জিন
      const sFrame = Math.max(0, firstActive - prePadFrames);
      const eFrame = Math.min(numFrames, lastActive + postPadFrames + 1);
      const candLen = (eFrame - sFrame) * frameLen;
      if (candLen >= Math.floor(sampleRate * 0.55)) {
        startIdx = sFrame * frameLen;
        endIdx = eFrame * frameLen;
      }
    }
  }

  const outLen = endIdx - startIdx;
  const trimSec = outLen / sampleRate;

  // ৩. জেন্টল RMS লেভেলিং (পিক-সেফ সিলিং ২৬০০০, সর্বোচ্চ ৩.৫x — কোনো হার্ড ক্লিপিং বা tanh নয়)
  let peak = 0;
  let activeSq = 0;
  let activeCnt = 0;
  let allSq = 0;
  for (let i = startIdx; i < endIdx; i++) {
    const v = filtered[i];
    const av = Math.abs(v);
    if (av > peak) peak = av;
    allSq += v * v;
    if (av > activeThreshold * 0.8) {
      activeSq += v * v;
      activeCnt++;
    }
  }

  const activeRms = activeCnt > 200
    ? Math.sqrt(activeSq / activeCnt)
    : Math.sqrt(allSq / Math.max(1, outLen));

  let gain = activeRms > 80 ? 5200 / activeRms : 1.0;
  if (peak > 1 && gain * peak > 26000) gain = 26000 / peak;
  if (gain > 3.5) gain = 3.5;
  if (gain < 0.7) gain = 0.7;

  const pcmBytes = outLen * 2;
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

  for (let i = 0; i < outLen; i++) {
    let s = Math.round(filtered[startIdx + i] * gain);
    if (s > 32767) s = 32767;
    else if (s < -32768) s = -32768;
    out.writeInt16LE(s, 44 + i * 2);
  }

  return {
    wav: out,
    info: `${Math.round(sampleRate / 1000)}kHz ${origSec.toFixed(1)}s->${trimSec.toFixed(1)}s g=${gain.toFixed(2)}x`
  };
}

function buildSystemPrompt(timeInfo, status, searchContext, historyText, rollingMem, isNativeAudio, supportsDualRem, jsonMode) {
  const ctxLines = [
    `Now(Dhaka): ${timeInfo.full} | Today=${timeInfo.dateStr} | Tomorrow=${timeInfo.tomorrowStr}`,
    `Device: City=${status.city}, Weather=${status.weather}, Bat=${status.bat}, Vol=${status.vol}%, Bright=${status.bright}%`
  ];
  if (rollingMem) ctxLines.push(`Memory: ${rollingMem}`);
  if (historyText) ctxLines.push(`Recent:\n${historyText}`);
  if (searchContext) ctxLines.push(`LIVE WEB RESULTS (${timeInfo.dateStr} — TRUST THESE):\n${searchContext}`);

  const coreRules = `You are IMBOT (ইমবট), a warm, intelligent personal Bangla desktop AI assistant for Bangladesh.
RULES:
1) BANGLA SCRIPT LOCK: Write Bangla ONLY in standard Bengali script (বাংলা অক্ষর) plus natural English words (reminder, alarm, timer, Flip Clock, PM, AM, OLED). NEVER output Hindi/Devanagari script!
2) Identity: Name is "ইমবট". Mention creator ("আমাকে আল ইমরান বানিয়েছেন।") ONLY if explicitly asked who built/made you.
3) Tone: Natural, polished Bangladeshi Bangla ("তুমি/বলো", NEVER "আপনি/বাডি/বন্ধু"). Plain spoken text only (no *, #, markdown, or parenthetical 24h times like (21:58)).
4) ${isNativeAudio ? 'Listen carefully to the FULL audio from start to finish, paying special attention to Bengali clock numbers and the intended task.' : 'The user input came from STT and may contain mild phonetic mistakes. Use full-sentence context to infer the TRUE intended Bangladeshi Bangla meaning before acting — never blindly parrot obvious STT gibberish.'}
5) Time Rules:
   - Exact clock time (e.g. "রাত ৮টা ১৯ মিনিটে", "সন্ধ্যা সাড়ে ৭টায়"): set exact 24h HH:MM. If period/AM/PM is omitted, pick the next upcoming occurrence after ${timeInfo.time24}. Always speak 12-hour Bangla time in reply (NEVER 24h numbers like ১৯টা or ২১:৫৮).
   - Relative time ONLY when user specifies a duration after now (e.g. "১০ মিনিট পরে", "১ ঘণ্টা পর"): add to ${timeInfo.time24}. If user only says vague "একটু পরে" without any number, set intent="CHAT", emotion="CONFUSED", and politely ask how many minutes/what exact time they want.
   - সকাল/ভোর=AM, দুপুর=12-16, বিকাল/সন্ধ্যা=PM, রাত ১-৪=01-04, রাত ৭-১১=19-23, রাত ১২টা=00:00.
6) Smart Assistant Reminders (works even if user speaks casually WITHOUT saying "লিখবা"):
   - Distill the core task from natural speech ("আমার একটু পরে রান্না করা লাগবে", "রাত ৮টায় আমার একটা কাজ আছে", "বাইরে যাব", "পড়া আছে"). NEVER include command/filler words ("লিখবা/টেক্সটে/আমার/রিমাইন্ডার/সেট করো/মনে করিয়ে দিও").
   - "oled": neat Title Case Banglish/English (max 24 ASCII chars, e.g. "Ranna", "Jaruri Kaj", "Porashona", "Baire Jaowa", "Oshudh Khaowa", "Ammuke Call").
   - "bn_voice": polished Bangla noun/gerund phrase (max 22 Bangla chars, NO trailing "আছে/লাগবে/হবে/করবো") designed to sound natural inside "তোমার রিমাইন্ডার। <bn_voice> এর সময় হয়েছে।" (e.g. "রান্না করা", "জরুরি কাজ", "পড়াশোনা", "বাইরে যাওয়া", "ওষুধ খাওয়া").
   - In "reply", always confirm warmly WITH the exact 12-hour Bangla time and polished task name (e.g. "ঠিক আছে, রাত ৮টা ১৯ মিনিটে বাইরে যাওয়ার রিমাইন্ডার সেট করে দিয়েছি।").
7) Length: 1-2 crisp Bangla sentences normally; 4-7 complete sentences for stories/poems/riddles/detailed explanations.
${ctxLines.join('\n')}`;

  if (jsonMode) {
    return `${coreRules}

INTENTS (default "CHAT" unless user clearly requests a device action):
- "CHAT": chat/Q&A ("emotion": HAPPY|LAUGH|LOVE|SHY|WINK|AMAZED|SHOCKED|CONFUSED|ANGRY|SAD|COOL|HOT|SHIVER|DIZZY)
- "REM": set reminder ("date":"YYYY-MM-DD" or "DAILY", "time":"HH:MM" 24h, "repeat":"ONCE"|"DAILY", "oled", "bn_voice")
- "REM_OFF": clear all reminders
- "ALARM": set alarm ("date", "time":"HH:MM", "repeat":"ONCE"|"DAILY")
- "ALARM_OFF": cancel all alarms | "ALARM_DEL": delete one alarm ("time":"HH:MM")
- "TIMER": countdown in SECONDS ("val":"60") | "TIMER_OFF"
- "FOCUS": focus mode in MINUTES ONLY ("val":"25") | "FOCUS_OFF"
- "VOL": "val":"UP"|"DOWN"|"MAX"|"LOW"
- "BRIGHT": "val":"UP"|"DOWN"|"MAX"|"LOW"|"10".."100"
- "GAMES" | "GAME_TTT" | "GAME_RPS" | "GAME_DINO" | "GAME_FLAPPY" | "GAME_COIN"
- "FLIPCLOCK" | "CLOCK" | "WEATHER" | "INTRO" | "SLEEP"
- "TEXT": scroll OLED banner ("val": clean ASCII Banglish max 90 chars)

OUTPUT ONLY ONE VALID JSON OBJECT (no markdown, no extra text):
{"heard":"<refined Bangla transcript>","mem":"<short English memory max 16 words>","intent":"CHAT","date":"","time":"","repeat":"ONCE","oled":"","bn_voice":"","val":"","emotion":"HAPPY","reply":"<natural polished Bangla spoken response without any [TAG]>"}`;
  }

  const remTag = supportsDualRem
    ? `[ACT:REM:YYYY-MM-DD:HH:MM:OledTitle|বাংলা কাজ]`
    : `[ACT:REM:YYYY-MM-DD:HH:MM:OledTitle]`;

  return `${coreRules}

Start REPLY with ONE tag: [HAPPY]/[LAUGH]/[LOVE]/[SHY]/[WINK]/[AMAZED]/[SHOCKED]/[CONFUSED]/[ANGRY]/[SAD]/[COOL]/[HOT]/[SHIVER]/[DIZZY] OR device tag (${remTag}, [ACT:REM:OFF], [ACT:ALARM:YYYY-MM-DD:HH:MM:ONCE], [ACT:ALARM:DAILY:HH:MM:DAILY], [ACT:ALARM:OFF], [ACT:TIMER:SEC], [ACT:FOCUS:MIN], [ACT:FLIPCLOCK], [ACT:CLOCK], [ACT:WEATHER], [ACT:SLEEP], [ACT:TEXT:BANGLISH], [ACT:GAMES], [ACT:GAME:TTT/RPS/DINO/FLAPPY/COIN], [ACT:VOL:UP/DOWN/MAX/LOW], [ACT:BRIGHT:UP/DOWN/MAX/LOW/NN]).

STRICT 3-LINE FORMAT:
HEARD: <Bangla transcription>
MEM: <short English memory max 16 words>
REPLY: <[TAG] natural polished Bangla response>`;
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
  'ছাব্বিশ': 26, 'সাতাশ': 27, 'আটাশ': 28, 'আঠাইস': 28, 'ঊনত্রিশ': 29, 'উনত্রিশ': 29,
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

const BN_NUM_MAP_NORM = {};
for (const [k, v] of Object.entries(BN_NUM_MAP)) {
  BN_NUM_MAP_NORM[normBn(k)] = v;
}

const NUM_WORD_PAT = `(\\d+(?:\\.\\d+)?|${Object.keys(BN_NUM_MAP_NORM)
  .sort((a, b) => b.length - a.length)
  .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|')})`;

function parseNumberWordOrDigit(tok) {
  const t = normText(tok).trim();
  if (/^\d+(?:\.\d+)?$/.test(t)) return parseFloat(t);
  return Object.prototype.hasOwnProperty.call(BN_NUM_MAP_NORM, t) ? BN_NUM_MAP_NORM[t] : null;
}

function normalizeAmPm(tok) {
  const t = normBn(tok).toLowerCase().replace(/[\s.]/g, '');
  if (t === 'am' || t === 'এএম') return 'am';
  if (t === 'pm' || t === 'পিএম') return 'pm';
  return '';
}

function resolve24Hour(rawH, rawM, period, rawAmPm, curTotal) {
  const ampm = normalizeAmPm(rawAmPm);
  let h24 = rawH;
  if (rawH <= 12) {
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

  const digitClockRe = new RegExp(
    normBn('(?:(সকাল|ভোর|দুপুর|বিকাল|বিকেল|সন্ধ্যা|সন্ধে|রাত)\\s*)?(\\d{1,2})\\s*:\\s*(\\d{2})(?:[,\\s]*(am|pm|এ\\.?\\s*এম\\.?|পি\\.?\\s*এম\\.?)(?![a-z\\u0980-\\u09FF]))?'),
    'g'
  );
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
    normBn(`(?:(সকাল|ভোর|দুপুর|বিকাল|বিকেল|সন্ধ্যা|সন্ধে|রাত)\\s+)?(?:(সাড়ে|সোয়া|পৌনে)\\s+)?${NUM_WORD_PAT}\\s*(টায়|টার|টাতে|টা)(?![\\u0980-\\u09FF])(?:\\s*(বাজে|বাজলে))?(?:\\s*${NUM_WORD_PAT}(?!\\s*(?:টা|টি|জন|বার))(?:\\s*(মিনিট|মিনিটে|মিনিটের|মি\\.?)|\\s*(-?এ)(?![\\u0980-\\u09FF]))?)?(?:[,\\s]*(am|pm|এ\\.?\\s*এম\\.?|পি\\.?\\s*এম\\.?)(?![a-z\\u0980-\\u09FF]))?`),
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

    let rawH = parseNumberWordOrDigit(hTok);
    if (rawH === null || !Number.isInteger(rawH) || rawH < 0 || rawH > 23) continue;

    const hasExplicitTa = taForm !== 'টা';
    const bareMinuteNum = mTok ? parseNumberWordOrDigit(mTok) : null;
    const isBareHrMin = (bareMinuteNum !== null && Number.isInteger(bareMinuteNum) && bareMinuteNum >= 1 && bareMinuteNum <= 59 && rawH >= 1 && rawH <= 12 && (rawH !== 1 || bareMinuteNum >= 5));
    const isRealClock = Boolean(period || frac || hasExplicitTa || baje || ampm || (mTok && mUnit) || isBareHrMin);
    if (!isRealClock) continue;

    let rawM = 0;
    if (frac === normBn('সাড়ে')) rawM = 30;
    else if (frac === normBn('সোয়া')) rawM = 15;
    else if (frac === normBn('পৌনে')) {
      rawM = 45;
      rawH = rawH === 1 ? 12 : (rawH === 0 ? 23 : rawH - 1);
    } else if (bareMinuteNum !== null && Number.isInteger(bareMinuteNum) && bareMinuteNum >= 0 && bareMinuteNum <= 59) {
      rawM = bareMinuteNum;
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
    return { kind: 'relative', dateStr: `${yyyy}-${mo}-${da}`, hh, mm, time24: `${pad(hh)}:${pad(mm)}` };
  }

  const clk = findExplicitClockInText(src, timeInfo);
  if (clk) {
    const curTotal = timeInfo.h24 * 60 + timeInfo.minNum;
    const prefixBeforeTime = src.slice(0, clk.index);
    const explicitTomorrow = /(আগামীকাল|কালকে|কাল|tomorrow)/.test(prefixBeforeTime);
    const targetTotal = clk.hh * 60 + clk.mm;
    const dateStr = (explicitTomorrow || targetTotal <= curTotal) ? timeInfo.tomorrowStr : timeInfo.dateStr;
    return { kind: 'exact', dateStr, hh: clk.hh, mm: clk.mm, time24: `${pad(clk.hh)}:${pad(clk.mm)}` };
  }

  return null;
}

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
  t = t.replace(/\s+(?:lagbe|hobe|ache|korbo|jabo|jabe|khabo)$/i, '').trim() || base;
  t = t.replace(/^amar\s+/i, '').trim() || base;

  if (!t) return 'Reminder';
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.slice(0, 26).trim();
}

// সাধারণ বাংলা ব্যাকরণগত রূপান্তর (যাতে "তোমার রিমাইন্ডার। <কাজ> এর সময় হয়েছে।" শ্রুতিমধুর শোনায়)
function cleanBnReminderText(raw) {
  let t = normBn(raw)
    .replace(/[\[\]|"“”।!?\uFFFD]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const leadBn = new RegExp(
    normBn('^(?:(?:আর|আল|ও|এবং|ওইখানে|ওখানে|সেখানে|এখানে|তাতে|টেক্সট|টেক্সটে|রিমাইন্ডার|রিমাইন্ডারে|নোট|মেসেজ|কথাটা|আমার)\\s+)*(?:লিখবা|লিকবা|লিখবে|লিখো|লেখো|লেখবা|লিখা|লেখা|বলবা|বলিও|মনে\\s*করিয়ে\\s*দিও|সেট\\s*করো|সেট\\s*করবা)\\s*[:,-]?\\s*')
  );
  for (let k = 0; k < 3; k++) {
    const next = t.replace(leadBn, '').trim();
    if (next === t) break;
    t = next;
  }

  t = t.replace(/\s+রিমাইন্ডার$/g, '').trim();

  const base = t;
  if (new RegExp(normBn('^(?:আমার\\s+)?পড়া(?:\\s+আছে|\\s+লাগবে)?$')).test(t)) {
    t = normBn('পড়াশোনা');
  } else if (new RegExp(normBn('(?:যাওয়া\\s+লাগবে|যেতে\\s+হবে|যাবে|যাবো|যাব)$')).test(t)) {
    t = t.replace(new RegExp(normBn('(?:যাওয়া\\s+লাগবে|যেতে\\s+হবে|যাবে|যাবো|যাব)$')), normBn('যাওয়া')).trim();
  } else if (new RegExp(normBn('(?:খাওয়া\\s+লাগবে|খেতে\\s+হবে|খাবো|খাব)$')).test(t)) {
    t = t.replace(new RegExp(normBn('(?:খাওয়া\\s+লাগবে|খেতে\\s+হবে|খাবো|খাব)$')), normBn('খাওয়া')).trim();
  } else if (/(?:করা\s+লাগবে|করতে\s+হবে|করবো|করব)$/.test(t)) {
    t = t.replace(/(?:করা\s+লাগবে|করতে\s+হবে|করবো|করব)$/, 'করা').trim();
  } else if (new RegExp(normBn('(?:পড়তে\\s+হবে|পড়তে\\s+বসবো|পড়তে\\s+বসব|পড়বো|পড়ব)$')).test(t)) {
    t = t.replace(new RegExp(normBn('(?:পড়তে\\s+হবে|পড়তে\\s+বসবো|পড়তে\\s+বসব|পড়বো|পড়ব)$')), normBn('পড়াশোনা')).trim();
  } else {
    t = t.replace(/\s+(?:আছে|লাগবে|হবে)$/, '').trim() || base;
  }

  t = t.replace(/^আমার\s+/, '').trim() || base;
  return t.slice(0, 54).trim();
}

function tryParseJsonObj(rawText) {
  let s = String(rawText || '').trim();
  if (!s) return null;
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first !== -1 && last > first) {
    try {
      const obj = JSON.parse(s.slice(first, last + 1));
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch (_) {}
  }
  try {
    const obj = JSON.parse(s);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
  } catch (_) {}
  return null;
}

function parseTimeFieldHHMM(val) {
  const m = String(val || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return { hh, mm };
}

function stripLeadingBrackets(s) {
  let out = String(s || '').trim();
  while (out.startsWith('[')) {
    const p = out.indexOf(']');
    if (p === -1 || p > 180) break;
    out = out.substring(p + 1).trim();
  }
  return out;
}

function buildCanonicalReplyFromJson(obj, fallbackHeard, prevMem, timeInfo, supportsDualRem) {
  const pad = (n) => String(n).padStart(2, '0');
  const heard = (typeof obj.heard === 'string' && obj.heard.trim())
    ? obj.heard.replace(/\uFFFD/g, '').trim()
    : (fallbackHeard || '');
  const mem = (typeof obj.mem === 'string' && obj.mem.trim())
    ? obj.mem.trim().slice(0, 140)
    : (prevMem || '');

  const rawReply = (typeof obj.reply === 'string')
    ? obj.reply.replace(/[*`#\uFFFD]/g, '').replace(/\s+/g, ' ').trim()
    : '';
  const spoken = stripLeadingBrackets(rawReply);
  const intent = String(obj.intent || 'CHAT').trim().toUpperCase();
  const valStr = String(obj.val === undefined || obj.val === null ? '' : obj.val).trim();
  const dateRaw = String(obj.date || '').trim().toUpperCase();
  const repRaw = String(obj.repeat || 'ONCE').trim().toUpperCase();

  let reply = '';

  if (intent === 'REM') {
    let tm = parseTimeFieldHHMM(obj.time);
    let dateStr = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : timeInfo.dateStr;
    if (!tm) {
      const sched = parseExactOrOffsetSchedule(heard, timeInfo);
      if (sched) { tm = { hh: sched.hh, mm: sched.mm }; dateStr = sched.dateStr; }
    }
    if (!tm) {
      reply = '[CONFUSED] কয়টার সময় রিমাইন্ডার সেট করব, সময়টা আরেকবার বলো তো।';
    } else {
      const isDaily = repRaw === 'DAILY' || dateRaw === 'DAILY' || /(প্রতিদিন|রোজ|ডেইলি|daily|every\s*day)/i.test(heard);
      const dPart = isDaily ? 'DAILY' : dateStr;
      const oledTxt = cleanOledReminderText(obj.oled || valStr || 'Reminder');
      const bnTxt = cleanBnReminderText(obj.bn_voice || '');
      const tag = (supportsDualRem && bnTxt && !isCorruptedHindi(bnTxt))
        ? `[ACT:REM:${dPart}:${pad(tm.hh)}:${pad(tm.mm)}:${oledTxt}|${bnTxt}]`
        : `[ACT:REM:${dPart}:${pad(tm.hh)}:${pad(tm.mm)}:${oledTxt}]`;
      reply = `${tag} ${spoken || `ঠিক আছে, ${formatTime12BnAt(tm.hh, tm.mm)} রিমাইন্ডার সেট করে দিয়েছি।`}`;
    }
  } else if (intent === 'REM_OFF') {
    reply = `[ACT:REM:OFF] ${spoken || 'সব রিমাইন্ডার মুছে দিয়েছি।'}`;
  } else if (intent === 'ALARM') {
    let tm = parseTimeFieldHHMM(obj.time);
    let dateStr = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : timeInfo.dateStr;
    if (!tm) {
      const sched = parseExactOrOffsetSchedule(heard, timeInfo);
      if (sched) { tm = { hh: sched.hh, mm: sched.mm }; dateStr = sched.dateStr; }
    }
    if (!tm) {
      reply = '[CONFUSED] কয়টার সময় অ্যালার্ম দেব, সময়টা আরেকবার বলো তো।';
    } else {
      const isDaily = repRaw === 'DAILY' || dateRaw === 'DAILY' || /(প্রতিদিন|রোজ|ডেইলি|daily|every\s*day)/i.test(heard);
      const tag = isDaily
        ? `[ACT:ALARM:DAILY:${pad(tm.hh)}:${pad(tm.mm)}:DAILY]`
        : `[ACT:ALARM:${dateStr}:${pad(tm.hh)}:${pad(tm.mm)}:ONCE]`;
      reply = `${tag} ${spoken || `ঠিক আছে, ${formatTime12BnAt(tm.hh, tm.mm)} অ্যালার্ম সেট করে দিয়েছি।`}`;
    }
  } else if (intent === 'ALARM_OFF') {
    reply = `[ACT:ALARM:OFF] ${spoken || 'সব অ্যালার্ম বন্ধ করে দিয়েছি।'}`;
  } else if (intent === 'ALARM_DEL') {
    let tm = parseTimeFieldHHMM(obj.time) || parseTimeFieldHHMM(valStr);
    if (!tm) {
      const sched = parseExactOrOffsetSchedule(heard, timeInfo);
      if (sched) tm = { hh: sched.hh, mm: sched.mm };
    }
    reply = tm
      ? `[ACT:ALARM:DEL:${pad(tm.hh)}:${pad(tm.mm)}] ${spoken || 'অ্যালার্মটি মুছে দিয়েছি।'}`
      : `[ACT:ALARM:OFF] ${spoken || 'অ্যালার্ম বন্ধ করে দিয়েছি।'}`;
  } else if (intent === 'TIMER_OFF' || (intent === 'TIMER' && valStr.toUpperCase() === 'OFF')) {
    reply = `[ACT:TIMER:OFF] ${spoken || 'টাইমার বন্ধ করে দিয়েছি।'}`;
  } else if (intent === 'TIMER') {
    const sec = Math.max(1, Math.min(7200, parseInt(valStr, 10) || 60));
    reply = `[ACT:TIMER:${sec}] ${spoken || 'টাইমার চালু করে দিয়েছি।'}`;
  } else if (intent === 'FOCUS_OFF' || (intent === 'FOCUS' && valStr.toUpperCase() === 'OFF')) {
    reply = `[ACT:FOCUS:OFF] ${spoken || 'ফোকাস মোড বন্ধ করে দিয়েছি।'}`;
  } else if (intent === 'FOCUS') {
    const mins = Math.max(1, Math.min(180, parseInt(valStr, 10) || 25));
    reply = `[ACT:FOCUS:${mins}] ${spoken || `${enToBnDigits(mins)} মিনিটের ফোকাস মোড চালু করেছি।`}`;
  } else if (intent === 'VOL') {
    const v = ['UP', 'DOWN', 'MAX', 'LOW'].includes(valStr.toUpperCase()) ? valStr.toUpperCase() : 'UP';
    reply = `[ACT:VOL:${v}] ${spoken || 'ভলিউম ঠিক করে দিয়েছি।'}`;
  } else if (intent === 'BRIGHT') {
    const vu = valStr.toUpperCase();
    const num = parseInt(vu, 10);
    const v = ['UP', 'DOWN', 'MAX', 'LOW'].includes(vu)
      ? vu
      : (!Number.isNaN(num) ? String(Math.max(10, Math.min(100, num))) : 'UP');
    reply = `[ACT:BRIGHT:${v}] ${spoken || 'ব্রাইটনেস ঠিক করে দিয়েছি।'}`;
  } else if (intent === 'GAMES') {
    reply = `[ACT:GAMES] ${spoken || 'গেমস মেনু খুলে দিচ্ছি!'}`;
  } else if (intent === 'GAME_TTT' || (intent === 'GAME' && valStr.toUpperCase() === 'TTT')) {
    reply = `[ACT:GAME:TTT] ${spoken || 'চলো টিকট্যাকটো খেলি!'}`;
  } else if (intent === 'GAME_RPS' || (intent === 'GAME' && valStr.toUpperCase() === 'RPS')) {
    reply = `[ACT:GAME:RPS] ${spoken || 'চলো রক পেপার সিজার খেলি!'}`;
  } else if (intent === 'GAME_DINO' || (intent === 'GAME' && valStr.toUpperCase() === 'DINO')) {
    reply = `[ACT:GAME:DINO] ${spoken || 'ডাইনো গেম চালু করছি!'}`;
  } else if (intent === 'GAME_FLAPPY' || (intent === 'GAME' && valStr.toUpperCase() === 'FLAPPY')) {
    reply = `[ACT:GAME:FLAPPY] ${spoken || 'ফ্ল্যাপি গেম চালু করছি!'}`;
  } else if (intent === 'GAME_COIN' || (intent === 'GAME' && valStr.toUpperCase() === 'COIN')) {
    reply = `[ACT:GAME:COIN] ${spoken || 'কয়েন টস করছি!'}`;
  } else if (intent === 'FLIPCLOCK') {
    reply = `[ACT:FLIPCLOCK] ${spoken || 'ফ্লিপ ক্লক চালু করছি।'}`;
  } else if (intent === 'CLOCK') {
    reply = `[ACT:CLOCK] ${spoken || `এখন ${timeInfo.time12Bn} বাজে।`}`;
  } else if (intent === 'WEATHER') {
    reply = `[ACT:WEATHER] ${spoken || 'এখনকার আবহাওয়া দেখাচ্ছি।'}`;
  } else if (intent === 'INTRO') {
    reply = `[ACT:INTRO] ${spoken || 'ইন্ট্রো চালু করছি!'}`;
  } else if (intent === 'TEXT') {
    const txt = String(valStr || obj.oled || '').replace(/[^\x20-\x7E]/g, '').replace(/[\[\]]/g, '').trim().slice(0, 100);
    reply = txt
      ? `[ACT:TEXT:${txt}] ${spoken || 'স্ক্রিনে লিখে দেখাচ্ছি।'}`
      : '[CONFUSED] স্ক্রিনে কী লিখব, আরেকবার বলো তো।';
  } else if (intent === 'SLEEP') {
    reply = `[ACT:SLEEP] ${spoken || 'শুভ রাত্রি, আমি এখন ঘুমিয়ে পড়ছি।'}`;
  } else {
    if (rawReply.startsWith('[ACT:')) {
      reply = rawReply;
    } else if (spoken) {
      const emo = String(obj.emotion || 'HAPPY').trim().toUpperCase();
      const safeEmo = VALID_EMOTIONS.has(emo) ? emo : 'HAPPY';
      reply = `[${safeEmo}] ${spoken}`;
    }
  }

  return { heard, mem, reply };
}

function parseStructuredOutput(rawText, fallbackHeard, prevMem, timeInfo, supportsDualRem) {
  const jsonObj = tryParseJsonObj(rawText);
  if (jsonObj) {
    return buildCanonicalReplyFromJson(jsonObj, fallbackHeard, prevMem, timeInfo, supportsDualRem);
  }

  const clean = String(rawText || '').replace(/\r/g, '').replace(/\uFFFD/g, '').trim();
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

// ব্র্যাকেটের (২১:৫৮), ভাঙা "পঞ্চাশ আট মিনিটে" ও মিসিং-টাইম রিপ্লাই ঠিক করা
function syncSpokenTimeWithTag(reply, tagH, tagM, sched, timeInfo) {
  const mTag = String(reply || '').match(/^(\[ACT:(?:REM|ALARM):[^\]]+\])\s*([\s\S]*)$/);
  if (!mTag) return reply;
  const tagPart = mTag[1];
  const exactBnAt = formatTime12BnAt(tagH, tagM);
  let spoken = normBn(mTag[2]).replace(/["“”]/g, '').trim();

  // ব্র্যাকেটে লেখা ২৪ ঘণ্টার সময় (২১:৫৮ / 21:58) ছেঁটে ফেলা
  spoken = spoken.replace(/\(\s*[0-9০-৯]{1,2}\s*:\s*[0-9০-৯]{2}\s*\)/g, '').replace(/\s+/g, ' ').trim();

  // ভুলভাবে দুই শব্দে বলা মিনিট ("পঞ্চাশ আট মিনিটে") সরাসরি শুদ্ধ ১২ ঘণ্টায় রূপান্তর
  const badCompoundRe = new RegExp(
    normBn('(?:(?:সকাল|ভোর|দুপুর|বিকাল|বিকেল|সন্ধ্যা|সন্ধে|রাত)\\s+)?\\S+(?:টায়|টার|টাতে|টা)\\s+(?:দশ|বিশ|ত্রিশ|তিরিশ|চল্লিশ|চলিস|পঞ্চাশ)\\s+\\S+\\s+মিনিটে?')
  );
  if (badCompoundRe.test(spoken)) {
    spoken = spoken.replace(badCompoundRe, exactBnAt);
  }

  if (sched && sched.kind === 'exact' && /(?:মিনিট|ঘণ্টা|ঘন্টা)\s*পর[ে]?/.test(spoken)) {
    spoken = spoken.replace(/(?:\S+\s+)?(?:মিনিট|ঘণ্টা|ঘন্টা)\s*পর[ে]?/, exactBnAt);
  }

  const spokenClk = findExplicitClockInText(spoken, timeInfo);
  if (spokenClk) {
    if (spokenClk.hh !== tagH || spokenClk.mm !== tagM) {
      const start = spokenClk.index;
      const end = start + spokenClk.rawMatch.length;
      if (start >= 0 && end <= spoken.length) {
        spoken = spoken.slice(0, start) + exactBnAt + spoken.slice(end);
      }
    }
  } else if (!/(?:মিনিট|ঘণ্টা|ঘন্টা)\s*পর[ে]?/.test(spoken)) {
    // AI কনফার্মেশনে সময় বলতে ভুলে গেলে ঠিকঠাক বসিয়ে দেওয়া
    if (/^ঠিক\s*আছে[,\s]*/.test(spoken)) {
      spoken = spoken.replace(/^ঠিক\s*আছে[,\s]*/, `ঠিক আছে, ${exactBnAt} `);
    } else {
      spoken = `ঠিক আছে, ${exactBnAt} ${spoken}`;
    }
  }

  return `${tagPart} ${spoken.replace(/\s+/g, ' ').trim()}`.trim();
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

    r = r.replace(remMatch[0], `[ACT:REM:${dPart}:${pad(finalH)}:${pad(finalM)}:${txtPart}]`);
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

    r = r.replace(alarmMatch[0], `[ACT:ALARM:${dPart}:${pad(finalH)}:${pad(finalM)}:${daily ? 'DAILY' : 'ONCE'}]`);
  }

  return syncSpokenTimeWithTag(r, finalH, finalM, sched, timeInfo);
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
  const exclude = new RegExp(normBn('(ব্যানার|স্ক্রিনে|লেখ|লিখ|গল্প|মেসেজ|কেন|আসে\\s*না|হয়\\s*না|গান|কবিতা|অ্যালার্ম|এলার্ম|রিমাইন্ডার)'), 'i');
  if (exclude.test(h)) return r;

  const sleepRe = new RegExp(normBn('(গুড\\s*নাইট|শুভ\\s*রাত্রি|good\\s*night|ঘুমিয়ে\\s*যাও|ঘুমায়\\s*যাও|ঘুমিয়ে\\s*পড়|ঘুমাও|go\\s*to\\s*sleep)'), 'i');
  if (sleepRe.test(h)) {
    const cleanText = stripLeadingBrackets(r) || 'শুভ রাত্রি, আমি এখন ঘুমিয়ে পড়ছি।';
    return `[ACT:SLEEP] ${cleanText}`;
  }
  return r;
}

function fixFlipClockGuard(reply, heardText) {
  const r = String(reply || '').trim();
  const h = normText(heardText).trim();
  if (!h) return r;
  const exclude = new RegExp(normBn('(কী|কি|কেন|কত|দাম|ব্যানার|স্ক্রিনে\\s*লেখ|গল্প|ভিডিও|ছবি|কিনব|কোথায়|বন্ধ|অফ|close|stop|off)'), 'i');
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

  const nonGameContext = new RegExp(normBn('(ভিডিও|অ্যাপ|আইডি|ফলোয়ার|ট্রেন্ড|ভাইরাল|ইতিহাস|দাম|টাকা|কবে|কোথায়|বিলুপ্ত|ব্যানার|স্ক্রিনে\\s*লেখ|গল্প|ধাঁধা|video|tiktok\\s*app|account|history|price)'), 'i');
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
  if (new RegExp(normBn('(কয়েন\\s*টস|টস\\s*কর|coin\\s*toss|flip\\s*a?\\s*coin|হেড\\s*(না|অর|or)\\s*টেইল)'), 'i').test(h) && !/(কী|কি|কেন|কত)/i.test(h)) {
    return '[ACT:GAME:COIN] কয়েন টস করছি!';
  }
  if (new RegExp(normBn('(গেম\\s*মেনু|গেমস\\s*মেনু|গেম\\s*খেল|গেমস\\s*খেল|গেম\\s*চালু|গেমস\\s*চালু|গেম\\s*ওপেন|open\\s*games|play\\s*a?\\s*game)'), 'i').test(h) &&
      !new RegExp(normBn('(কোন|কী|কি|কয়টা|আছে|নাম)'), 'i').test(h)) {
    return '[ACT:GAMES] গেমস মেনু খুলে দিচ্ছি!';
  }

  return r;
}

const LIVE_TRIGGERS = new RegExp(
  normBn('(আজ|আজকে|এখন|বর্তমান|সর্বশেষ|লেটেস্ট|নিউজ|খবর|দাম|প্রাইস|টাকা|প্রধান\\s*মন্ত্রী|মন্ত্রী|প্রধান\\s*উপদেষ্টা|উপদেষ্টা|রাষ্ট্র\\s*পতি|প্রেসিডেন্ট|সরকার|নির্বাচন|ভোট|খেলা|ম্যাচ|স্কোর|ক্রিকেট|ফুটবল|বিশ্বকাপ|আইফোন|iphone|samsung|কিবোর্ড|মডেল|ব্র্যান্ড|ডলার|কারেন্সি|রেট|এক্সচেঞ্জ|রিয়াল|দিরহাম|পাউন্ড|ইউরো|রুপি|সোনা|সোনার|স্বর্ণ|স্বর্ণের|বাজারে|নতুন|আপডেট|2025|2026|2027|price|latest|news|current|today|score|match|who is|prime\\s*minister|chief\\s*adviser|president|currency|exchange|rate|usd|bdt|gold|bitcoin|crypto)'),
  'i'
);

const SKIP_LOCAL_RE = new RegExp(
  normBn('(অ্যালার্ম|এলার্ম|alarm|রিমাইন্ডার|reminder|মনে\\s*করিয়ে|মিনিট|মিনিটে|ঘণ্টা|ঘন্টা|টাইমার|timer|ফোকাস|focus|ভলিউম|volume|ব্রাইটনেস|brightness|ফ্লিপ\\s*ক্লক|ফিলিপ\\s*ক্লক|ডেস্ক\\s*ক্লক|ডেক্স\\s*ক্লক|flip\\s*clock|desk\\s*clock|সময়\\s*কত|কয়টা\\s*বাজে|আবহাওয়া|weather|গেম|game|টিকট্যাক|টিকটক\\s*ট|কাটাকুটি|রক\\s*পেপার|ডাইনো|ফ্ল্যাপি|কয়েন|ঘুমা|গুড\\s*নাইট|শুভ\\s*রাত্রি|good\\s*night|sleep|ইন্ট্রো|intro|তোমার নাম|কে বানিয়েছে|বানাইছে|নির্মাতা|ধাঁধা|গল্প|কবিতা|জোকস|কৌতুক|স্ক্রিনে লেখ|ব্যানার|ওলেট)'),
  'i'
);

function needsBackupSearch(text, historyText, rollingMem) {
  const t = normText(text).trim();
  if (!t) return false;
  if (SKIP_LOCAL_RE.test(t)) return false;
  if (LIVE_TRIGGERS.test(t)) return true;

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

async function askGeminiPrimary(sysPrompt, userText, wavBuffer, geminiKeys, trySearchFirst, geminiDeadlineMs, wantJsonMode) {
  const gem429 = [];
  const models = ['gemini-flash-lite-latest', 'gemini-flash-latest'];
  const toolModes = trySearchFirst ? [true, false] : [false];
  const errParts = [];

  for (let i = 0; i < geminiKeys.length; i++) {
    if (Date.now() >= geminiDeadlineMs - 900) break;
    let hitPlain429 = 0;

    for (let mIdx = 0; mIdx < models.length; mIdx++) {
      const model = models[mIdx];
      const isLite = model.includes('lite');
      const mTag = isLite ? 'l' : 'f';
      const remBeforeModel = geminiDeadlineMs - Date.now();
      if (remBeforeModel < 1000) break;

      const parts = wavBuffer
        ? [
            { inline_data: { mime_type: 'audio/wav', data: wavBuffer.toString('base64') } },
            { text: sysPrompt }
          ]
        : [{ text: `${sysPrompt}\n\nUser says: ${userText}` }];

      let thinkMode = Object.prototype.hasOwnProperty.call(modelThinkCache, model)
        ? modelThinkCache[model]
        : (isLite ? 3 : 0);

      for (const useSearch of toolModes) {
        let useJsonMime = Boolean(wantJsonMode && !useSearch);

        for (let attempt = 0; attempt < 4; attempt++) {
          const left = geminiDeadlineMs - Date.now();
          if (left < 850) break;

          const baseCap = isLite ? (useSearch ? 3200 : FLASH_LITE_CAP_MS) : (useSearch ? 3200 : FLASH_CAP_MS);
          const callTimeout = Math.min(baseCap, left);

          try {
            const genCfg = { maxOutputTokens: 900, temperature: 0.15 };
            if (useJsonMime) genCfg.responseMimeType = 'application/json';
            if (thinkMode === 0) genCfg.thinkingConfig = { thinkingBudget: 0 };
            else if (thinkMode === 1) genCfg.thinkingConfig = { thinkingLevel: 'MINIMAL' };

            const bodyObj = { contents: [{ parts }], generationConfig: genCfg };
            if (useSearch) bodyObj.tools = [{ google_search: {} }];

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
              errParts.push(`${mTag}${i}:429`);
              if (useSearch) break;
              hitPlain429++;
              break;
            }
            if (resp.status === 400) {
              let errTxt = '';
              try { errTxt = (await resp.text()).toLowerCase(); } catch (_) {}
              if (useJsonMime && (errTxt.includes('mime') || errTxt.includes('json') || errTxt.includes('tool'))) {
                useJsonMime = false;
                continue;
              }
              if (thinkMode < 3) {
                thinkMode = thinkMode === 0 ? 1 : 3;
                modelThinkCache[model] = thinkMode;
                continue;
              }
              errParts.push(`${mTag}${i}:${useSearch ? '400g' : '400'}`);
              break;
            }
            if (!resp.ok) {
              errParts.push(`${mTag}${i}:${resp.status}`);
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
            errParts.push(`${mTag}${i}:empty`);
            break;
          } catch (e) {
            const isTo = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
            errParts.push(`${mTag}${i}:${isTo ? 'to' : 'net'}`);
            break;
          }
        }
        if (hitPlain429 > 0 && !useSearch) break;
      }
    }

    if (hitPlain429 >= models.length) gem429.push(i);
  }
  return { rawText: '', gemIdx: -1, gem429, searchSource: 'none', lastErr: errParts.join(',') || 'none' };
}

function cleanWhisperTranscript(txt) {
  return normBn(txt)
    .replace(/\uFFFD/g, '')
    .replace(/(.{2,6})\1{2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

async function transcribeWithGroq(cleanWavBuf, groqKeys, deadlineMs) {
  const groq429 = [];
  const models = ['whisper-large-v3', 'whisper-large-v3-turbo'];
  let sttAttempted = false;

  for (let i = 0; i < groqKeys.length; i++) {
    if (Date.now() >= deadlineMs - 900) break;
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
          'ইমবট, রিমাইন্ডার সেট করো, মনে করিয়ে দিও, অ্যালার্ম দাও, টাইমার, ফোকাস মোড, ফ্লিপ ক্লক, সকাল, দুপুর, বিকাল, সন্ধ্যা, রাত, মিনিটে, মিনিট পরে, পড়াশোনা, বাইরে যাওয়া, রান্না করা, ওষুধ খাওয়া।'
        );

        const capMs = model === 'whisper-large-v3' ? 1900 : 1200;
        const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${groqKeys[i]}` },
          body: form,
          signal: AbortSignal.timeout(Math.min(capMs, Math.max(600, left - 900)))
        });

        if (resp.status === 429) {
          hit429++;
          continue;
        }
        if (!resp.ok) continue;

        sttAttempted = true;
        const data = await resp.json();
        const text = cleanWhisperTranscript(data && data.text ? String(data.text) : '');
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
          max_tokens: 140,
          temperature: 0
        }),
        signal: AbortSignal.timeout(Math.min(1200, left - 1000))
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

async function askGroqBackup(sysPrompt, userText, groqKeys, existing429, deadlineMs, wantJsonMode) {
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
      let useJsonObj = Boolean(wantJsonMode);
      for (let attempt = 0; attempt < 3; attempt++) {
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
            temperature: 0.2
          };
          if (useEffort) payload.reasoning_effort = 'low';
          if (useJsonObj) payload.response_format = { type: 'json_object' };

          const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqKeys[i]}` },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(Math.min(2600, left - 100))
          });

          if (resp.status === 429) {
            hit429++;
            lastErr = '429';
            break;
          }
          if (resp.status === 400) {
            if (useJsonObj) { useJsonObj = false; continue; }
            if (useEffort) { useEffort = false; continue; }
            lastErr = '400';
            break;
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
        version: '4.0.0',
        dhaka_time: timeInfo.full
      })
    );
  }

  if (req.method !== 'POST') {
    return res.status(405).send(JSON.stringify({ ok: false, reply: 'Method Not Allowed' }));
  }

  const startMs = Date.now();
  const deadlineMs = startMs + TOTAL_DEADLINE_MS;
  const groqKeys = parseKeys(req.headers['x-groq-keys']);
  const geminiDeadlineMs = groqKeys.length > 0 ? startMs + GEMINI_BUDGET_MS : deadlineMs - 300;

  try {
    const mode = String(req.headers['x-mode'] || 'text').toLowerCase();
    const isAudio = mode === 'audio';
    const supportsDualRem = String(req.headers['x-rem-bn'] || '') === '1';
    const geminiKeys = parseKeys(req.headers['x-gemini-keys']);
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
    let audioInfo = 'text';
    let userText = '';

    if (isAudio) {
      const dsp = preprocessAudioToCleanWav(rawBody);
      cleanWav = dsp.wav;
      audioInfo = dsp.info;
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

    // ১. ক্লিন DSP অডিও → Gemini ফাস্ট প্রাইমারি + স্ট্রিক্ট JSON ইন্টেন্ট রিফাইনমেন্ট
    if (geminiKeys.length > 0) {
      const trySearchFirst = isAudio ? false : needsBackupSearch(userText, historyText, rollingMem);
      const useJson = !trySearchFirst;
      const gemPrompt = buildSystemPrompt(timeInfo, status, '', historyText, rollingMem, isAudio, supportsDualRem, useJson);
      const g = await askGeminiPrimary(gemPrompt, userText, cleanWav, geminiKeys, trySearchFirst, geminiDeadlineMs, useJson);
      gemIdx = g.gemIdx;
      gem429 = g.gem429;
      gErr = g.lastErr;

      if (g.rawText) {
        const parsed = parseStructuredOutput(g.rawText, userText, rollingMem, timeInfo, supportsDualRem);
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
        const searchPrompt = buildSystemPrompt(timeInfo, status, '', historyText, rollingMem, false, supportsDualRem, false);
        const rg = await askGeminiPrimary(searchPrompt, finalTranscript, null, [geminiKeys[gemIdx]], true, deadlineMs, false);
        if (rg.rawText && rg.searchSource === 'google') {
          const reparsed = parseStructuredOutput(rg.rawText, finalTranscript, finalMem, timeInfo, supportsDualRem);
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
          const freshPrompt = buildSystemPrompt(timeInfo, status, sr.context, historyText, rollingMem, false, supportsDualRem, true);
          let refreshedRaw = '';
          if (gemIdx >= 0 && geminiKeys[gemIdx]) {
            const rg = await askGeminiPrimary(freshPrompt, finalTranscript, null, [geminiKeys[gemIdx]], false, deadlineMs, true);
            refreshedRaw = rg.rawText;
          }
          if (!refreshedRaw && groqKeys.length > 0) {
            const rq = await askGroqBackup(freshPrompt, finalTranscript, groqKeys, groq429, deadlineMs, true);
            if (rq.groqIdx !== -1) groqIdx = rq.groqIdx;
            groq429 = rq.groq429;
            refreshedRaw = rq.rawText;
          }
          if (refreshedRaw) {
            const reparsed = parseStructuredOutput(refreshedRaw, finalTranscript, finalMem, timeInfo, supportsDualRem);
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

    // ৩. Groq ব্যাকআপ (ক্লিন DSP অডিও → Whisper-v3 → স্মার্ট JSON রিফাইনমেন্ট)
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

        const groqPrompt = buildSystemPrompt(timeInfo, status, searchCtx, historyText, rollingMem, false, supportsDualRem, true);
        const q = await askGroqBackup(groqPrompt, userText, groqKeys, groq429, deadlineMs, true);
        if (q.groqIdx !== -1) groqIdx = q.groqIdx;
        groq429 = q.groq429;
        qErr = q.lastErr;

        if (q.rawText) {
          const parsed = parseStructuredOutput(q.rawText, userText, rollingMem, timeInfo, supportsDualRem);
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
            audio: audioInfo,
            ms: Date.now() - startMs,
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
        audio: audioInfo,
        ms: Date.now() - startMs,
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
module.exports.config = { api: { bodyParser: false }, maxDuration: 25 };
