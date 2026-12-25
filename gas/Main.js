const CALENDAR_NAME = '声の予定';
const RESULT_CACHE_SECONDS = 6 * 60 * 60;
const LOCK_WAIT_MS = 20 * 1000;

// 持ち主がエディタから1回だけ実行し、2つの権限を許可する。
function authorize() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  withLock_(() => readCalendarId_() || createCalendar_());
}

function doGet() {
  return respond_({ ok: true });
}

function doPost(e) {
  try {
    return respond_(handle_(readBody(e?.postData?.contents)));
  } catch (error) {
    return respond_({ ok: false, error: error instanceof ApiError ? error.code : 'upstream' });
  }
}

function respond_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(body) {
  checkKey_(body.key);
  if (body.action === 'setup') return setup_(body);
  if (body.action === 'add') return add_(body);
  if (body.action === 'read') return read_(body);
  if (body.action === 'save') return save_(body);
  if (body.action === 'undo') return undo_(body);
  return fail('bad_request');
}

function setup_(body) {
  PropertiesService.getScriptProperties().setProperty('GEMINI_KEY', readGeminiKey(body));
  return { ok: true };
}

// OWNER_KEY_HASH は、リポジトリに入れない Owner.js にある。
function checkKey_(key) {
  if (typeof key !== 'string' || hash_(key) !== OWNER_KEY_HASH) fail('auth');
}

function hash_(text) {
  return Utilities.base64Encode(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8),
  );
}

function add_(body) {
  const { requestId, input } = readAddRequest(body);
  const cache = CacheService.getScriptCache();
  const parsed = cache.get(requestId) || JSON.stringify(understand_(input));
  return withLock_(() => {
    // 送り直しが最初の処理と重なることがある。先に読み取れたほうの内容にそろえる。
    const settled = cache.get(requestId) || parsed;
    cache.put(requestId, settled, RESULT_CACHE_SECONDS);
    const { transcript, events } = JSON.parse(settled);
    if (events.length === 0) fail('no_event');
    return { ok: true, transcript, events: insertAll_(requestId, events) };
  });
}

function read_(body) {
  const photo = readPhoto(body.photo);
  const now = now_();
  const drafts = parsePhoto(askGemini_(PHOTO_MODELS, buildPhotoRequest(photo)), now);
  if (drafts.length === 0) fail('no_event');
  return { ok: true, drafts };
}

function save_(body) {
  const { requestId, events } = readSaveRequest(body);
  return withLock_(() => ({ ok: true, events: insertAll_(requestId, events) }));
}

function insertAll_(requestId, events) {
  const saved = events.map((event, index) => ({ id: makeEventId(requestId, index), ...event }));
  insertEvents_(saved.map((event) => toCalendarEvent(event, event.id)));
  return saved;
}

function undo_({ id }) {
  if (!isOwnEventId(id)) fail('bad_request');
  const calendarId = readCalendarId_();
  if (!calendarId) return { ok: true };
  try {
    Calendar.Events.remove(calendarId, id);
  } catch (error) {
    if (![404, 410].includes(statusOf_(error))) fail('calendar');
  }
  return { ok: true };
}

function understand_({ text, audio }) {
  const now = now_();
  const transcript = text ?? parseHearing(askGemini_(HEARING_MODELS, buildHearingRequest(audio)));
  if (!transcript) return { transcript, events: [] };
  return { transcript, events: parseReading(askGemini_(READING_MODELS, buildReadingRequest(transcript, now)), now) };
}

function now_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', "yyyy-MM-dd'T'HH:mm");
}

function askGemini_(models, request) {
  const geminiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_KEY');
  if (!geminiKey) fail('not_ready');
  const options = {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': geminiKey },
    payload: JSON.stringify(request),
    muteHttpExceptions: true,
  };
  for (const model of models) {
    const response = UrlFetchApp.fetch(modelUrl(model), options);
    const status = response.getResponseCode();
    if (status === 200) return JSON.parse(response.getContentText());
    // 404 は、モデルの提供が終わったとき。
    if (![404, 429, 503].includes(status)) fail('upstream');
  }
  return fail('quota');
}

function insertEvents_(resources) {
  try {
    const existing = readCalendarId_();
    if (existing && insertInto_(existing, resources)) return;
    // 初めて使うときか、持ち主がカレンダーごと消したとき。先頭から入れ直す。
    if (!insertInto_(createCalendar_(), resources)) fail('calendar');
  } catch (error) {
    fail('calendar');
  }
}

// カレンダーがもう無ければ false を返す。
function insertInto_(calendarId, resources) {
  for (const resource of resources) {
    try {
      Calendar.Events.insert(resource, calendarId);
    } catch (error) {
      const status = statusOf_(error);
      if (status === 404) return false;
      // 同じ id がすでにあるのは、前に送った分が入っているとき。
      if (status !== 409) throw error;
    }
  }
  return true;
}

function readCalendarId_() {
  return PropertiesService.getScriptProperties().getProperty('CALENDAR_ID');
}

function createCalendar_() {
  const { id } = Calendar.Calendars.insert({ summary: CALENDAR_NAME, timeZone: 'Asia/Tokyo' });
  PropertiesService.getScriptProperties().setProperty('CALENDAR_ID', id);
  return id;
}

function statusOf_(error) {
  return error && error.details && error.details.code;
}

function withLock_(work) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) fail('calendar');
  try {
    return work();
  } finally {
    lock.releaseLock();
  }
}
