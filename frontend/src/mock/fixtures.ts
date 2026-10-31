// Initial data built from the Sprint2 sample data (docs/samples/). All fictional — no real meeting minutes.
// Item-by-item analysis and every value the samples do not state (marked 〔仮置き〕 there): docs/design/sample-data.md
import type { Candidate, ExclusionLog, Item, Meeting, Session, User } from './types';
import { rawText } from './samples';

// The mock's "today": the Monday before the 10/20 定例, so 次回会議前の確認 shows the pre-meeting view.
// It is a point in the sample timeline, not the app's opening hours or the development deadline.
export const TODAY = '2026-10-19';

// チーム名簿.csv. E-mail addresses are fictional; the roster has none.
// The roster names no system administrator: 伊藤 is a placeholder (an engineer who is not in 通知告知打ち合わせ).
// 中村 is placed as a user who has not logged in yet, to show the first-login flow.
export const users: User[] = [
  { id: 'u1', name: '田中 大輔', email: 'tanaka@example.com', roles: ['pm'], active: true, mustChangePassword: false, callNames: ['田中さん', '大輔さん'] },
  { id: 'u2', name: '佐藤 健太', email: 'sato.kenta@example.com', roles: [], active: true, mustChangePassword: false, callNames: ['佐藤さん', '健太くん'] },
  { id: 'u3', name: '佐藤 めぐみ', email: 'sato.megumi@example.com', roles: [], active: true, mustChangePassword: false, callNames: ['佐藤さん', 'めぐみさん'] },
  { id: 'u4', name: '鈴木 一郎', email: 'suzuki@example.com', roles: [], active: true, mustChangePassword: false, callNames: ['鈴木さん'] },
  { id: 'u5', name: '山本 直樹', email: 'yamamoto@example.com', roles: [], active: true, mustChangePassword: false, callNames: ['山本さん', 'ヤマちゃん'] },
  { id: 'u6', name: '伊藤 翔', email: 'ito@example.com', roles: ['admin'], active: true, mustChangePassword: false, callNames: ['伊藤さん'] },
  { id: 'u7', name: '中村 美咲', email: 'nakamura@example.com', roles: [], active: true, mustChangePassword: true, callNames: ['中村さん'] },
  { id: 'u8', name: '高橋 彩', email: 'takahashi@example.com', roles: [], active: true, mustChangePassword: false, callNames: ['高橋さん'] },
];

const all = users.map((u) => u.id);

// 会議シリーズ一覧.csv
export const meetings: Meeting[] = [
  { id: 'm1', name: 'プロダクト定例', participantIds: all, status: 'active' },
  { id: 'm2', name: '全体会', participantIds: all, status: 'active' },
  { id: 'm3', name: '通知告知打ち合わせ', participantIds: ['u1', 'u2', 'u3', 'u8'], status: 'active' },
];

const kokuchi = ['u1', 'u2', 'u3', 'u8'];
const confirmed = (id: string, meetingId: string, date: string, seq: number, participantIds: string[], raw: string, by: string, at: string): Session => ({
  id,
  meetingId,
  date,
  seq,
  participantIds,
  rawText: raw,
  status: 'confirmed',
  candidates: [],
  confirmedBy: by,
  confirmedAt: at,
  createdBy: by,
});

// Who confirmed each session (議事録の担当, rotating) is not in the samples: placeholders.
export const sessions: Session[] = [
  confirmed('s1', 'm1', '2026-09-22', 1, all, rawText.teiki0922, 'u8', '2026-09-22 13:40'),
  confirmed('s2', 'm1', '2026-09-29', 2, all, rawText.teiki0929, 'u2', '2026-09-29 14:05'),
  confirmed('s3', 'm1', '2026-10-06', 3, all, rawText.teiki1006, 'u3', '2026-10-06 11:30'),
  confirmed('s4', 'm1', '2026-10-13', 4, all, rawText.teiki1013, 'u4', '2026-10-13 12:10'),
  confirmed('s5', 'm2', '2026-09-24', 5, all, rawText.zentai0924, 'u1', '2026-09-24 17:20'),
  confirmed('s6', 'm3', '2026-09-25', 6, kokuchi, rawText.kokuchi0925, 'u3', '2026-09-25 16:00'),
  confirmed('s7', 'm3', '2026-10-08', 7, kokuchi, rawText.kokuchi1008, 'u2', '2026-10-08 15:45'),
];

// 通知告知 10/15 is a draft: extracted, not yet confirmed. Two candidates repeat items that already exist (02 §6 #11).
const draftCandidates: Candidate[] = [
  { id: 'c1', kind: 'todo', content: '告知文の文言を確認する（「再送」など技術用語はなるべく使わない）', assigneeId: 'u1', due: null, aiAssignee: true, aiDue: false, unknownAssignee: false, source: 'ai', excluded: false },
  { id: 'c2', kind: 'todo', content: '先方が見たいという再送ログの範囲を、山本さんに確認する', assigneeId: 'u2', due: null, aiAssignee: true, aiDue: false, unknownAssignee: false, source: 'ai', excluded: false },
  { id: 'c3', kind: 'todo', content: '先方向けの案内メールを送る', assigneeId: 'u8', due: '2026-10-20', aiAssignee: true, aiDue: true, unknownAssignee: false, source: 'ai', excluded: false },
  { id: 'c4', kind: 'open', content: '先方だけ通知の設定を個別に変えられるようにするか（田中さんが持ち帰り）', assigneeId: null, due: null, aiAssignee: false, aiDue: false, unknownAssignee: false, source: 'ai', excluded: false },
];
sessions.push({ id: 's8', meetingId: 'm3', date: '2026-10-15', seq: 8, participantIds: kokuchi, rawText: rawText.kokuchi1015, status: 'draft', candidates: draftCandidates, createdBy: 'u2' });

const d = (id: string, sessionId: string, meetingId: string, content: string, by: string, at: string): Item => ({ id, meetingId, sessionId, kind: 'decision', content, carryover: 0, updatedBy: by, updatedAt: at });
const o = (id: string, sessionId: string, meetingId: string, content: string, resolved: boolean, by: string, at: string): Item => ({ id, meetingId, sessionId, kind: 'open', content, resolved, carryover: 0, updatedBy: by, updatedAt: at });
const t = (id: string, sessionId: string, meetingId: string, content: string, assigneeId: string, due: string | undefined, progress: Item['progress'], carryover: number, by: string, at: string): Item => ({ id, meetingId, sessionId, kind: 'todo', content, assigneeId, due, progress, carryover, updatedBy: by, updatedAt: at });

// Progress as of TODAY follows what the samples say up to 10/13 (10/15 for 通知告知). Carry-over counts follow R-26.
export const items: Item[] = [
  // プロダクト定例 9/22
  d('i1', 's1', 'm1', '通知の種類は、まずメールと画面内の2つにする（スマホのプッシュは後で）', 'u8', '2026-09-22 13:40'),
  d('i2', 's1', 'm1', '通知設定はユーザー単位で保存する', 'u8', '2026-09-22 13:40'),
  o('i3', 's1', 'm1', '既存ユーザーの通知の初期値（全部オンで仮置き。後で共有）', false, 'u8', '2026-09-22 13:40'),
  o('i4', 's1', 'm1', 'オフにできない通知（請求関係など）を作るか', true, 'u2', '2026-09-29 14:05'),
  o('i5', 's1', 'm1', 'メールをまとめて送るか、その都度送るか', true, 'u2', '2026-09-29 14:05'),
  o('i6', 's1', 'm1', 'リリース日（10月中が目標。日付は未定）', true, 'u3', '2026-10-06 11:30'),
  t('i7', 's1', 'm1', '競合サービスの通知設定画面を調べる', 'u7', '2026-09-29', 'todo', 3, 'u8', '2026-09-22 13:40'),
  t('i8', 's1', 'm1', '通知音の設定の案を作って見せる', 'u3', '2026-09-30', 'done', 0, 'u3', '2026-09-28 21:15'),
  // プロダクト定例 9/29
  t('i9', 's2', 'm1', '本番ログのデバッグレベルが戻っているか確認する', 'u6', undefined, 'todo', 2, 'u2', '2026-09-29 14:05'),
  d('i10', 's2', 'm1', '通知音は今回は入れない', 'u2', '2026-09-29 14:05'),
  d('i11', 's2', 'm1', 'メールは、まずその都度送る（まとめ送信は後で）', 'u2', '2026-09-29 14:05'),
  d('i12', 's2', 'm1', '請求関係の通知は強制オンにする（設定画面ではスイッチを触れないようにする）', 'u2', '2026-09-29 14:05'),
  t('i13', 's2', 'm1', '通知が失敗したときの再送に、回数の上限を付ける', 'u5', '2026-10-19', 'doing', 2, 'u4', '2026-10-13 12:10'),
  t('i14', 's2', 'm1', '通知の送信記録ログの設計', 'u6', '2026-10-16', 'doing', 2, 'u4', '2026-10-13 12:10'),
  t('i15', 's2', 'm1', '通知が届くかを確かめる動作テストの計画（メール分）', 'u2', '2026-10-16', 'doing', 2, 'u4', '2026-10-13 12:10'),
  o('i16', 's2', 'm1', '通知の文面を誰が書くか（高橋さんとめぐみさんで話して決める）', true, 'u4', '2026-10-13 12:10'),
  // プロダクト定例 10/6
  d('i17', 's3', 'm1', 'リリースは今月の最終火曜（10/27）にする', 'u3', '2026-10-06 11:30'),
  d('i18', 's3', 'm1', '再送の間隔は、まず固定にする', 'u3', '2026-10-06 11:30'),
  d('i19', 's3', 'm1', 'アプリ内通知の既読管理は今回はやらない', 'u3', '2026-10-06 11:30'),
  d('i20', 's3', 'm1', '夜間に通知を止めたい要望は、今回のリリースでは見送る', 'u3', '2026-10-06 11:30'),
  t('i21', 's3', 'm1', 'リリースノートの下書きを書く', 'u8', '2026-10-21', 'doing', 1, 'u4', '2026-10-13 12:10'),
  t('i22', 's3', 'm1', '通知設定画面のボタン配置を見直す（ワイヤーを直す）', 'u3', undefined, 'done', 0, 'u3', '2026-10-12 18:40'),
  t('i23', 's3', 'm1', 'ログイン画面のエラーメッセージの表示崩れを直す', 'u6', undefined, 'done', 0, 'u6', '2026-10-12 10:05'),
  o('i24', 's3', 'm1', '通知メールの送信元（サポートのアドレスのままでよいか）', true, 'u4', '2026-10-13 12:10'),
  // プロダクト定例 10/13
  d('i25', 's4', 'm1', '通知メールの送信元は noreply のアドレスにする（問い合わせは別の導線へ誘導）', 'u4', '2026-10-13 12:10'),
  t('i26', 's4', 'm1', '通知の動作テストの計画（画面分）', 'u4', '2026-10-16', 'todo', 0, 'u4', '2026-10-13 12:10'),
  t('i27', 's4', 'm1', '通知設定画面の文言を揃えて修正する', 'u3', '2026-10-15', 'done', 0, 'u3', '2026-10-15 17:20'),
  t('i28', 's4', 'm1', '通知メールの文言を同じ方針で直す', 'u2', '2026-10-16', 'doing', 0, 'u2', '2026-10-15 09:30'),
  t('i29', 's4', 'm1', '法務の木村さんに通知の文言を確認してもらう', 'u1', '2026-10-23', 'todo', 0, 'u4', '2026-10-13 12:10'),
  t('i30', 's4', 'm1', 'お客さんにリリース日（10/27）を返信する', 'u7', undefined, 'todo', 0, 'u4', '2026-10-13 12:10'),
  o('i31', 's4', 'm1', '担当者不明：「佐藤さん、あれもお願いします」（この前話した件。相手も内容も特定できない）', false, 'u4', '2026-10-13 12:10'),
  // 全体会 9/24
  d('i32', 's5', 'm2', '下半期の重点テーマは「サービスの品質を上げる」とする', 'u1', '2026-09-24 17:20'),
  d('i33', 's5', 'm2', '全体会は毎月第四木曜の15時に開く', 'u1', '2026-09-24 17:20'),
  o('i34', 's5', 'm2', '担当者不明：四半期目標を整理して提出する（各チーム、来月の全体会まで）', false, 'u1', '2026-09-24 17:20'),
  t('i35', 's5', 'm2', '展示会のアンケートを集計して共有する', 'u7', '2026-09-30', 'done', 0, 'u1', '2026-09-30 18:00'),
  o('i36', 's5', 'm2', '社内ツールのアカウント権限整理を誰がやるか', false, 'u1', '2026-09-24 17:20'),
  // 通知告知打ち合わせ 9/25
  o('i37', 's6', 'm3', '告知の出し方（メール・画面内・両方）', true, 'u2', '2026-10-08 15:45'),
  t('i38', 's6', 'm3', '先方が通知について気にしていることを整理する', 'u8', '2026-09-30', 'done', 0, 'u8', '2026-10-07 19:10'),
  // 通知告知打ち合わせ 10/8
  d('i39', 's7', 'm3', '先方向けの告知はメールで案内する', 'u2', '2026-10-08 15:45'),
  d('i40', 's7', 'm3', '先方への案内は、リリースの一週間前までに出す', 'u2', '2026-10-08 15:45'),
  t('i41', 's7', 'm3', '先方向けの案内メールを書く', 'u8', '2026-10-20', 'doing', 0, 'u8', '2026-10-15 16:30'),
  t('i42', 's7', 'm3', '告知ページの原稿を書く', 'u3', '2026-10-14', 'done', 0, 'u3', '2026-10-14 11:00'),
  o('i43', 's7', 'm3', '先方だけ通知の設定を個別に変えられるようにするか', false, 'u2', '2026-10-08 15:45'),
];

// Candidates the person confirming chose to exclude (R-10-4).
export const exclusions: ExclusionLog[] = [
  { sessionId: 's1', content: '空調の不具合を総務にもう一度伝える（業務外のため）', by: 'u8', at: '2026-09-22 13:40' },
  { sessionId: 's4', content: '告知ページの原稿を出す（通知告知打ち合わせの ToDo と同じため）', by: 'u4', at: '2026-10-13 12:10' },
];
