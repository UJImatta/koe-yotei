const crypto = require('node:crypto');
const loadGas = require('../tools/load-gas.js');

const KEY = 'k'.repeat(40);
const GEMINI_KEY = 'fake-gemini-key-0123456789';
const SECRET_DETAIL = 'internal detail that must stay inside';

function googleError(code) {
  return Object.assign(new Error(`${SECRET_DETAIL} ${code}`), { details: { code } });
}

function geminiAnswer(output) {
  return geminiText(JSON.stringify(output));
}

function geminiText(text) {
  return { status: 200, body: { candidates: [{ content: { parts: [{ text }] } }] } };
}

function spoken(title, fields) {
  return { phrase: '', title, date: null, time: null, period: 'なし', endPeriod: 'なし', ...fields };
}

// Gemini が紙から写す1件。書かれていない項目は null で返る。
function printed(title, fields) {
  return {
    phrase: '',
    title,
    year: null,
    month: null,
    day: null,
    weekday: null,
    relative: null,
    sent: null,
    time: null,
    period: 'なし',
    endMonth: null,
    endDay: null,
    endTime: null,
    endPeriod: 'なし',
    durationMinutes: null,
    durationDays: null,
    unreadable: [],
    ...fields,
  };
}

function startApp({ now = '2026-12-25T10:00:00+09:00' } = {}) {
  const properties = new Map();
  const cache = new Map();
  const calendars = new Map();
  const app = {
    calendars,
    cache,
    geminiCalls: [],
    calendarCalls: [],
    geminiReplies: [],
    calendarFault: null,
    lockFree: true,
  };

  const calendarApi = (name, run) => (...args) => {
    app.calendarCalls.push(name);
    const fault = app.calendarFault && app.calendarFault(name, ...args);
    if (fault) throw googleError(fault);
    return run(...args);
  };
  const eventsOf = (calendarId) => {
    if (!calendars.has(calendarId)) throw googleError(404);
    return calendars.get(calendarId).events;
  };

  const evaluate = loadGas(['Core.js', 'Main.js'], {
    OWNER_KEY_HASH: crypto.createHash('sha256').update(KEY).digest('base64'),
    Date: class extends Date {
      constructor(...args) {
        super(...(args.length ? args : [now]));
      }
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name) => properties.get(name) ?? null,
        setProperty: (name, value) => properties.set(name, String(value)),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (name) => cache.get(name) ?? null,
        put: (name, value) => cache.set(name, value),
      }),
    },
    LockService: { getScriptLock: () => ({ tryLock: () => app.lockFree, releaseLock() {} }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (algorithm, text, charset) => [...crypto.createHash(algorithm).update(text, charset).digest()],
      base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
      formatDate: (date, timeZone, pattern) => {
        if (timeZone !== 'Asia/Tokyo' || pattern !== "yyyy-MM-dd'T'HH:mm") throw new Error('unexpected format');
        return new Date(date.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 16);
      },
    },
    ScriptApp: { AuthMode: { FULL: 'FULL' }, requireAllScopes() {} },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ setMimeType: () => ({ text }) }),
    },
    UrlFetchApp: {
      fetch: (url, options) => {
        app.geminiCalls.push({ url, ...options });
        const reply = app.geminiReplies.length > 1 ? app.geminiReplies.shift() : app.geminiReplies[0];
        if (!reply) throw new Error(SECRET_DETAIL);
        return {
          getResponseCode: () => reply.status,
          getContentText: () => (typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? {})),
        };
      },
    },
    Calendar: {
      Calendars: {
        insert: calendarApi('Calendars.insert', (resource) => {
          const id = `calendar-${calendars.size + 1}-${app.calendarCalls.length}`;
          calendars.set(id, { ...resource, events: new Map() });
          return { id };
        }),
      },
      Events: {
        insert: calendarApi('Events.insert', (resource, calendarId) => {
          const events = eventsOf(calendarId);
          if (events.has(resource.id)) throw googleError(409);
          events.set(resource.id, { status: 'confirmed', ...JSON.parse(JSON.stringify(resource)) });
        }),
        remove: calendarApi('Events.remove', (calendarId, id) => {
          const event = eventsOf(calendarId).get(id);
          if (!event) throw googleError(404);
          if (event.status === 'cancelled') throw googleError(410);
          event.status = 'cancelled';
        }),
      },
    },
  });

  app.responses = [];
  app.post = (body) => {
    const contents = typeof body === 'string' ? body : JSON.stringify(body);
    const { text } = evaluate('doPost')({ postData: { contents } });
    app.responses.push(text);
    return JSON.parse(text);
  };
  app.get = () => JSON.parse(evaluate('doGet')({}).text);
  app.authorize = () => evaluate('authorize')();
  app.setup = (key = KEY) => app.post({ action: 'setup', key, gemini: GEMINI_KEY });
  app.events = () =>
    [...calendars.values()].flatMap(({ events }) => [...events.values()].filter((event) => event.status === 'confirmed'));
  app.storedProperties = () => [...properties.values()].join('\n');
  return app;
}

module.exports = { startApp, geminiAnswer, geminiText, spoken, printed, KEY, GEMINI_KEY, SECRET_DETAIL };
