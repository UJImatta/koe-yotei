// スマホの画面の写し。会話、店、行事はすべて架空で、実在のアプリの絵柄は使わない。
const page = (body, { back = '#fff', ink = '#1b1f24', clock = '10:02' } = {}) => `
  <div style="height:100%;background:${back};color:${ink};font-family:'Noto Sans JP','Yu Gothic UI',sans-serif;font-size:15px;line-height:1.55">
    <div style="display:flex;justify-content:space-between;padding:8px 20px;font-size:13px"><span>${clock}</span><span>5G　78%</span></div>${body}</div>`;

const split = (text) => `<p style="text-align:center;margin:14px 0"><span style="background:#0003;color:#fff;border-radius:12px;padding:3px 12px;font-size:12px">${text}</span></p>`;
const bubble = (mine, text, at) => `<div style="display:flex;flex-direction:${mine ? 'row-reverse' : 'row'};align-items:flex-end;gap:6px;margin:8px 12px">
  <div style="max-width:250px;padding:9px 13px;border-radius:18px;background:${mine ? '#b9e6a5' : '#fff'};color:#111">${text}</div><span style="font-size:11px;color:#4a5560">${at}</span></div>`;

/** `lines` は、見出しなら文字、発言なら [自分か, 本文, 時刻]。 */
const chat = (name, lines) => page(`<div style="padding:10px 18px;background:#fff;font-size:18px;font-weight:700">‹　${name}</div>
  ${lines.map((line) => (typeof line === 'string' ? split(line) : bubble(...line))).join('')}
  <div style="position:absolute;bottom:0;left:0;right:0;background:#fff;padding:12px 18px;color:#99a">＋　　メッセージを入力</div>`, { back: '#a9c3dc' });

const mail = ({ subject, from, at, body }) => page(`<div style="padding:14px 20px"><p>←</p>
  <h1 style="font-size:21px;line-height:1.4;margin:14px 0">${subject}</h1>
  <p style="font-weight:700">${from}</p><p style="font-size:12px;color:#667">${at}　To: 自分</p>
  <div style="margin-top:22px;font-size:15px;line-height:1.8">${body}</div></div>`);

export const SCREENS = {
  // ---- 最初に固定した画面 ----
  s01: chat('さき', ['今日', [false, '明日ひま?', '9:41'], [true, 'ひまだよー', '9:42'], [false, 'じゃあ13時に駅の北口ね!', '9:43'], [true, 'おっけー', '9:43']]),
  s02: chat('ゼミ同期(6)', ['12月18日(金)', [false, '忘年会のお知らせです!<br>再来週の火曜、19時から<br>場所は「味処 まんげつ」', '20:15'], [false, 'いきます!', '20:20'], '今日', [true, '返事遅れてごめん、参加で!', '9:58']]),
  s03: chat('新年会(4)', ['12月25日(金)', [false, '新年会、1/9(土)の18時からでどう?', '21:02'], [true, '18時はバイト終わらないかも', '21:05'], [false, 'じゃあ19時からにしよう', '21:06'], [true, 'それなら行ける!', '21:06'], [false, 'おっけー、いつもの店で予約しとくね', '21:08']]),
  s04: chat('けんと', ['今日', [false, 'ボウリングいつにする?', '9:20'], [false, '1/16(土)か1/17(日)の14時からで空いてるよ', '9:20'], [true, 'どっちでもいけるよ', '9:31'], [false, 'じゃあみんなに聞いとく', '9:32']]),
  s05: mail({ subject: '【ネイルサロン ひなた】ご予約が確定しました', from: 'ネイルサロン ひなた', at: '12月26日 9:12', body: `このたびはご予約ありがとうございます。<br><br>■ご予約日時<br>2027年1月7日(木) 14:30<br><br>■メニュー<br>ハンド ワンカラー(所要時間 90分)<br><br>■担当<br>もり<br><br>ご変更はお電話でお願いいたします。<br>営業時間 10:00〜19:00(水曜定休)` }),
  s06: mail({ subject: 'お荷物のお届け予定', from: 'かもめ運輸', at: '12月26日 7:30', body: `ご注文日:12月24日<br>品名:本棚(組み立て式)<br><br><b>お届け予定日時<br>12月28日(月) 19時〜21時</b><br><br>ご不在の場合は、不在票をお入れします。` }),
  s07: page(`<div style="height:230px;background:linear-gradient(135deg,#5b2a86,#e0407b);display:flex;align-items:end;padding:20px"><h1 style="font-size:30px;line-height:1.3">WINTER SOUND<br>GARDEN 2027</h1></div>
    <div style="padding:22px"><p style="font-size:24px;font-weight:700">2027.2.11 <span style="font-size:15px">THU・祝</span></p><p style="font-size:18px;margin-top:6px">OPEN 16:30 / START 17:30</p><p style="margin-top:14px">ほしみ文化ホール 大ホール</p>
    <div style="margin-top:26px;border-top:1px solid #555;padding-top:16px"><p style="font-weight:700">チケット</p><p>全席指定 6,800円</p><p>一般発売 1/16(土) 10:00〜</p></div></div>`, { back: '#15121c', ink: '#f2eef8' }),
  s08: page(`<div style="padding:16px 20px"><p style="font-weight:700">つくよみ プログラミング部 <span style="color:#789;font-weight:400">・3時間前</span></p>
    <p style="font-size:17px;margin-top:10px">オンライン勉強会やります🎉<br><br>📅 1/13(水) 21:00〜22:30<br>📝 テーマ:はじめてのGit<br><br>参加したい人はプロフィールのフォームから申し込んでね(1/11(月)〆切)</p>
    <p style="color:#789;margin-top:22px">♡ 48　　↻ 12　　💬 5</p></div>`),
  s09: page(`<div style="background:#24476b;color:#fff;padding:14px 20px;font-size:18px;font-weight:700">授業ポータル　課題と試験</div>
    ${[['情報社会論', 'レポート提出', '提出期限 1月15日(金) 23:59', '公開日 12月21日'], ['統計学入門', '小テスト', '1月12日(火) 2限', '範囲 第8回〜第11回']].map(([a, b, c, d]) => `<div style="margin:14px;border:1px solid #cdd6e0;border-radius:10px;padding:14px"><p style="font-size:13px;color:#567">${a}</p><p style="font-size:18px;font-weight:700">${b}</p><p style="font-size:16px;margin-top:6px">${c}</p><p style="font-size:13px;color:#778">${d}</p></div>`).join('')}`),
  s10: page(`<div style="margin:24px 18px;background:#fff;border-radius:16px;padding:22px;color:#222"><p style="font-size:13px;color:#777">参加証</p><h1 style="font-size:24px;margin:6px 0 16px">けやき杯 バドミントン大会</h1><p style="font-size:18px;font-weight:700">1月10日(日)</p><p style="font-size:16px;margin-top:6px">受付 9:00<br>競技 10:00〜15:00</p><p style="margin-top:14px">けやき市民体育館 第1アリーナ</p><p style="margin-top:18px;font-size:13px;color:#777">参加番号 0147</p></div>`, { back: '#3f7d58' }),
  s11: chat('みお', ['今日', [false, 'このあいだのカフェよかったね〜', '8:50'], [true, 'ね!また行こ', '8:55'], [false, '今度ごはんも行きたいな', '8:56'], [true, 'いつでもいいよ〜', '9:01']]),

  // ---- 調整用 ----
  x01: chat('りく', ['今日', [false, '新しいゲーム買った', '9:10'], [true, 'いいな!やりたい', '9:12'], [false, '今日の夜8時から通話つないでやろ', '9:13'], [true, 'やる', '9:13']]),
  x02: chat('フットサル(9)', ['12月21日(月)', [false, '今週の日曜、11時集合で!', '18:40'], [false, '持ち物はシューズだけです', '18:41'], '12月22日(火)', [true, '了解!', '7:30']]),
  x03: chat('はるか', ['12月25日(金)', [false, 'ごめん、1/6(水)のランチ行けなくなった', '12:10'], [true, 'ありゃ、じゃあ1/8(金)の12時は?', '12:15'], [false, 'その日なら大丈夫!', '12:16'], [true, 'じゃあそれで〜', '12:16']]),
  x04: mail({ subject: '予約資料が用意できました', from: 'あおば町立図書館', at: '12月26日 8:00', body: `ご予約の資料が用意できましたので、お知らせします。<br><br>書名:星をつなぐ手紙<br>受取館:本館<br>取り置き期限:1月6日(水)<br><br>期限を過ぎると、次の方にお回しします。` }),
  x05: page(`<div style="padding:22px"><p style="font-size:13px;color:#777">特別展</p><h1 style="font-size:30px;line-height:1.35">ちいさな機械の<br>百年</h1><p style="font-size:18px;font-weight:700;margin-top:24px">1月15日(金)〜1月31日(日)</p><p>10:00〜17:00</p><p style="margin-top:16px">すずらん科学館 2階</p><p style="margin-top:24px;background:#eee;padding:12px;border-radius:8px">前売券 発売中<br>一般 900円 / 学生 500円</p></div>`),
  x06: page(`<div style="padding:16px 20px"><p style="font-weight:700">ねむりひつじ</p><p style="font-size:17px;margin-top:10px">明日15時から雑談配信します!<br>今年最後なのでみんな来てね🐑</p><p style="color:#789;margin-top:14px">2026/12/25 20:14</p><p style="color:#789;margin-top:14px">♡ 230　　↻ 41</p></div>`, { back: '#0f1418', ink: '#e7edf2' }),
  x07: chat('ゆい', ['昨日', [false, '写真送るね!', '18:02'], [true, 'ありがとう!めっちゃいい', '18:10'], '今日', [false, '今日寒すぎない?', '8:15'], [true, 'ほんとそれ', '8:20']]),
  x08: page(`<div style="padding:20px"><p style="font-size:13px;color:#667">ご予約内容</p><h1 style="font-size:22px">わたり鳥航空 WT 305便</h1><p style="margin-top:18px;font-size:18px;font-weight:700">2027/02/03(水)</p><div style="display:flex;justify-content:space-between;margin-top:12px;font-size:26px;font-weight:700"><span>07:25</span><span>→</span><span>08:55</span></div><div style="display:flex;justify-content:space-between"><span>東の空港</span><span>北の空港</span></div><p style="margin-top:22px">座席 14C　予約番号 K7QX2M</p><p style="font-size:13px;color:#667">予約日 2026/12/20</p></div>`),
};
