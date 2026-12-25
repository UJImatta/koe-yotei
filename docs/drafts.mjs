import { describeDate, describeWhen } from './logic.mjs';

// ---- The list of events that were read from a photo ----
//
// A draft on the list is what the server read, plus
//   unread              the fields that arrived empty although the paper has them
//   chosen              whether the event will be saved
//   open                whether its inputs are shown
//   lastDate, lastTime  the start that the end moves with, kept while the start is empty.
//                       null when the paper gave only an end, which then stays where it is

/** The server reads no more than this from one photo. */
export const MOST = 40;

const MINUTES_IN_DAY = 24 * 60;
const DAY_MS = MINUTES_IN_DAY * 60 * 1000;

const FIELDS = ['title', 'date', 'time', 'endDate', 'endTime'];
const CLOCKS = ['time', 'endTime'];

export function newDraft(read) {
  const unread = FIELDS.filter((field) => read[field] === null && !(read.allDay && CLOCKS.includes(field)));
  const draft = { ...read, unread, chosen: true, open: false, lastDate: read.date, lastTime: read.time };
  return { ...draft, open: problemsOf(draft).length > 0 };
}

// ---- What is missing or impossible ----

const WORDS = {
  title: {
    unread: '名前が読めませんでした。紙を見て入れてください',
    empty: '予定の名前を入れてください',
  },
  date: {
    unread: '日付が読めませんでした。紙を見て入れてください',
    empty: '始まりの日を入れてください',
    impossible: '年は4けたで入れてください',
  },
  time: {
    unread: '時刻が読めませんでした。紙を見て入れてください',
    empty: '始まりの時刻を入れてください',
  },
  endDate: {
    unread: '終わりの日が読めませんでした。紙を見て入れてください',
    empty: '終わりの日を入れてください',
    impossible: '終わりの日が、始まりの日より前です',
  },
  endTime: {
    unread: '終わりの時刻が読めませんでした。紙を見て入れてください',
    empty: '終わりの時刻を入れてください',
    impossible: '終わりが始まりより後になっていません。日付か時刻を直してください',
  },
};

/** What keeps a draft from being saved, as `{ field, words }` in the order of the inputs. */
export function problemsOf(draft) {
  const { title, date, time, endDate, endTime, allDay } = draft;
  const timed = !allDay;
  const missing = {
    title: !title?.trim(),
    date: !date,
    time: timed && !time,
    // Filling in the start also fills in an empty end, so the end is asked for only after the start.
    endDate: date && !endDate,
    endTime: timed && time && !endTime,
  };
  const impossible = {
    date: date && date < '1000',
    endDate: date && endDate && endDate < date,
    endTime: timed && time && endTime && date === endDate && endTime <= time,
  };
  return FIELDS.flatMap((field) => {
    if (missing[field]) return { field, words: WORDS[field][draft.unread.includes(field) ? 'unread' : 'empty'] };
    return impossible[field] ? { field, words: WORDS[field].impossible } : [];
  });
}

// ---- What to check, although there is a value ----

const NOTES = {
  weekday: '紙の曜日と合いません。日付を確かめてください',
  past: '過ぎた日です。日付を確かめてください',
  meridiem: '午前か午後か、紙に書いてありません。時刻を確かめてください',
  hour: '終わりは1時間後にしました。紙と違えば直してください',
};
const CLOCK_DOUBTS = ['meridiem', 'hour'];

/** The field a doubt is about. Editing it settles the doubt. */
const subjectOf = (doubt, { unread }) => ({
  weekday: 'date',
  past: 'date',
  // Only the end was left to guess about when the start could not be read.
  meridiem: unread.includes('time') ? 'endTime' : 'time',
  hour: 'endTime',
})[doubt];

const notesOf = ({ allDay, doubts }) =>
  doubts.filter((doubt) => !(allDay && CLOCK_DOUBTS.includes(doubt))).map((doubt) => NOTES[doubt]);

// ---- Editing ----

const addDays = (day, count) => new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

const toMinutes = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const toClock = (minutes) =>
  [Math.floor(minutes / 60), minutes % 60].map((number) => String(number).padStart(2, '0')).join(':');

/** `clock` on the day `endDate`, moved by some minutes. It may cross midnight. */
function moveEnd(endDate, clock, by) {
  const minutes = toMinutes(clock) + by;
  const nights = Math.floor(minutes / MINUTES_IN_DAY);
  return {
    endDate: endDate && addDays(endDate, nights),
    endTime: toClock(minutes - nights * MINUTES_IN_DAY),
  };
}

/** How the end follows a start that was filled in or changed. */
const FOLLOW = {
  date({ endDate, lastDate, unread }, date) {
    if (endDate) return lastDate ? { endDate: addDays(endDate, daysBetween(lastDate, date)), lastDate: date } : {};
    // The paper has an end day of its own that could not be read, so only the person can fill it in.
    const hidden = unread.includes('endDate') && !unread.includes('date');
    return hidden ? { lastDate: date } : { endDate: date, lastDate: date };
  },
  time({ date, endDate, endTime, lastTime, doubts }, time) {
    if (lastTime) {
      const moved = endTime && moveEnd(endDate, endTime, toMinutes(time) - toMinutes(lastTime));
      return { ...moved, lastTime: time };
    }
    // One hour is only right within a day. The last day of a longer event has its own closing time.
    if (endTime || date !== endDate) return {};
    return { ...moveEnd(endDate, time, 60), lastTime: time, doubts: [...doubts, 'hour'] };
  },
};

/** `value` is what the input holds: a string, empty when there is nothing, or true or false for a tick. */
export function edit(draft, field, value) {
  const doubts = draft.doubts.filter((doubt) => subjectOf(doubt, draft) !== field);
  const next = { ...draft, doubts, [field]: value === '' ? null : value };
  return value ? { ...next, ...FOLLOW[field]?.(next, value) } : next;
}

// ---- Showing and saving ----

const spanOf = ({ date, time, endDate, endTime, allDay }) => ({
  start: allDay ? date : `${date}T${time}`,
  end: allDay ? endDate : `${endDate}T${endTime}`,
  allDay,
});

/** `{ events }` for the ticked drafts, or `{ problem }` with the first thing that stops them from being saved. */
export function readyToSave(drafts) {
  const [problem] = drafts.flatMap((draft, index) =>
    (draft.chosen ? problemsOf(draft) : []).map((found) => ({ index, ...found })));
  if (problem) return { problem };
  const chosen = drafts.filter((draft) => draft.chosen);
  return { events: chosen.map((draft) => ({ title: draft.title.trim(), ...spanOf(draft) })) };
}

const shortClock = (clock) => clock.replace(/^0/, '');

function whenOf(draft, today) {
  const { date, time, endDate, endTime, allDay } = draft;
  if (date && endDate && (allDay || (time && endTime))) return describeWhen(spanOf(draft), today);
  const day = date ? describeDate(date, today) : '日付は未入力';
  if (allDay) return `${day} 終日`;
  if (!time) return `${day} 時刻は未入力`;
  return `${day} ${shortClock(time)}〜${endTime ? shortClock(endTime) : ' 終わりは未入力'}`;
}

/** Everything one row of the list shows. */
export const rowOf = (draft, today) => ({
  name: draft.title?.trim() || '名前は未入力',
  when: whenOf(draft, today),
  notes: notesOf(draft),
  problems: draft.chosen ? problemsOf(draft) : [],
});

/** The words above the list. */
export function leadOf(drafts, mayChange) {
  if (!mayChange) return '送った内容です。いまは直せません。';
  const count = drafts.filter((draft) => draft.chosen && problemsOf(draft).length > 0).length;
  if (count) return `直さないと入れられない予定が、あと${count}件あります。`;
  return '紙と見比べて、違えば直してください。';
}
