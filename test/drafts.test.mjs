import test from 'node:test';
import assert from 'node:assert/strict';
import { edit, leadOf, newDraft, problemsOf, readyToSave, rowOf } from '../docs/drafts.mjs';

const TODAY = '2026-12-25';

/** What the server sends for `1月16日(土) 10:00〜12:00 手しごと市`, with changes. */
const read = (changes = {}) => ({
  title: '手しごと市', date: '2027-01-16', time: '10:00', endDate: '2027-01-16', endTime: '12:00', allDay: false,
  phrase: '1月16日(土) 10:00〜12:00', doubts: [], ...changes,
});
const allDay = (changes = {}) => read({ time: null, endTime: null, allDay: true, ...changes });
/** Applies [field, value] edits in order. */
const edited = (from, ...edits) => edits.reduce((draft, [field, value]) => edit(draft, field, value), newDraft(from));
const fieldsOf = (draft) => problemsOf(draft).map(({ field }) => field);
const stampsOf = ({ date, time, endDate, endTime }) => [date, time, endDate, endTime];
const notesOf = (draft) => rowOf(draft, TODAY).notes;

test('全部読めた予定は、閉じた行で、チェックが付いて届く', () => {
  const draft = newDraft(read());
  assert.equal(draft.chosen, true);
  assert.equal(draft.open, false);
  assert.deepEqual(rowOf(draft, TODAY), {
    name: '手しごと市', when: '2027年1月16日(土) 10:00〜12:00', notes: [], problems: [],
  });
  assert.equal(newDraft(allDay()).open, false);
  assert.equal(rowOf(newDraft(allDay()), TODAY).when, '2027年1月16日(土) 終日');
});

test('読めなかったところがあれば、最初から開いていて、どこかが分かる', () => {
  const cases = [
    [{ title: null }, ['title'], '2027年1月16日(土) 10:00〜12:00'],
    [{ date: null, endDate: null }, ['date'], '日付は未入力 10:00〜12:00'],
    [{ time: null, endTime: null }, ['time'], '2027年1月16日(土) 時刻は未入力'],
    [{ time: null }, ['time'], '2027年1月16日(土) 時刻は未入力'],
    [{ endTime: null }, ['endTime'], '2027年1月16日(土) 10:00〜 終わりは未入力'],
    [{ endDate: null }, ['endDate'], '2027年1月16日(土) 10:00〜12:00'],
    [{ title: null, date: null, time: null, endDate: null, endTime: null }, ['title', 'date', 'time'], '日付は未入力 時刻は未入力'],
  ];
  for (const [changes, fields, when] of cases) {
    const draft = newDraft(read(changes));
    const label = JSON.stringify(changes);
    assert.equal(draft.open, true, label);
    assert.deepEqual(fieldsOf(draft), fields, label);
    for (const { words } of problemsOf(draft)) assert.match(words, /読めませんでした。もとを見て/, label);
    assert.equal(rowOf(draft, TODAY).when, when, label);
  }
  assert.equal(rowOf(newDraft(read({ title: null })), TODAY).name, '名前は未入力');
  assert.deepEqual(fieldsOf(newDraft(allDay({ date: null, endDate: null }))), ['date']);
});

test('自分で消したところは、「読めませんでした」とは言わない', () => {
  for (const [field, value] of [['title', ''], ['title', ' 　'], ['date', ''], ['time', ''], ['endDate', ''], ['endTime', '']]) {
    const [problem] = problemsOf(edited(read(), [field, value]));
    assert.equal(problem.field, field);
    assert.doesNotMatch(problem.words, /読めません/, field);
  }
});

test('ありえない日時は、直すところとして出る', () => {
  assert.deepEqual(fieldsOf(edited(read(), ['endDate', '2027-01-15'])), ['endDate']);
  assert.deepEqual(fieldsOf(edited(read(), ['endTime', '09:59'])), ['endTime']);
  assert.deepEqual(fieldsOf(edited(read(), ['endTime', '10:00'])), ['endTime']);
  assert.deepEqual(fieldsOf(edited(read(), ['endTime', '10:01'])), []);
  assert.deepEqual(fieldsOf(edited(read(), ['endDate', '2027-01-17'], ['endTime', '01:00'])), []);
  assert.deepEqual(fieldsOf(edited(allDay(), ['endDate', '2027-01-15'])), ['endDate']);
  // PC で年を「27」とだけ打つと、27年になる。
  assert.deepEqual(fieldsOf(edited(read(), ['date', '0027-01-16'])), ['date']);
});

test('始まりの日を変えると、終わりの日も同じ日数だけ動く', () => {
  assert.deepEqual(stampsOf(edited(read(), ['date', '2027-01-30'])), ['2027-01-30', '10:00', '2027-01-30', '12:00']);
  assert.equal(edited(allDay({ endDate: '2027-01-18' }), ['date', '2027-02-27']).endDate, '2027-03-01');
  assert.equal(edited(allDay({ endDate: '2027-01-18' }), ['date', '2026-12-30']).endDate, '2027-01-01');
});

test('始まりの日を消してから入れ直しても、長さは変わらない', () => {
  const draft = edited(allDay({ endDate: '2027-01-18' }), ['date', ''], ['date', '2027-01-20']);
  assert.equal(draft.endDate, '2027-01-22');
});

test('日付が読めなかった予定は、始まりの日を入れると終わりの日も入る', () => {
  const draft = edited(read({ date: null, endDate: null }), ['date', '2027-01-19']);
  assert.deepEqual(stampsOf(draft), ['2027-01-19', '10:00', '2027-01-19', '12:00']);
  assert.deepEqual(problemsOf(draft), []);
});

test('紙にあって読めなかった終わりの日は、始まりの日を直しても勝手に埋まらない', () => {
  const draft = edited(read({ endDate: null }), ['date', '2027-01-17']);
  assert.equal(draft.endDate, null);
  assert.deepEqual(fieldsOf(draft), ['endDate']);
});

test('終わりだけ読めた予定は、始まりを1字ずつ打っても終わりが動かない', () => {
  // 日付の欄は、「14」と打つ途中の「1」でも値になる。
  const days = edited(allDay({ date: null, endDate: '2027-01-16' }), ['date', '2027-01-01'], ['date', '2027-01-14']);
  assert.deepEqual([days.date, days.endDate], ['2027-01-14', '2027-01-16']);
  const clocks = edited(read({ time: null }), ['time', '10:03'], ['time', '10:30']);
  assert.deepEqual([clocks.time, clocks.endTime], ['10:30', '12:00']);
});

test('始まりの時刻を変えると、終わりの時刻も動く。日をまたげば日も動く', () => {
  assert.deepEqual(stampsOf(edited(read(), ['time', '13:30'])), ['2027-01-16', '13:30', '2027-01-16', '15:30']);
  assert.deepEqual(stampsOf(edited(read(), ['time', '23:00'])), ['2027-01-16', '23:00', '2027-01-17', '01:00']);
  assert.deepEqual(stampsOf(edited(read(), ['time', '23:00'], ['time', '09:00'])), ['2027-01-16', '09:00', '2027-01-16', '11:00']);
  assert.deepEqual(stampsOf(edited(read(), ['time', ''], ['time', '11:00'])), ['2027-01-16', '11:00', '2027-01-16', '13:00']);
});

test('時刻が読めなかった予定は、始まりを入れると1時間になり、そのことが書いてある', () => {
  const draft = edited(read({ time: null, endTime: null }), ['time', '14:03'], ['time', '14:30']);
  assert.deepEqual(stampsOf(draft), ['2027-01-16', '14:30', '2027-01-16', '15:30']);
  assert.deepEqual(problemsOf(draft), []);
  assert.match(notesOf(draft).join(), /1時間後/);
  assert.deepEqual(notesOf(edit(draft, 'endTime', '16:00')), []);
});

test('始まりが読めて終わりだけ読めないときは、終わりを勝手に決めない', () => {
  const draft = edited(read({ endTime: null }), ['time', '10:30']);
  assert.equal(draft.endTime, null);
  assert.deepEqual(fieldsOf(draft), ['endTime']);
  assert.equal(edit(edit(draft, 'endTime', '11:30'), 'time', '11:00').endTime, '12:00');
});

test('終日を外すと、時刻を決めずに聞く。付け直せば元に戻る', () => {
  const draft = edited(allDay(), ['allDay', false]);
  assert.deepEqual([draft.time, draft.endTime], [null, null]);
  assert.deepEqual(fieldsOf(draft), ['time']);
  assert.doesNotMatch(problemsOf(draft)[0].words, /読めません/);
  assert.deepEqual(fieldsOf(edit(draft, 'allDay', true)), []);
  assert.equal(edit(draft, 'time', '09:00').endTime, '10:00');

  const days = edited(allDay({ endDate: '2027-01-18' }), ['allDay', false], ['time', '09:00']);
  assert.deepEqual(fieldsOf(days), ['endTime']);
});

test('確かめてほしいことは、行に出るが、入れるのは止めない', () => {
  const doubts = ['weekday', 'past', 'meridiem'];
  const draft = newDraft(read({ doubts }));
  assert.equal(notesOf(draft).length, 3);
  assert.deepEqual(problemsOf(draft), []);
  assert.equal(draft.open, false);
});

test('確かめてほしいことは、そこを直すと消える', () => {
  const draft = newDraft(read({ doubts: ['weekday', 'past', 'meridiem'] }));
  assert.match(notesOf(edit(draft, 'date', '2027-01-23')).join(), /^午前か午後か[^,]*$/);
  assert.deepEqual(notesOf(edit(draft, 'time', '09:00')).length, 2);
  for (const [field, value] of [['title', '市'], ['endDate', '2027-01-17'], ['endTime', '13:00'], ['open', true]]) {
    assert.equal(notesOf(edit(draft, field, value)).length, 3, field);
  }
  const guessedEnd = newDraft(read({ doubts: ['endUndated', 'endMeridiem'] }));
  assert.equal(notesOf(edit(guessedEnd, 'time', '13:00')).length, 2);
  assert.match(notesOf(edit(guessedEnd, 'endTime', '16:00')).join(), /終わりの日/);
  assert.match(notesOf(edit(guessedEnd, 'endDate', '2027-02-02')).join(), /終わりの時刻/);
  // 終日にすれば、時刻の話は要らない。
  assert.equal(notesOf(edit(draft, 'allDay', true)).length, 2);
});

test('入れるのは、チェックの付いた予定だけ', () => {
  const drafts = [
    newDraft(read({ title: ' 手しごと市 ' })),
    edited(read({ title: '外す', date: null }), ['chosen', false]),
    newDraft(allDay({ title: '申込締切', endDate: '2027-01-18' })),
  ];
  assert.deepEqual(readyToSave(drafts), {
    events: [
      { title: '手しごと市', start: '2027-01-16T10:00', end: '2027-01-16T12:00', allDay: false },
      { title: '申込締切', start: '2027-01-16', end: '2027-01-18', allDay: true },
    ],
  });
  assert.deepEqual(rowOf(drafts[1], TODAY).problems, []);
  assert.deepEqual(readyToSave([drafts[1]]), { events: [] });
});

test('止まるときは、上から最初の直すところを返す', () => {
  const drafts = [newDraft(read()), newDraft(read({ time: null })), newDraft(read({ title: null }))];
  const { problem, events } = readyToSave(drafts);
  assert.deepEqual([problem.index, problem.field, events], [1, 'time', undefined]);
  assert.equal(problem.words, problemsOf(drafts[1])[0].words);
  assert.match(leadOf(drafts, true), /あと2件/);
  assert.doesNotMatch(leadOf(drafts.slice(0, 1), true), /あと/);
});
