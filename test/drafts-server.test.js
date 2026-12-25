const test = require('node:test');
const assert = require('node:assert/strict');
const loadGas = require('../tools/load-gas.js');
const { geminiAnswer, printed } = require('./fake-google.js');

const core = loadGas(['Core.js']);
const NOW = '2026-12-25T10:00'; // 金曜

function drafts(events, now = NOW) {
  return JSON.parse(JSON.stringify(core('parseDrafts')(geminiAnswer({ events }).body, now)));
}

function draft(fields, now) {
  const [only, ...others] = drafts([printed('予定', fields)], now);
  assert.deepEqual(others, []);
  return only;
}

const saturday = { month: 1, day: 9, weekday: '土' };
const nowhere = { unreadable: ['date'] };

// [名前, 印字, 始まりの日, 終わりの日, 確かめてほしいこと, 今]
const allDay = [
  ['月日と曜日', saturday, '2027-01-09', '2027-01-09'],
  ['月日だけ', { month: 1, day: 9 }, '2027-01-09', '2027-01-09'],
  ['今日の月日 → 今日', { month: 12, day: 25 }, '2026-12-25', '2026-12-25'],
  ['昨日の月日 → 翌年', { month: 12, day: 24 }, '2027-12-24', '2027-12-24'],
  ['曜日が次の年と合わず、過ぎた日と合う → 過ぎた日', { month: 12, day: 13, weekday: '日' }, '2026-12-13', '2026-12-13', ['past']],
  ['曜日がどちらとも合わない → 次に来る日', { month: 1, day: 9, weekday: '日' }, '2027-01-09', '2027-01-09', ['weekday']],
  ['うるう日 → 次のうるう年', { month: 2, day: 29 }, '2028-02-29', '2028-02-29'],
  ['うるう日の曜日が、過ぎたうるう年と合う', { month: 2, day: 29, weekday: '木' }, '2024-02-29', '2024-02-29', ['past']],

  ['年が4桁', { ...saturday, year: '2027' }, '2027-01-09', '2027-01-09'],
  ["年が '27", { ...saturday, year: "'27" }, '2027-01-09', '2027-01-09'],
  ['年が ’27', { ...saturday, year: '’27' }, '2027-01-09', '2027-01-09'],
  ['年が 27', { ...saturday, year: '27' }, '2027-01-09', '2027-01-09'],
  ['年が 令和9', { ...saturday, year: '令和9' }, '2027-01-09', '2027-01-09'],
  ['年が 令和9年', { ...saturday, year: '令和9年' }, '2027-01-09', '2027-01-09'],
  ['年が R9', { ...saturday, year: 'R9' }, '2027-01-09', '2027-01-09'],
  ['年が全角の ２０２７年', { ...saturday, year: '２０２７年' }, '2027-01-09', '2027-01-09'],
  ['先の年は、次に来る月日にしない', { month: 1, day: 9, year: '2028' }, '2028-01-09', '2028-01-09'],
  ['遠い年', { month: 1, day: 9, year: '2035' }, '2035-01-09', '2035-01-09'],
  ['年があって曜日が違う', { ...saturday, year: '2028' }, '2028-01-09', '2028-01-09', ['weekday']],
  ['年があって過ぎている', { month: 12, day: 13, year: '2026', weekday: '日' }, '2026-12-13', '2026-12-13', ['past']],
  ['年があって過ぎていて、曜日も違う', { ...saturday, year: '令和8' }, '2026-01-09', '2026-01-09', ['weekday', 'past']],
  ['2026年度の1月 → 2027年', { ...saturday, phrase: '2026年度 1月9日(土)' }, '2027-01-09', '2027-01-09'],
  ['年度を年として返しても、年には使わない', { ...saturday, year: '2026年度' }, '2027-01-09', '2027-01-09'],

  ['日だけ、まだ先', { day: 28 }, '2026-12-28', '2026-12-28', ['undated']],
  ['日だけ、過ぎている → 翌月', { day: 9 }, '2027-01-09', '2027-01-09', ['undated']],
  ['日だけ、翌月に無い日 → その次の月', { day: 30 }, '2027-03-30', '2027-03-30', ['undated'], '2027-01-31T10:00'],
  ['日だけ、曜日が過ぎた日と合う', { day: 21, weekday: '月' }, '2026-12-21', '2026-12-21', ['undated', 'past']],
  ['日だけ、曜日がどちらとも合わない', { day: 9, weekday: '金' }, '2027-01-09', '2027-01-09', ['undated', 'weekday']],
  ['日と年で、月が無い → その年で最初の日', { day: 28, year: '2027' }, '2027-01-28', '2027-01-28', ['undated']],

  ['曜日だけ、明日', { weekday: '土' }, '2026-12-26', '2026-12-26', ['undated']],
  ['曜日だけ、今日と同じ → 来週', { weekday: '金' }, '2027-01-01', '2027-01-01', ['undated']],
  ['曜日だけで、年が次に来る日と合わない → 決めない', { weekday: '水', year: '2027' }, null, null],

  ['3月10日〜3月5日 → 終わりは決めない', { month: 3, day: 10, endMonth: 3, endDay: 5 }, '2027-03-10', null],
  ['3月10日〜5日 → 翌月まで', { month: 3, day: 10, endDay: 5 }, '2027-03-10', '2027-04-05', ['endUndated']],
  ['12月28日〜1月5日 → 年をまたぐ', { month: 12, day: 28, endMonth: 1, endDay: 5 }, '2026-12-28', '2027-01-05'],
  ['4月1日〜3月31日 → 翌年まで', { month: 4, day: 1, endMonth: 3, endDay: 31 }, '2027-04-01', '2028-03-31'],
  ['1月□日〜20日 → 終わりは1月', { month: 1, endDay: 20, ...nowhere }, null, '2027-01-20'],
  ['□月□日〜20日 → 終わりも決めない', { endDay: 20, ...nowhere }, null, null],
  ['今日', { relative: '今日' }, '2026-12-25', '2026-12-25', ['relative']],
  ['明日', { relative: '明日' }, '2026-12-26', '2026-12-26', ['relative']],
  ['明日、曜日が違う', { relative: '明日', weekday: '月' }, '2026-12-26', '2026-12-26', ['relative', 'weekday']],
  ['明日 12/27 → 書いてある月日', { relative: '明日', month: 12, day: 27 }, '2026-12-27', '2026-12-27'],
  ['明日 27日 → 合わないので決めない', { relative: '明日', day: 27 }, null, null],
  ['12/21 に書いた、しあさって', { relative: 'しあさって', sent: '12/21' }, '2026-12-24', '2026-12-24', ['relative', 'past']],
  ['昨日書いた、あさって', { relative: 'あさって', sent: '昨日' }, '2026-12-26', '2026-12-26', ['relative']],
  ['去年の 12/30 に書いた、明日', { relative: '明日', sent: '12/30' }, '2025-12-31', '2025-12-31', ['relative', 'past']],
  ['見出しの形のまま、12/21(月)', { relative: '明日', sent: '12/21(月)' }, '2026-12-22', '2026-12-22', ['relative', 'past']],
  ['見出しの形のまま、12月21日 月曜日', { relative: '来週', weekday: '月', sent: '12月21日 月曜日' }, '2026-12-28', '2026-12-28', ['relative']],
  ['年のある送信日', { relative: 'あさって', sent: '2026/12/24 18:05' }, '2026-12-26', '2026-12-26', ['relative']],
  ['年のある、去年の送信日', { relative: '明日', sent: '2025.12.24' }, '2025-12-25', '2025-12-25', ['relative', 'past']],
  ['書いた日が、これから来る日 → 決めない', { relative: '明日', sent: '2026/12/27' }, null, null],
  ['書いた日が崩れている → 決めない', { relative: '明日', sent: '13/45' }, null, null],
  ['書いた日が日付でない → 決めない', { relative: '明日', sent: '先週の月曜' }, null, null],
  ['今週の日曜', { relative: '今週', weekday: '日' }, '2026-12-27', '2026-12-27', ['relative']],
  ['来週の日曜 → 月曜から数える', { relative: '来週', weekday: '日' }, '2027-01-03', '2027-01-03', ['relative']],
  ['12/18 に書いた、再来週の火曜', { relative: '再来週', weekday: '火', sent: '12/18' }, '2026-12-29', '2026-12-29', ['relative']],
  ['来週だけ → 決めない', { relative: '来週' }, null, null],
  ['来月の5日', { relative: '来月', day: 5 }, '2027-01-05', '2027-01-05', ['relative']],
  ['再来月の30日 → 無い日は決めない', { relative: '再来月', day: 30 }, null, null],
  ['来月だけ → 決めない', { relative: '来月' }, null, null],
  ['22日〜26日', { month: 2, day: 22, endDay: 26 }, '2027-02-22', '2027-02-26'],
  ['30日〜2日 → 月をまたぐ', { month: 11, day: 30, endDay: 2 }, '2027-11-30', '2027-12-02', ['endUndated']],
  ['12月30日〜1月2日 → 年をまたぐ', { month: 12, day: 30, endMonth: 1, endDay: 2 }, '2026-12-30', '2027-01-02'],
  ['過ぎた期間の終わりも、始まりのすぐあと', { month: 12, day: 12, weekday: '土', endDay: 13 }, '2026-12-12', '2026-12-13', ['past']],
  ['30日から3日間', { month: 12, day: 30, durationDays: 3 }, '2026-12-30', '2027-01-01'],
  ['終わりの日があれば、日数より優先する', { ...saturday, endDay: 10, durationDays: 5 }, '2027-01-09', '2027-01-10'],

  ['午前便 → 時刻なし', { ...saturday, period: '午前' }, '2027-01-09', '2027-01-09'],
  ['夜の部 → 時刻なし', { ...saturday, period: '夜' }, '2027-01-09', '2027-01-09'],
  ['時刻なしの90分 → 終日', { ...saturday, durationMinutes: 90 }, '2027-01-09', '2027-01-09'],

  ['日付が読めない', nowhere, null, null],
  ['読めないとした日付は、値があっても使わない', { ...saturday, ...nowhere }, null, null],
  ['日付が書かれていない', {}, null, null],
  ['月だけ', { month: 1 }, null, null],
  ['月と曜日だけ', { month: 1, weekday: '日' }, null, null],
  ['始まりの日が読めず、日数だけ分かる', { ...nowhere, durationDays: 3 }, null, null],
  ['始まりの日が読めず、終わりの日が書いてある', { ...nowhere, endMonth: 1, endDay: 11 }, null, '2027-01-11'],
  ['終わりの日が読めない', { ...saturday, endMonth: 1, endDay: 11, unreadable: ['endDate'] }, '2027-01-09', null],
];

for (const [name, fields, date, endDate, doubts = [], now = NOW] of allDay) {
  test(`終日: ${name}`, () => {
    const found = draft(fields, now);
    assert.deepEqual(
      [found.date, found.endDate, found.doubts, found.allDay, found.time, found.endTime],
      [date, endDate, doubts, true, null, null],
    );
  });
}

const sameDay = (time, endTime) => ['2027-01-09', time, '2027-01-09', endTime];
const nextDay = (time, endTime) => ['2027-01-09', time, '2027-01-10', endTime];
const overDays = { month: 1, day: 9, endDay: 11 };

// [名前, 印字(日は1月9日の土曜), [始まりの日, 時刻, 終わりの日, 時刻], 確かめてほしいこと, 今]
const timed = [
  ['15時 → 1時間', { time: '15:00' }, sameDay('15:00', '16:00')],
  ['分の無い 15', { time: '15' }, sameDay('15:00', '16:00')],
  ['13:30〜15:00', { time: '13:30', endTime: '15:00' }, sameDay('13:30', '15:00')],
  ['午後2時〜4時', { time: '2:00', period: '午後', endTime: '4:00' }, sameDay('14:00', '16:00')],
  ['90分', { time: '10:30', durationMinutes: 90 }, sameDay('10:30', '12:00')],
  ['終わりの時刻があれば、長さより優先する', { time: '10:00', endTime: '11:00', durationMinutes: 90 }, sameDay('10:00', '11:00')],
  ['夜の部 17:30', { time: '5:30', period: '夜' }, sameDay('17:30', '18:30')],

  ['なしの1時 → 午後', { time: '1:00' }, sameDay('13:00', '14:00'), ['meridiem']],
  ['なしの6時半〜8時 → 午後', { time: '6:30', endTime: '8:00' }, sameDay('18:30', '20:00'), ['meridiem']],
  ['6:30〜18:30 → 午前', { time: '6:30', endTime: '18:30' }, sameDay('06:30', '18:30'), ['meridiem']],
  ['5:00〜13:00 → 午前', { time: '5:00', endTime: '13:00' }, sameDay('05:00', '13:00'), ['meridiem']],
  ['6:00〜12:00 → 朝から昼', { time: '6:00', endTime: '12:00' }, sameDay('06:00', '12:00'), ['meridiem']],
  ['6:00〜正午 → 朝から昼', { time: '6:00', endTime: '12:00', endPeriod: '昼' }, sameDay('06:00', '12:00'), ['meridiem']],
  ['6:00〜夜12:00 → 夕方から真夜中', { time: '6:00', endTime: '12:00', endPeriod: '夜' }, nextDay('18:00', '00:00'), ['meridiem']],
  ['夜9:00〜12:00 → 真夜中まで', { time: '9:00', period: '夜', endTime: '12:00' }, nextDay('21:00', '00:00')],
  ['12:00〜3:00 → 昼から午後3時', { time: '12:00', endTime: '3:00' }, sameDay('12:00', '15:00'), ['endMeridiem']],
  ['9:30〜12:00', { time: '9:30', endTime: '12:00' }, sameDay('09:30', '12:00')],
  ['午前1:00〜5:00', { time: '1:00', period: '午前', endTime: '5:00', endPeriod: '午前' }, sameDay('01:00', '05:00')],
  ['午前1:00〜5:00、終わりに言葉なし', { time: '1:00', period: '午前', endTime: '5:00' }, sameDay('01:00', '05:00')],
  ['なしの7時 → そのまま', { time: '7:00' }, sameDay('07:00', '08:00')],
  ['なしの12時 → そのまま', { time: '12:00' }, sameDay('12:00', '13:00')],
  ['9:00〜5:00', { time: '9:00', endTime: '5:00' }, sameDay('09:00', '17:00'), ['endMeridiem']],
  ['10:00〜10:00 → 夜10時', { time: '10:00', endTime: '10:00' }, sameDay('10:00', '22:00'), ['endMeridiem']],
  ['10:00〜11:30 → 書いてあるまま', { time: '10:00', endTime: '11:30' }, sameDay('10:00', '11:30')],
  ['日の続く 10:00〜5:00', { ...overDays, time: '10:00', endTime: '5:00' }, ['2027-01-09', '10:00', '2027-01-11', '17:00'], ['endMeridiem']],

  ['22:50〜6:20 → 翌日', { time: '22:50', endTime: '6:20' }, nextDay('22:50', '06:20')],
  ['17:00〜9:00 → 24時間の書き方なので翌朝', { time: '17:00', endTime: '9:00' }, nextDay('17:00', '09:00')],
  ['22:00〜24:00', { time: '22:00', endTime: '24:00' }, nextDay('22:00', '00:00')],
  ['25:00 → 翌日の1時', { time: '25:00' }, ['2027-01-10', '01:00', '2027-01-10', '02:00']],

  ['期間は、最後の日の終わりまで', { ...overDays, time: '10:00' }, ['2027-01-09', '10:00', '2027-01-12', '00:00']],
  ['期間の始まりと終わりの時刻', { ...overDays, time: '15:00', endTime: '11:00' }, ['2027-01-09', '15:00', '2027-01-11', '11:00']],
  ['1泊、夜8時から3時', { day: 9, endDay: 10, time: '8:00', period: '夜', endTime: '3:00' }, nextDay('20:00', '03:00'), ['endMeridiem']],
  ['終わりの日が始まりと同じ', { month: 1, day: 9, endMonth: 1, endDay: 9, time: '9:30', endTime: '11:30' }, sameDay('09:30', '11:30')],
  ['3日間で時刻あり', { durationDays: 3, time: '10:00', endTime: '16:00' }, ['2027-01-09', '10:00', '2027-01-11', '16:00']],

  ['17時まで → 17時から', { endTime: '17:00' }, sameDay('17:00', '18:00')],
  ['5時まで → 午後5時から', { endTime: '5:00' }, sameDay('17:00', '18:00'), ['meridiem']],
  ['期間で17時まで → 始まりは空ける', { ...overDays, endTime: '17:00' }, ['2027-01-09', null, '2027-01-11', '17:00']],

  ['日付が読めなくても、時刻は残す', { ...nowhere, time: '10:30', endTime: '12:30' }, [null, '10:30', null, '12:30']],
  ['日付が読めず、終わりが無い', { ...nowhere, time: '16:20' }, [null, '16:20', null, '17:20']],
  ['日付が読めず、長さがある', { ...nowhere, time: '16:20', durationMinutes: 20 }, [null, '16:20', null, '16:40']],
  ['日付が読めず、日をまたぐ', { ...nowhere, time: '22:50', endTime: '6:20' }, [null, '22:50', null, '06:20']],

  ['始まりの時刻が読めない', { unreadable: ['time'] }, sameDay(null, null)],
  ['読めないとした時刻は、値があっても使わない', { time: '10:00', unreadable: ['time'] }, sameDay(null, null)],
  ['始まりが読めず、終わりは読める', { endTime: '15:00', unreadable: ['time'] }, sameDay(null, '15:00')],
  ['始まりが読めず、終わりは5時', { endTime: '5:00', unreadable: ['time'] }, sameDay(null, '17:00'), ['endMeridiem']],
  ['始まりが読めなければ、長さから終わりを決めない', { durationMinutes: 90, unreadable: ['time'] }, sameDay(null, null)],
  ['終わりの時刻が読めない', { time: '18:00', endTime: '19:30', unreadable: ['endTime'] }, sameDay('18:00', null)],
  ['「□時まで」', { unreadable: ['endTime'] }, sameDay(null, null)],
  ['両方の時刻が読めない', { unreadable: ['time', 'endTime'] }, sameDay(null, null)],
  ['終わりの日だけ読めない', { ...overDays, time: '10:00', endTime: '16:00', unreadable: ['endDate'] }, ['2027-01-09', '10:00', null, '16:00']],
  ['終わりの日が読めず、時刻は始まりだけ', { ...overDays, time: '10:00', unreadable: ['endDate'] }, ['2027-01-09', '10:00', null, null]],

  ['今日の8時、もう過ぎた → 夜にしない', { month: 12, day: 25, weekday: '金', time: '8:00' }, ['2026-12-25', '08:00', '2026-12-25', '09:00']],
  ['今日の8時、もう過ぎた → 明日にしない', { month: 12, day: 25, weekday: '金', time: '20:00' }, ['2026-12-25', '20:00', '2026-12-25', '21:00'], [], '2026-12-25T23:00'],
  ['曜日も午前午後も確かめる', { weekday: '日', time: '3:00' }, sameDay('15:00', '16:00'), ['weekday', 'meridiem']],
];

for (const [name, fields, expected, doubts = [], now = NOW] of timed) {
  test(`時刻あり: ${name}`, () => {
    const found = draft({ ...saturday, ...(fields.day && { weekday: null }), ...fields }, now);
    assert.deepEqual([found.date, found.time, found.endDate, found.endTime], expected);
    assert.deepEqual([found.doubts, found.allDay], [doubts, false]);
  });
}

// 1件の中の崩れた値は、その欄だけを読めなかったものにする。
const good = { ...saturday, time: '10:00', endTime: '12:00' };
const malformed = [
  ['13月', { month: 13 }, { date: null, endDate: null }],
  ['0日', { day: 0 }, { date: null, endDate: null }],
  ['2月30日', { month: 2, day: 30 }, { date: null, endDate: null }],
  ['平年の2月29日', { month: 2, day: 29, year: '2027' }, { date: null, endDate: null }],
  ['文字の日', { day: '九' }, { date: null, endDate: null }],
  ['小数の月', { month: 1.5 }, { date: null, endDate: null }],
  ['大きすぎる日', { day: 1e300 }, { date: null, endDate: null }],
  ['読めない字の混じった年', { year: '202□' }, { date: null, endDate: null }],
  ['1桁の年', { year: '9' }, { date: null, endDate: null }],
  ['終わりの日が32日', { endDay: 32 }, { endDate: null }],
  ['終わりの月だけ', { endMonth: 1 }, { endDate: null }],
  ['負の日数', { durationDays: -1 }, { endDate: null }],
  ['長すぎる日数', { durationDays: 1e12 }, { endDate: null }],
  ['19:□□', { time: '19:□□' }, { time: null }],
  ['25:70', { time: '25:70' }, { time: null }],
  ['30時', { time: '30:00' }, { time: null }],
  ['知らない言葉', { period: 'いつか' }, { time: null }],
  ['終わりが 12:□□', { endTime: '12:□□' }, { endTime: null }],
  ['負の長さ', { endTime: null, durationMinutes: -30 }, { endTime: null }],
  ['長すぎる長さ', { endTime: null, durationMinutes: 1e12 }, { endTime: null }],
  ['空の題名', { title: ' ' }, { title: null }],
  ['題名なし', { title: null }, { title: null }],
  ['読めない題名', { title: '□□会', unreadable: ['title'] }, { title: null }],
];

test('崩れた値はその欄だけを空にし、ほかの欄もほかの下書きも捨てない', () => {
  const whole = draft(good);
  assert.deepEqual([whole.date, whole.time, whole.endDate, whole.endTime], sameDay('10:00', '12:00'));
  const found = drafts([printed('前', good), ...malformed.map(([, fields]) => printed('予定', { ...good, ...fields })), printed('後', good)]);
  assert.equal(found.length, malformed.length + 2);
  assert.deepEqual([found[0], found.at(-1)], [{ ...whole, title: '前' }, { ...whole, title: '後' }]);
  malformed.forEach(([name, , emptied], index) => assert.deepEqual(found[index + 1], { ...whole, ...emptied }, name));
});

test('形そのものが違う1件は、全部が空の下書きになる', () => {
  const empty = { title: null, date: null, time: null, endDate: null, endTime: null, allDay: true, phrase: '', doubts: [] };
  assert.deepEqual(drafts([null, '予定', {}, { unreadable: 'date', phrase: 5 }]), Array(4).fill(empty));
});

test('題名と印字は、余分な空白を除いて写す', () => {
  const [found] = drafts([printed(`  冬の\n音楽会 ${'あ'.repeat(300)}`, { ...saturday, phrase: ' 1月9日(土) ' })]);
  assert.ok(found.title.startsWith('冬の 音楽会 あ'));
  assert.equal(found.title.length, 200);
  assert.equal(found.phrase, '1月9日(土)');
});

test('下書きは、紙の順に40件まで', () => {
  const found = drafts(Array.from({ length: 45 }, (_, index) => printed(`${index + 1}件目`, saturday)));
  assert.equal(found.length, 40);
  assert.deepEqual([found[0].title, found[39].title], ['1件目', '40件目']);
});
