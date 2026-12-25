// 試験に使う紙の絵柄。店、施設、人の名前はすべて架空。日時の正解は test/photos/*.json にある。
// 覆いの種類: finger(右からの指)、thumb(下からの指)、stain(しみ)、glare(反射)、smear(手ぶれ、にじみ)。

const A4 = { width: 1240, height: 1754 };
const CARD = { width: 1050, height: 720 };
const SLIP = { width: 720, height: 1300 };
const HALF = { width: 1240, height: 900 };

// style="…" の中に入れるので、名前は一重の引用符で囲む。
const GOTHIC = "'Yu Gothic','Noto Sans JP'";
const ROUND = "'UD Digi Kyokasho N','UD デジタル 教科書体 N','UD Digi Kyokasho NK-R'";
const MINCHO = "'Yu Mincho','BIZ UDMincho'";
const OLD = "'MS Mincho'";
const PLAIN = "'MS Gothic'";
const UD = "'BIZ UDGothic'";
const HAND = "'Yusei Magic'";

const hand = (text, size = 46, tilt = -2, more = '') =>
  `<span style="font-family:${HAND};color:#1d2f78;font-size:${size}px;display:inline-block;transform:rotate(${tilt}deg);${more}">${text}</span>`;
const done = (text) => hand(text, 46, -2, 'text-decoration:line-through 5px');
const cover = (kind, text) => `<span class="cover ${kind}">${text}</span>`;

/** 役所や学校の文書の形。 */
const letter = ({ date, to, from, title, body, font = OLD }) => `
  <div style="font-family:${font};font-size:32px;line-height:1.9;padding:110px 120px">
    <p style="text-align:right">${date}</p><p>${to}</p><p style="text-align:right">${from}</p>
    <h1 style="font-size:46px;text-align:center;margin:50px 0 40px;font-weight:700">${title}</h1>${body}</div>`;

const rows = (list, style = '') =>
  `<table style="border-collapse:collapse;width:100%;${style}">${list.map((cells) =>
    `<tr>${cells.map((cell) => `<td style="border:2px solid #444;padding:14px 18px">${cell}</td>`).join('')}</tr>`).join('')}</table>`;

export const PAPERS = {
  // ---- チラシ ----
  g01: { size: A4, html: `<div style="background:#f7e9cf;height:100%;padding:90px 80px;font-family:${ROUND};color:#4b2e1a;text-align:center">
    <p style="font-size:40px">第7回 みどり坂</p><h1 style="font-size:150px;color:#b4482c;line-height:1.15">冬の手しごと市</h1>
    <p style="font-size:36px;margin:20px 0 60px">木のうつわ・編みもの・焼き菓子など 42店</p>
    <div style="background:#b4482c;color:#fff;border-radius:40px;padding:50px;font-size:82px;font-weight:700;line-height:1.35">1月16日(土)・17日(日)<br>10:00〜16:00<div style="font-size:42px">※17日は15:00まで</div></div>
    <p style="font-size:44px;margin-top:60px">みどり坂公民館 1階ホール</p><p style="font-size:32px;margin-top:20px">入場無料 / 駐車場20台<br>主催 みどり坂手しごと市の会</p>
    <div style="display:flex;gap:30px;justify-content:center;margin-top:70px">${['#d99a5b', '#7c9a6a', '#c9b458'].map((c) => `<div style="width:280px;height:280px;border-radius:50%;background:${c}"></div>`).join('')}</div></div>` },
  g02: { size: A4, html: `<div style="background:#14213d;color:#f5ecd7;height:100%;padding:130px 100px;font-family:${MINCHO}">
    <p style="font-size:38px;letter-spacing:.3em">PIANO RECITAL</p><h1 style="font-size:110px;margin:40px 0;line-height:1.3">星野 かなで<br>ピアノリサイタル</h1>
    <p style="font-size:34px">ショパン:夜想曲より / ドビュッシー:月の光 ほか</p><hr style="margin:80px 0;border-color:#c9a959">
    <p style="font-size:70px">2027年2月13日(土)</p><p style="font-size:50px;margin-top:20px">開場 13:30　開演 14:00</p>
    <p style="font-size:44px;margin-top:40px">かぜのね小ホール</p><p style="font-size:34px;margin-top:60px;line-height:1.9">全席指定 2,500円<br>チケット発売 1月8日(金) 10:00より<br>お問い合わせ 000-0000-0000(平日10:00〜18:00)</p></div>` },
  g03: { size: A4, html: `<div style="background:#e8f6ff;height:100%;padding:80px;font-family:${GOTHIC};color:#0b3954">
    <h1 style="font-size:92px;background:#ffd23f;padding:30px;border-radius:20px;text-align:center">親子でプログラミング<br>教室 <span style="color:#d7263d">全4回</span></h1>
    <p style="font-size:38px;margin:50px 0 30px">小学3年生〜6年生と保護者の方 10組</p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:26px;font-size:60px;font-weight:700">${[['①', '1/9', 'うごかそう'], ['②', '1/23', 'くりかえし'], ['③', '2/6', 'もし〜なら'], ['④', '2/20', '発表しよう']].map(([n, d, t]) => `<div style="background:#fff;border:6px solid #0b3954;border-radius:20px;padding:30px">${n} ${d}<div style="font-size:34px">${t}</div></div>`).join('')}</div>
    <p style="font-size:54px;font-weight:700;margin-top:50px">いずれも土曜日　10:30〜12:00</p><p style="font-size:36px;margin-top:30px;line-height:1.8">場所:ひばり台図書館 2階 学習室<br>費用:1回 500円(教材費)<br>持ち物:筆記用具、飲み物</p></div>` },
  g04: { size: A4, html: `<div style="background:#efe7da;height:100%;padding:100px;font-family:${MINCHO};color:#3a2c1d">
    <p style="font-size:40px">冬の企画展</p><h1 style="font-size:150px;line-height:1.25;margin:20px 0">むかしの<br>台所</h1>
    <div style="height:560px;background:linear-gradient(135deg,#8a6b4a,#c8a97e 60%,#5e4630);margin:40px 0"></div>
    <p style="font-size:58px;font-weight:700">1月9日(土)〜2月28日(日)</p><p style="font-size:42px;margin-top:16px">9:30〜17:00(入館は16:30まで)</p>
    <p style="font-size:34px;margin-top:24px;line-height:1.8">休館日:月曜日(1月11日は開館し、12日は休館)<br>観覧料:一般 300円、中学生以下 無料<br>会場:くるみ野郷土資料館</p></div>` },
  g05: { size: A4, html: `<div style="background:#fff8f0;height:100%;padding:110px 90px;font-family:${MINCHO};writing-mode:vertical-rl;color:#222">
    <h1 style="font-size:200px;color:#c1121f;letter-spacing:.1em">港の朝市</h1>
    <p style="font-size:84px;font-weight:700;margin-right:50px;line-height:1.7">十月四日(日)<br>午前九時から午後一時まで</p>
    <p style="font-size:50px;margin-right:60px;line-height:1.9">とれたての魚と野菜　三十店<br>先着百名様に　あら汁をふるまいます</p>
    <p style="font-size:44px;margin-right:50px">ところ　しおかぜ漁港　荷さばき所</p><p style="font-size:34px;margin-right:30px">小雨決行　主催　しおかぜ朝市の会</p></div>` },
  g06: { size: A4, html: `<div style="background:#fff;height:100%;font-family:${GOTHIC};color:#111"><div style="background:#0a7d5a;color:#fff;padding:110px 90px"><p style="font-size:40px">2028年卒 対象</p><h1 style="font-size:120px;line-height:1.2">OPEN<br>COMPANY<br>説明会</h1></div>
    <div style="padding:80px 90px"><div style="display:flex;gap:40px;align-items:baseline;font-size:120px;font-weight:700">1.21<span style="font-size:52px">THU</span><span style="font-size:56px">18:30 - 20:00</span></div><p style="font-size:38px">オンライン開催(前日までにURLを送ります)</p>
    <div style="display:flex;gap:40px;align-items:baseline;font-size:120px;font-weight:700;margin-top:50px">1.26<span style="font-size:52px">TUE</span><span style="font-size:56px">18:30 - 20:00</span></div><p style="font-size:38px">本社セミナールーム 5F</p>
    <p style="font-size:34px;margin-top:80px;line-height:1.8">株式会社ソラマメ計画 採用担当<br>要予約・服装自由・参加費なし</p></div></div>` },
  g07: { size: A4, html: `<div style="background:#c8102e;color:#fff;height:100%;padding:90px;font-family:${MINCHO};text-align:center"><p style="font-size:46px">ことぶき亭</p><h1 style="font-size:190px">新春寄席</h1>
    <div style="background:#fff;color:#222;padding:60px 40px;margin-top:50px"><p style="font-size:74px;font-weight:700">令和9年1月30日(土)</p>
    <div style="display:flex;justify-content:space-around;margin-top:50px;font-size:54px"><div><p style="background:#222;color:#fff;padding:6px 30px">昼の部</p><p style="margin-top:20px">開演 13:00</p><p style="font-size:36px">(開場 12:30)</p></div><div><p style="background:#222;color:#fff;padding:6px 30px">夜の部</p><p style="margin-top:20px">開演 17:30</p><p style="font-size:36px">(開場 17:00)</p></div></div></div>
    <p style="font-size:46px;margin-top:60px;line-height:1.8">出演　空豆亭ころ助 / 三日月家まる / 奇術 ミラー高森<br>木戸銭　前売 1,800円　当日 2,200円</p><p style="font-size:38px;margin-top:50px">昼夜入替制</p></div>` },
  g08: { size: A4, html: `<div style="background:linear-gradient(160deg,#ff9f1c,#ff4040);color:#fff;height:100%;padding:90px;font-family:${GOTHIC};font-weight:700"><p style="font-size:46px">第12回</p><h1 style="font-size:112px;line-height:1.15;font-style:italic">さくら川<br>リバーサイドラン</h1>
    <p style="font-size:120px;margin-top:60px">3.14 <span style="font-size:64px">(日)</span></p><p style="font-size:46px">受付 7:30〜8:30　スタート 9:00</p>
    <div style="background:#fff;color:#333;border-radius:20px;padding:44px;margin-top:60px;font-size:40px;line-height:1.8">種目:10km / 5km / 親子1.5km<br>会場:さくら川河川敷公園<br>参加費:一般 3,000円 小中学生 1,000円<br><span style="color:#d00000">申込期間:1月12日(火)〜2月5日(金)</span></div><p style="font-size:34px;margin-top:40px">雨天決行・荒天中止</p></div>` },
  g09: { size: A4, html: `<div style="background:#2b3a35;color:#f4f1e8;height:100%;padding:100px;font-family:${HAND};border:26px solid #8b5e3c"><h1 style="font-size:110px;text-align:center">秋の料理教室</h1>
    <div style="margin-top:90px;font-size:56px;line-height:1.7"><p style="color:#ffd166">はじめてのスパイスカレー</p><p>10月22日(木) 18:30〜20:30</p><p style="color:#ffd166;margin-top:80px">季節の手まり寿司</p><p>11月19日(木) 18:30〜20:30</p></div>
    <p style="font-size:42px;margin-top:100px;line-height:1.8">各回 8名(先着順)　1回 3,800円<br>エプロンとふきんをお持ちください<br>キッチンこかげ</p></div>` },
  g10: { size: A4, html: `<div style="background:radial-gradient(circle at 70% 20%,#3a4a8c,#0b1026 70%);color:#fff;height:100%;padding:120px 90px;font-family:${GOTHIC}"><h1 style="font-size:140px;line-height:1.2">冬の星を<br>見る会</h1><p style="font-size:44px;margin-top:40px">オリオン大星雲と すばる</p>
    <p style="font-size:76px;font-weight:700;margin-top:240px">1月22日(金) 19:00〜20:30</p><p style="font-size:38px;margin-top:24px;color:#ffe08a">※曇りや雨のときは 1月29日(金) の同じ時間に延期します</p>
    <p style="font-size:42px;margin-top:100px;line-height:1.8">集合場所:つきみの丘 天文広場<br>定員:30名(申込不要)<br>暖かい服装でお越しください</p></div>` },

  // ---- 予約票 ----
  g11: { size: CARD, html: `<div style="padding:46px;font-family:${UD};background:#f3fbf7;height:100%;color:#0f5a45"><div style="display:flex;justify-content:space-between;font-size:40px;font-weight:700"><span>次回の予約</span><span>はなみずき歯科医院</span></div>
    <table style="border-collapse:collapse;width:100%;margin-top:24px;font-size:34px;text-align:center">${[['月　日', '曜', '時　間'], [done('12月 4日'), done('金'), done('午前 10:00')], [done('12月18日'), done('金'), done('午前 10:30')], [hand('1月 8日', 50, -3), hand('金', 50, 2), hand('午後 3:30', 50, -1)], ['　', '　', '　']].map((r) => `<tr>${r.map((c) => `<td style="border:3px solid #0f5a45;height:88px">${c}</td>`).join('')}</tr>`).join('')}</table>
    <p style="font-size:26px;margin-top:18px">変更は前日までにお電話ください　000-000-0000　休診 木・日・祝</p></div>` },
  g12: { size: CARD, html: `<div style="background:#1c1c1c;color:#eee;height:100%;padding:60px;font-family:${GOTHIC};text-align:center"><p style="font-size:60px;letter-spacing:.3em">hair kodama</p><p style="font-size:30px;margin-top:40px;letter-spacing:.2em">NEXT RESERVATION</p>
    <div style="background:#fff;border-radius:10px;padding:34px;margin-top:20px">${hand('1 / 24 (SUN)　11:00', 76)}<br>${hand('カット + カラー', 48, 1)}</div><p style="font-size:28px;margin-top:36px">定休日 火曜　営業 10:00 - 19:00　TEL 000-0000-0000</p></div>` },
  g13: { size: SLIP, html: `<div style="padding:50px 44px;font-family:${PLAIN};font-size:32px;line-height:1.75;color:#222"><p style="text-align:center;font-size:44px">いろり処 すみれ</p><p style="text-align:center">ご予約確認票</p><p>発行 2026/12/22 14:05</p><p>--------------------------------</p>
    <p>ご来店日 2026年12月30日(水)</p><p>お時間　 19:00</p><p>人数　　 4名様</p><p>お席　　 掘りごたつ 個室</p><p>コース　 冬の囲炉裏コース</p><p>　　　　 6,000円 x 4</p><p>--------------------------------</p><p>ご予約番号 R-00482</p><p>前日までの変更は無料です</p><p>営業時間 17:00-23:00</p><p>年始休業 1/1-1/3</p><p style="text-align:center;margin-top:40px;letter-spacing:4px;font-size:54px">||| || |||| | |||</p></div>` },
  g14: { size: A4, html: `<div style="padding:90px;font-family:${PLAIN};font-size:34px;color:#111;line-height:1.7"><div style="display:flex;justify-content:space-between"><h1 style="font-size:56px">検査・診察予約票</h1><span>発行日 2026/12/21</span></div>
    <p>患者番号 000-12345　　様</p>${rows([['検査名', '腹部超音波検査'], ['検査日', '2027年01月19日(火)'], ['受付時刻', '08:45 (2階 検査受付)'], ['検査開始', '09:15'], ['ご注意', '前日の21時以降は食事をとらないでください']], 'margin-top:40px;font-size:38px')}
    ${rows([['診療科', '消化器内科 (1診)'], ['診察日', '2027年01月26日(火)'], ['予約時刻', '10:30']], 'margin-top:60px;font-size:38px')}<p style="margin-top:70px">けやき通り病院　予約センター 000-000-0000<br>(平日 13:00〜16:30)</p></div>` },
  g15: { size: HALF, html: `<div style="padding:60px 70px;font-family:${GOTHIC};font-size:36px;color:#111;border:14px solid #0057b8;height:100%"><h1 style="font-size:60px;color:#0057b8">車検 ご予約票</h1><p style="margin:16px 0 26px">ご予約ありがとうございます。</p>
    ${rows([['<b>お預かり</b>', '<b style="font-size:50px">2月2日(火) 9:30</b>'], ['<b>お引き渡し予定</b>', '<b style="font-size:50px">2月4日(木) 17:00</b>'], ['お車', 'ミニバン(青)'], ['お持ち物', '車検証、自賠責保険証、納税証明書']])}<p style="font-size:30px;margin-top:26px">モーターガレージ とんぼ　受付 9:00〜19:00　水曜定休</p></div>` },
  g16: { size: A4, html: `<div style="padding:100px;font-family:${MINCHO};color:#2a2a2a;font-size:36px;line-height:1.9"><p style="text-align:center;font-size:58px;letter-spacing:.2em">湯の宿 こがらし</p><p style="text-align:center;margin-bottom:60px">ご宿泊予約の確認</p>
    <p>予約番号　KG-7731　　　予約受付日 2026/12/10</p><div style="border-top:3px solid #888;border-bottom:3px solid #888;margin:40px 0;padding:36px 0;font-size:44px"><p>チェックイン　　2027/02/11(木) 15:00</p><p>チェックアウト　2027/02/13(土) 11:00</p><p>ご宿泊　　　　　2泊 / 2名様</p></div>
    <p>お部屋　和室10畳 川側</p><p>お食事　夕食・朝食つき</p><p>合計　　68,000円(税込)</p><p style="margin-top:60px;font-size:30px">大浴場は 15:00〜24:00、翌朝 5:30〜10:00 にご利用いただけます。<br>キャンセル料は3日前から発生します。</p></div>` },
  g17: { size: SLIP, html: `<div style="padding:44px;font-family:${UD};background:#fffbe6;height:100%;font-size:32px;color:#333;line-height:1.7"><h1 style="font-size:52px;background:#333;color:#fff;text-align:center;padding:14px">ご不在連絡票</h1><p style="margin-top:24px">お届けにうかがいましたが、ご不在でした。</p><p>お届けした日時<br>${hand('12月25日 9時40分', 42)}</p><p>品名 ${hand('本', 42)}</p>
    <div style="border:5px solid #333;padding:24px;margin-top:30px"><p style="font-weight:700">再配達のご希望(受付済み)</p>${hand('12月27日(日)', 60)}<br>${hand('18時〜20時', 60, 1)}</div><p style="margin-top:30px">保管期限を過ぎると送り主へ戻します。</p><p>つばめ配送 若葉センター<br>受付時間 8:00〜19:00<br>000-0000-0000</p></div>` },
  g18: { size: HALF, html: `<div style="padding:60px 70px;font-family:${UD};font-size:36px;color:#143;background:#f4fff4;height:100%"><h1 style="font-size:54px;text-align:center">予防接種 予約のお知らせ</h1><p style="text-align:center;margin:14px 0 30px">この票を当日お持ちください</p>
    ${rows([['', '日にち', '時間'], ['1回目', '1月14日(木)', '14:00〜14:30'], ['2回目', '2月4日(木)', '14:00〜14:30']], 'font-size:46px;text-align:center')}<p style="margin-top:34px;line-height:1.8">会場　若葉保健センター 2階<br>持ち物　母子健康手帳、予診票、保険証<br>体温が37.5度以上のときは受けられません。</p></div>` },
  g19: { size: HALF, html: `<div style="padding:50px 60px;font-family:${GOTHIC};background:#eef3fb;height:100%;color:#112"><div style="display:flex;justify-content:space-between;font-size:38px"><b>高速夜行バス 乗車票</b><span>ムササビ交通</span></div><p style="font-size:60px;font-weight:700;margin-top:40px">乗車日　2027年 1月 3日(日)</p>
    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:50px"><div><p style="font-size:36px">ひばり台駅西口</p><p style="font-size:110px;font-weight:700">22:50</p><p style="font-size:32px">発</p></div><p style="font-size:90px">→</p><div><p style="font-size:36px">しおかぜ港前</p><p style="font-size:110px;font-weight:700"><span style="font-size:46px">翌</span>6:20</p><p style="font-size:32px">着</p></div></div>
    <p style="font-size:36px;margin-top:30px">座席 7A　運賃 6,400円　購入日 2026/12/01</p><p style="font-size:30px;margin-top:16px">発車の10分前までにお集まりください。</p></div>` },
  g20: { size: A4, html: `<div style="padding:90px;font-family:${GOTHIC};font-size:36px;color:#222;line-height:1.8"><h1 style="font-size:64px;color:#e36414;border-bottom:8px solid #e36414">お引っ越し ご予約の控え</h1><p style="margin-top:40px">お申し込み日:12月20日</p>
    <div style="background:#fff1e6;padding:40px;margin-top:40px"><p style="font-size:32px">訪問お見積もり</p><p style="font-size:56px;font-weight:700">1月18日(月) 13時〜15時</p><p style="font-size:30px">この時間のあいだに担当がうかがいます</p></div>
    <div style="background:#fff1e6;padding:40px;margin-top:40px"><p style="font-size:32px">お引っ越し予定日</p><p style="font-size:56px;font-weight:700">3月27日(土) 午前便</p><p style="font-size:30px">到着の時刻は前日にお電話でお知らせします</p></div><p style="margin-top:60px">かるがも引越サービス<br>お客様窓口 000-0000-0000(9:00〜18:00)</p></div>` },

  // ---- お知らせ ----
  g21: { size: A4, html: letter({ date: '令和8年12月18日', to: 'メゾンあおぎり 入居者各位', from: 'あおぎり管理サービス', title: 'ガス設備の定期点検のお知らせ', body: `<p>　日頃より当建物の管理にご協力いただき、ありがとうございます。下記のとおり、ガス設備の点検を行います。係員がお部屋に入りますので、ご在宅をお願いします。</p><p style="text-align:center;margin:30px 0">記</p><p>1. 日時　　1月20日(水)　13時から16時まで</p><p>2. 対象　　全戸(1戸あたり10分ほど)</p><p>3. 内容　　ガス漏れ警報器と給湯器の点検</p><p style="margin-top:30px">　ご不在の場合は、管理会社までご連絡ください。電話受付は平日の9時から17時までです。</p><p style="text-align:right">以上</p>` }) },
  g22: { size: A4, html: `<div style="padding:90px;font-family:${GOTHIC};color:#111;border:20px solid #0077b6;height:100%"><h1 style="font-size:130px;text-align:center;color:#0077b6">断水のお知らせ</h1><p style="font-size:40px;margin-top:50px;line-height:1.8">水道管の取り替え工事のため、下の時間は水が出なくなります。ご迷惑をおかけします。</p><div style="font-size:74px;font-weight:700;text-align:center;margin:80px 0;line-height:1.5;background:#e0f4ff;padding:40px">1月27日(水)<br>午前1時 〜 午前5時</div>
    <p style="font-size:40px;line-height:1.9">区域:若葉町1丁目から3丁目<br>・工事のあと、水がにごることがあります。<br>・飲み水はくみ置きをお願いします。</p><p style="font-size:34px;margin-top:80px;text-align:right">若葉町 水道課<br>電話 000-000-0000</p></div>` },
  g23: { size: A4, html: `<div style="padding:80px;font-family:${ROUND};color:#222"><div style="display:flex;justify-content:space-between;align-items:center;border-bottom:6px double #222;padding-bottom:20px"><h1 style="font-size:78px">学校だより 1月号</h1><p style="font-size:30px;text-align:right">2026年度 第9号<br>12月24日 発行<br>くるみ野小学校</p></div><p style="font-size:32px;line-height:1.8;margin:30px 0">　2学期も残りわずかとなりました。保護者の皆様には、日頃のご協力に感謝いたします。3学期もよろしくお願いします。</p><h2 style="font-size:44px;background:#dfeee0;padding:10px 20px">1月の行事予定</h2>
    ${rows([['7日(木)', '始業式'], ['12日(火)', '身体測定'], ['15日(金)', '避難訓練'], ['19日(火)', '授業参観　13:40〜14:25'], ['22日(金)', '漢字検定　15:30〜'], ['25日(月)〜29日(金)', '給食週間']], 'font-size:40px;margin-top:20px')}<p style="font-size:32px;margin-top:40px;line-height:1.8">・上ばきのサイズを確かめておいてください。<br>・欠席の連絡は、朝8時10分までにお願いします。</p></div>` },
  g24: { size: A4, html: letter({ date: '8月18日', to: '会員の皆様', from: 'ひばり台町内会', title: '回　覧　　町内会からのお知らせ', font: UD, body: `<ul style="list-style:none;padding:0;font-size:36px;line-height:1.7"><li>■ 夏祭りの準備<br>　8月29日(土) 午前8時〜10時　公園に集合</li><li style="margin-top:26px">■ 夏祭り<br>　8月30日(日) 午後4時〜8時　ひばり台公園</li><li style="margin-top:26px">■ 防災訓練<br>　9月6日(日) 午前9時〜11時30分　小学校の校庭</li><li style="margin-top:26px">■ 後期の会費<br>　1,200円を 9月30日(水)までに班長へ納めてください</li></ul>
    <table style="border-collapse:collapse;margin-top:50px;font-size:26px"><tr>${['会長', '1班', '2班', '3班', '4班', '5班'].map((n) => `<td style="border:2px solid #333;width:130px;height:110px;vertical-align:top;text-align:center">${n}</td>`).join('')}</tr></table>` }) },
  g25: { size: A4, html: letter({ date: '令和9年1月10日', to: '区分所有者 各位', from: 'グランみなづき管理組合 理事長', title: '第15期 通常総会 開催のご案内', body: `<p>　下記のとおり通常総会を開催いたします。ご出席くださいますようお願い申し上げます。</p><p style="text-align:center;margin:24px 0">記</p><p>日　時　令和9年2月21日(日)10時00分〜11時30分<br>　　　　(受付 9時45分より)</p><p>場　所　1階 集会室</p><p>議　題　第1号議案 事業報告、第2号議案 予算案</p><p style="margin-top:30px">　欠席される方は、委任状を令和9年2月14日(日)18時までに管理人室のポストへお入れください。</p><p style="text-align:right">以上</p>` }) },
  g26: { size: SLIP, html: `<div style="padding:50px 40px;font-family:${PLAIN};font-size:34px;color:#333;line-height:1.7"><p style="text-align:center;font-size:42px">ひばり台図書館</p><p style="text-align:center">貸出レシート</p><p>貸出日　　2026/12/19</p><p style="font-size:42px;border:3px solid #333;padding:10px;margin:16px 0">返却期限日<br>2027/01/09(土)</p><p>1 星のかたち図鑑</p><p>2 はじめての編みもの</p><p>3 くもの名前</p><p>-----------------------------</p><p>年末年始の休館日<br>12/28(月)〜1/4(月)</p><p>開館時間 9:30〜19:00</p><p>休館中の返却は返却ポストへ</p></div>` },
  g27: { size: A4, html: `<div style="padding:80px;font-family:${ROUND};background:#fff5f8;height:100%;color:#5a2a3c"><h1 style="font-size:92px;text-align:center;color:#d6336c">おたのしみ発表会</h1><p style="font-size:36px;line-height:1.8;margin-top:40px">寒い日がつづきますが、子どもたちは元気に練習しています。ぜひ見に来てください。</p>
    <div style="border:8px dotted #d6336c;border-radius:40px;padding:50px;margin:50px 0;font-size:46px;line-height:1.9"><b style="font-size:62px">2月20日(土)</b><br>受付　　9:15〜<br>開演　　9:45<br>終了予定　11:30<br>会場　　ホール(上ばきをお持ちください)</div>
    <p style="font-size:44px;font-weight:700">衣装の提出は 2月12日(金)まで</p><p style="font-size:34px;line-height:1.8;margin-top:20px">白い長そでシャツに名前を書いて、担任に渡してください。</p><p style="font-size:36px;text-align:right;margin-top:80px">たんぽぽ園</p></div>` },
  g28: { size: A4, html: `<div style="padding:90px;font-family:${GOTHIC};font-size:36px;color:#111;line-height:1.8"><p style="text-align:right;font-size:30px">総務部 12月21日</p><h1 style="font-size:60px;margin:20px 0 40px">冬の健康診断のご案内</h1><p>対象の方は、下の日時に受診してください。</p>
    ${rows([['あなたの受診日', '<b style="font-size:48px">1月13日(水) 8時40分</b>'], ['場所', '3階 大会議室前の受付'], ['持ち物', '問診票、眼鏡'], ['結果', '3週間ほどで届きます']], 'margin:40px 0;font-size:38px')}<p><b>問診票の提出期限　1月6日(水)</b><br>記入もれがないか確かめて、総務部に出してください。</p><p style="margin-top:50px">当日の朝は食事をとらずにお越しください。水は飲んでもかまいません。<br>問い合わせ 内線 000(平日 9:00〜17:00)</p></div>` },
  g29: { size: A4, html: `<div style="padding:90px;font-family:${UD};font-size:40px;color:#111;line-height:1.8"><h1 style="font-size:70px;text-align:center;color:#fff;background:#c00;padding:20px">日時変更のお知らせ</h1><p style="margin-top:60px">すでにお知らせした「道路の拡幅工事 住民説明会」は、会場の都合で日時を変更します。</p>
    <div style="margin:70px 0;padding:50px;border:5px solid #333"><p>変更前　<s style="text-decoration-thickness:6px">5月16日(日) 13:00〜15:00</s></p><p style="font-size:58px;font-weight:700;color:#c00;margin-top:30px">変更後　5月23日(日)<br>　　　　14:00〜16:00</p></div><p>会場　若葉町コミュニティセンター 大会議室<br>会場に変わりはありません。</p><p style="text-align:right;margin-top:120px;font-size:34px">若葉町 道路課　4月15日</p></div>` },
  g30: { size: SLIP, html: `<div style="padding:44px;font-family:${UD};font-size:32px;color:#222;line-height:1.7"><p style="font-size:40px;font-weight:700;background:#ffe8a3;padding:10px 20px">電気料金 払込票</p><p style="margin-top:20px">ご使用期間<br>11月20日〜12月21日(32日間)</p><p>ご使用量　286 kWh</p><p style="font-size:46px;border-bottom:4px solid #222">ご請求額　9,142円</p><p style="font-size:44px;font-weight:700;margin-top:26px">お支払期限<br>2027年1月12日(火)</p><p style="margin-top:26px;font-size:28px">次回の検針予定日は、別の用紙でお知らせします。</p><p style="font-size:28px">発行日 2026年12月23日</p><p style="font-size:28px">ひだまり電力 お客様センター 000-0000-0000</p><p style="font-size:70px;letter-spacing:3px;margin-top:20px">||||| ||| || ||||</p></div>` },

  // ---- 一部が読めない紙 ----
  h01: { size: A4, html: `<div style="background:#fdf6e3;height:100%;padding:110px 90px;font-family:${MINCHO};text-align:center;color:#331"><p style="font-size:50px">やよい町の</p><h1 style="font-size:190px;color:#8a1c1c">落語会</h1><p style="font-size:86px;font-weight:700;margin-top:80px">1月23日(土)</p><p style="font-size:76px;margin-top:40px">${cover('finger', '13:30〜15:30')}</p><p style="font-size:46px;margin-top:460px">やよい町集会所　入場無料</p></div>` },
  h02: { size: A4, html: letter({ date: '12月20日', to: '居住者の皆様', from: 'ハイツこまどり 管理人', title: '共用部の清掃のお知らせ', font: GOTHIC, body: `<p>　下の日時に、廊下と階段の清掃を行います。床がぬれてすべりやすくなりますので、お気をつけください。</p><p style="font-size:56px;font-weight:700;text-align:center;margin:70px 0">1月 ${cover('stain', '16')} 日(土)　10:00〜12:00</p><p>　玄関先の自転車や植木鉢は、前日までにお部屋へ入れてください。</p>` }) },
  h03: { size: CARD, html: `<div style="padding:50px 0 0 60px;font-family:${UD};height:100%;color:#234"><p style="font-size:44px;font-weight:700">次回のご予約</p><p style="font-size:34px;margin:20px 0 70px">こもれび整体院</p><p style="font-size:78px;white-space:nowrap;font-weight:700">1月14日(木)　　14時30分</p><p style="font-size:30px;margin-top:80px">お着替えをお持ちください。</p></div>` },
  h04: { size: A4, html: letter({ date: '12月22日', to: '保護者の皆様', from: 'くるみ野小学校 3年2組 担任', title: '個人面談のお知らせ', font: ROUND, body: `<p>　3学期のはじめに、個人面談を行います。お子さんの学習と生活のようすをお話しします。</p><div style="font-size:52px;margin:80px 0;line-height:2.2"><p>日にち　${cover('glare', '1月18日(月)')}</p><p>時　間　16:20〜16:40</p><p>場　所　3年2組の教室</p></div><p>　都合が悪いときは、連絡帳でお知らせください。</p>` }) },
  h05: { size: A4, html: `<div style="padding:90px;font-family:${GOTHIC};color:#222"><h1 style="font-size:70px;text-align:center">1月の集まり</h1><p style="font-size:34px;text-align:center;margin:20px 0 50px">ふれあいサロン ひなた</p>${rows([['1月13日(水)', '健康体操', '10:00〜11:00'], ['1月18日(月)', '囲碁の会', '13:30〜15:30'], ['1月21日(木)', '歌の会', cover('stain', '10:30〜11:30')], ['1月28日(木)', '茶話会', '14:00〜15:30']], 'font-size:44px;line-height:2')}<p style="font-size:34px;margin-top:60px">どなたでも参加できます。お茶代100円。</p></div>` },
  h06: { size: A4, html: `<div style="background:#e9eef2;height:100%;padding:110px 90px;font-family:${GOTHIC};color:#1b2a38"><h1 style="font-size:130px;line-height:1.25">はじめての<br>写真教室</h1><p style="font-size:46px;margin-top:50px">スマホで撮る、冬の光</p><p style="font-size:80px;font-weight:700;margin-top:130px">2月6日(土)</p><p style="font-size:80px;font-weight:700;margin-top:20px">13:00〜${cover('finger', '15:00')}</p><p style="font-size:42px;margin-top:440px">会場:アトリエ このは　参加費 1,000円</p></div>` },
  h07: { size: HALF, html: `<div style="padding:60px 70px;font-family:${GOTHIC};color:#222;height:100%"><h1 style="font-size:56px">くらしの相談 予約票</h1><p style="font-size:34px;margin:20px 0 60px">なんてん市民相談室</p><p style="font-size:80px;font-weight:700">${cover('smear', '1月19日(火)')}</p><p style="font-size:80px;font-weight:700;margin-top:30px">午前11時15分</p><p style="font-size:34px;margin-top:60px">ご相談の内容がわかる書類をお持ちください。</p></div>` },
  h08: { size: CARD, html: `<div style="padding:50px;font-family:${UD};background:#f2f7ff;height:100%;color:#225"><p style="font-size:42px;font-weight:700">つぎの診察日</p><p style="font-size:32px;margin-top:10px">ひいらぎ眼科</p><div style="background:#fff;border:4px solid #225;padding:50px 40px;margin-top:40px;white-space:nowrap">${hand(`1月1${cover('smear', '9')}日　午後4:45`, 88, -1)}</div><p style="font-size:30px;margin-top:40px">お車での来院はお控えください(目薬で見えにくくなります)。</p></div>` },

  // ---- 調整用 ----
  d01: { size: A4, html: `<div style="background:#fff3b0;height:100%;padding:90px;font-family:${GOTHIC};text-align:center;color:#234"><h1 style="font-size:120px;color:#e63946">どんぐり広場<br>フリーマーケット</h1><p style="font-size:90px;font-weight:700;margin-top:90px">1/31(日) 9時〜14時</p><p style="font-size:44px;margin-top:40px">雨天中止</p><div style="background:#fff;padding:40px;margin-top:100px;font-size:42px;line-height:1.8"><b>出店者も募集中!</b><br>1区画 800円　60区画<br>出店申込 1月15日(金) 必着</div><p style="font-size:36px;margin-top:70px">どんぐり広場実行委員会</p></div>` },
  d02: { size: A4, html: `<div style="background:#111;color:#eee;height:100%;padding:120px 90px;font-family:${MINCHO}"><p style="font-size:40px">劇団よだかの星図 第3回公演</p><h1 style="font-size:170px;line-height:1.2;margin:40px 0 80px">遠い<br>灯台</h1><p style="font-size:50px;border-bottom:2px solid #888">公演日程(2026年)</p><div style="font-size:60px;line-height:2"><p>11月21日(土)　19:00</p><p>11月22日(日)　13:00 / 17:00</p></div><p style="font-size:36px;margin-top:30px">※開場は開演の30分前です。</p><p style="font-size:40px;margin-top:90px;line-height:1.8">小劇場ともしび座<br>一般 3,000円 / 学生 1,500円</p></div>` },
  d03: { size: A4, html: `<div style="background:#e6fff5;height:100%;padding:100px 90px;font-family:${ROUND};color:#064"><h1 style="font-size:130px;line-height:1.25">ゆるヨガ<br>体験会</h1><p style="font-size:84px;font-weight:700;margin-top:120px;background:#fff;padding:40px">毎週 水曜日<br>19:00〜20:00</p><p style="font-size:44px;margin-top:80px;line-height:1.9">1回 500円、手ぶらでどうぞ<br>スタジオ なぎ<br>予約はお店で受け付けています</p></div>` },
  d04: { size: A4, html: `<div style="background:#f1faee;height:100%;padding:80px;font-family:${GOTHIC};color:#1d3557"><h1 style="font-size:96px;background:#e63946;color:#fff;padding:30px">日帰りバス旅行<br>いちご狩りと海の幸</h1><p style="font-size:78px;font-weight:700;margin-top:60px">4月10日(土)</p>${rows([['6:30', '役場前 出発'], ['10:00', 'いちご園'], ['12:30', '港の食堂で昼食'], ['15:00', '直売所'], ['18:30', '役場前 到着']], 'font-size:44px;margin-top:40px')}<p style="font-size:42px;margin-top:60px">申込締切:3月26日(金) 17時</p><p style="font-size:38px;margin-top:20px">旅行代金 8,500円　あぜみち観光</p></div>` },
  d05: { size: CARD, html: `<div style="padding:50px;font-family:${UD};height:100%;background:#fff;color:#333"><p style="font-size:44px;font-weight:700;text-align:center">次回予約日</p><div style="font-size:58px;margin-top:60px;line-height:2.1;text-align:center">${hand('1', 72)} 月 ${hand('12', 72)} 日 ( ${hand('火', 66)} )<br>午前 ・ <span style="border:6px solid #1d2f78;border-radius:50%;padding:4px 16px">午後</span>　${hand('5', 72)} 時 ${hand('15', 72)} 分</div><p style="font-size:32px;margin-top:50px;text-align:center">あかね整骨院　受付 9:00〜12:00 / 15:00〜19:30</p></div>` },
  d06: { size: HALF, html: `<div style="padding:60px 70px;font-family:${MINCHO};color:#332;height:100%;background:#faf6f0"><h1 style="font-size:56px;text-align:center">写真のまつかぜ　ご予約票</h1><div style="font-size:46px;line-height:2;margin-top:40px"><p>撮影日　　　1月11日(月・祝)　10:00</p><p>内　容　　　成人の記念写真</p><p>お渡し日　　1月30日(土) 以降</p></div><p style="font-size:32px;margin-top:40px">撮影の15分前にお越しください。受付日 12/19</p></div>` },
  d07: { size: A4, html: `<div style="padding:100px;font-family:${PLAIN};font-size:36px;line-height:1.8"><h1 style="font-size:58px;text-align:center">施設利用 許可書(控)</h1><p style="text-align:right;margin:30px 0">受付日 令和8年12月11日</p>${rows([['施設', '第2会議室'], ['利用日', '令和9年1月29日(金)'], ['利用時間', '13:00 〜 17:00'], ['利用人数', '12人'], ['使用料', '1,200円']], 'font-size:40px')}<p style="margin-top:50px">鍵は利用の10分前から、1階の窓口でお渡しします。</p><p style="text-align:right">若葉町コミュニティセンター</p></div>` },
  d08: { size: A4, html: letter({ date: '令和9年1月25日', to: '入居者各位', from: 'メゾンあおぎり 管理室', title: 'エレベーター点検のお知らせ', body: `<p>　1月14日(木)の外壁工事では、ご協力ありがとうございました。</p><p>　つづいて、下記の日時にエレベーターの点検を行います。点検中は使えませんので、階段をご利用ください。</p><p style="font-size:42px;margin:50px 0;text-align:center">2月16日(火)　9:30 〜 11:30</p><p>　作業の進みぐあいで、終わりの時間が前後することがあります。</p>` }) },
  d09: { size: A4, html: `<div style="padding:80px;font-family:${ROUND};color:#234"><h1 style="font-size:72px;text-align:center">2月のよてい</h1><p style="text-align:center;font-size:34px">学童クラブ どんぐり　2026年度</p>${rows([['2/3(水)', '豆まき 15:30から'], ['2/11(木・祝)', 'お休み'], ['2/12(金)', '1日お休み保育(おべんとう)'], ['2/18(木)', '保護者会 18:30〜19:30'], ['2/22(月)〜26(金)', '作品展']], 'font-size:44px;margin-top:50px;line-height:1.7')}<p style="font-size:36px;margin-top:60px">おむかえは18時までにお願いします。</p></div>` },
  d10: { size: A4, html: `<div style="padding:100px;font-family:${UD};color:#222;background:#fffdf5;height:100%"><h1 style="font-size:88px;text-align:center">ご近所交流会</h1><p style="font-size:66px;font-weight:700;text-align:center;margin:90px 0">12月13日(日)<br>14:00〜16:00</p><p style="font-size:42px;line-height:1.9">場所:つくし団地 集会室<br>お茶とお菓子を用意しています。<br>カードゲームや将棋もあります。</p><p style="font-size:36px;text-align:right;margin-top:120px">つくし団地自治会</p></div>` },
  d11: { size: HALF, html: `<div style="padding:60px 70px;font-family:${GOTHIC};color:#111;height:100%"><h1 style="font-size:58px">面接のご案内</h1><p style="font-size:36px;margin:20px 0 50px">株式会社ソラマメ計画 採用担当</p><p style="font-size:60px;font-weight:700">日時:1月19日(火) ${cover('stain', '14:30')}</p><p style="font-size:40px;margin-top:50px;line-height:1.8">場所:本社 5階 受付<br>持ち物:履歴書、筆記用具</p></div>` },
  d12: { size: A4, html: `<div style="background:#fff;height:100%;padding:100px;font-family:${ROUND};color:#333;text-align:center"><h1 style="font-size:150px;color:#e07a5f">もちつき大会</h1><p style="font-size:44px;margin-top:80px">わかくさ児童館 前庭<br>おもちは無くなりしだい終わります</p><p style="font-size:70px;margin-top:120px">10:30〜12:30</p><p style="font-size:96px;font-weight:700;margin-top:60px">1月 ${cover('thumb', '17')} 日(日)</p></div>` },
  d13: { size: A4, html: `<div style="padding:90px;font-family:${UD};color:#222"><h1 style="font-size:64px;text-align:center">2月の保健センターの予定</h1>${rows([[cover('glare', '2月3日(水)'), '乳児検診', '9:00〜11:00'], ['2月10日(水)', '栄養相談', '13:30〜15:00'], ['2月17日(水)', '離乳食教室', '10:00〜11:30']], 'font-size:44px;line-height:2.2;margin-top:70px')}<p style="font-size:36px;margin-top:60px;line-height:1.8">予約は電話でお願いします。<br>若葉保健センター 000-000-0000</p></div>` },
  d14: { size: CARD, html: `<div style="padding:50px 0 0 50px;font-family:${GOTHIC};height:100%;background:#fdf0ff;color:#414"><p style="font-size:44px;font-weight:700">レッスン予約カード</p><p style="font-size:34px;margin:16px 0 80px">リトミックの森</p><p style="font-size:66px;white-space:nowrap;font-weight:700">1月22日(金)　18:00〜19:30</p><p style="font-size:32px;margin-top:80px">動きやすい服でお越しください。</p></div>` },
};

/**
 * 撮り方。角度は度。`shadow` は 'phone'(手とスマホの影)、'blind'(窓の桟)、'corner'(部屋の隅の暗さ)。
 * `blur` は元の写真(長い辺 4032 画素)での画素数。`cut` は紙の右側が写真の外に出る割合。
 * ここに無い紙は、番号から決まる値で撮る。
 */
export const SHOTS = {
  g02: { yaw: -24, pitch: 18, roll: 6, shadow: 'phone', dark: 0.3 },
  g05: { yaw: 20, pitch: -22, roll: -9, shadow: 'blind', dark: 0.5 },
  g11: { yaw: 26, pitch: 16, roll: 11, shadow: 'phone', dark: 0.6 },
  g13: { yaw: -18, pitch: 28, roll: -7, curl: 0.05, shadow: 'phone', dark: 0.5 },
  g14: { yaw: 16, pitch: 26, roll: 8, shadow: 'corner', dark: 0.65, blur: 3 },
  g17: { yaw: 25, pitch: 10, roll: -12, curl: 0.045, shadow: 'blind', dark: 0.5 },
  g23: { yaw: -22, pitch: 24, roll: -6, shadow: 'phone', dark: 0.6 },
  g25: { yaw: 14, pitch: 30, roll: 5, shadow: 'phone', dark: 0.55, blur: 3 },
  g26: { yaw: -26, pitch: 12, roll: 10, curl: 0.06, shadow: 'corner', dark: 0.6 },
  g30: { yaw: 22, pitch: 20, roll: 13, curl: 0.05, shadow: 'blind', dark: 0.55 },
  h03: { yaw: 10, pitch: 12, roll: 2, cut: 0.345 },
  d14: { yaw: -8, pitch: 14, roll: -2, cut: 0.27 },
};
