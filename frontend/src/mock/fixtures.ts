// Dummy data. Everything here is fictional test data — no real meeting minutes.
import type { Item, Meeting, Session, User } from './types';

export const TODAY = '2026-10-19';

export const users: User[] = [
  { id: 'u1', name: '田中 美咲', email: 'tanaka@example.com', roles: ['pm'], active: true, mustChangePassword: false },
  { id: 'u2', name: '佐藤 健太', email: 'sato@example.com', roles: ['admin'], active: true, mustChangePassword: false },
  { id: 'u3', name: '鈴木 彩', email: 'suzuki@example.com', roles: [], active: true, mustChangePassword: false },
  { id: 'u4', name: '高橋 翔', email: 'takahashi@example.com', roles: [], active: true, mustChangePassword: false },
  { id: 'u5', name: '伊藤 真理', email: 'ito@example.com', roles: [], active: true, mustChangePassword: false },
  { id: 'u6', name: '渡辺 大輔', email: 'watanabe@example.com', roles: [], active: true, mustChangePassword: false },
  { id: 'u7', name: '山本 さくら', email: 'yamamoto@example.com', roles: [], active: true, mustChangePassword: true },
  { id: 'u8', name: '中村 亮', email: 'nakamura@example.com', roles: [], active: false, mustChangePassword: false },
];

const all = users.map((u) => u.id);

export const meetings: Meeting[] = [
  { id: 'm1', name: 'プロダクト定例', participantIds: all, status: 'active' },
  { id: 'm2', name: '月1回の全体会', participantIds: all, status: 'active' },
  { id: 'm3', name: '案件A：北星物流 導入打ち合わせ', participantIds: ['u1', 'u3', 'u5', 'u8'], status: 'active' },
  { id: 'm4', name: '案件B：旧会員サイト移行', participantIds: ['u1', 'u4', 'u6'], status: 'ended' },
];

const raw1 = `プロダクト定例 10/6
出席：田中、佐藤、鈴木、高橋、伊藤、渡辺、山本（中村 欠席）

1. 検索改善のリリース時期
- 10/23 リリースで決定。
- 高橋さんがリリースノートを 10/16 までに用意する。

2. オンボーディング画面の改修
- 鈴木さんがワイヤーを作成。次回定例で確認。
- 文言のトーンは未決。営業側の意見を聞いてから決める。

3. 問い合わせ対応
- 渡辺さんがエラー率のダッシュボードを作る（期限は特に決めず）。`;

const raw2 = `プロダクト定例 10/13
出席：田中、佐藤、鈴木、高橋、伊藤、山本（渡辺、中村 欠席）

1. 前回の宿題
- リリースノートは作成中。高橋さん、10/20 までに延長。
- オンボーディングのワイヤーは鈴木さんが共有済み。修正を今週中に。

2. 価格ページの改定
- 年額プランを前面に出す方針で決定。
- 伊藤さんが営業の反応を 10/24 までにまとめる。

3. 未決
- 無料トライアル期間を 14 日にするか 30 日にするか、次回までに数字を見て決める。`;

export const sessions: Session[] = [
  { id: 's1', meetingId: 'm1', date: '2026-10-06', seq: 1, participantIds: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7'], rawText: raw1, status: 'confirmed', candidates: [], confirmedBy: 'u4', confirmedAt: '2026-10-06 15:12', createdBy: 'u4' },
  { id: 's2', meetingId: 'm1', date: '2026-10-13', seq: 2, participantIds: ['u1', 'u2', 'u3', 'u4', 'u5', 'u7'], rawText: raw2, status: 'confirmed', candidates: [], confirmedBy: 'u3', confirmedAt: '2026-10-13 14:48', createdBy: 'u3' },
  { id: 's3', meetingId: 'm2', date: '2026-09-29', seq: 3, participantIds: all.filter((id) => id !== 'u8'), rawText: '月1回の全体会 9/29\n- 下期の重点は解約率の改善で決定。\n- 山本さんが解約理由の集計を 10/31 までに出す。', status: 'confirmed', candidates: [], confirmedBy: 'u1', confirmedAt: '2026-09-29 18:05', createdBy: 'u1' },
  { id: 's4', meetingId: 'm3', date: '2026-10-15', seq: 4, participantIds: ['u1', 'u3', 'u5'], rawText: '案件A 打ち合わせ 10/15（社外秘：契約条件を含む）\n- 初期費用は据え置きで合意。\n- 伊藤さんが見積書の改訂版を 10/17 までに送付。\n- 導入時期は先方の稟議次第で未決。', status: 'confirmed', candidates: [], confirmedBy: 'u5', confirmedAt: '2026-10-15 17:30', createdBy: 'u5' },
  { id: 's5', meetingId: 'm4', date: '2026-08-25', seq: 5, participantIds: ['u1', 'u4', 'u6'], rawText: '案件B 最終回 8/25\n- 移行は完了。残作業はリダイレクト設定の確認のみ。', status: 'confirmed', candidates: [], confirmedBy: 'u1', confirmedAt: '2026-08-25 11:00', createdBy: 'u1' },
];

export const items: Item[] = [
  { id: 'i1', meetingId: 'm1', sessionId: 's1', kind: 'decision', content: '検索改善は 10/23 にリリースする', carryover: 0, updatedBy: 'u4', updatedAt: '2026-10-06 15:12' },
  { id: 'i2', meetingId: 'm1', sessionId: 's1', kind: 'todo', content: '検索改善のリリースノートを用意する', assigneeId: 'u4', due: '2026-10-20', progress: 'doing', carryover: 1, updatedBy: 'u4', updatedAt: '2026-10-13 14:48' },
  { id: 'i3', meetingId: 'm1', sessionId: 's1', kind: 'todo', content: 'オンボーディング画面のワイヤーを作る', assigneeId: 'u3', due: '2026-10-13', progress: 'done', carryover: 0, updatedBy: 'u3', updatedAt: '2026-10-12 19:20' },
  { id: 'i4', meetingId: 'm1', sessionId: 's1', kind: 'open', content: 'オンボーディング文言のトーン（営業側の意見を聞いてから決める）', resolved: false, carryover: 1, updatedBy: 'u4', updatedAt: '2026-10-06 15:12' },
  { id: 'i5', meetingId: 'm1', sessionId: 's1', kind: 'todo', content: '問い合わせのエラー率ダッシュボードを作る', assigneeId: 'u6', progress: 'todo', carryover: 1, updatedBy: 'u4', updatedAt: '2026-10-06 15:12' },
  { id: 'i6', meetingId: 'm1', sessionId: 's2', kind: 'decision', content: '価格ページは年額プランを前面に出す', carryover: 0, updatedBy: 'u3', updatedAt: '2026-10-13 14:48' },
  { id: 'i7', meetingId: 'm1', sessionId: 's2', kind: 'todo', content: 'オンボーディングのワイヤーを修正して再共有する', assigneeId: 'u3', due: '2026-10-17', progress: 'doing', carryover: 0, updatedBy: 'u3', updatedAt: '2026-10-15 10:02' },
  { id: 'i8', meetingId: 'm1', sessionId: 's2', kind: 'todo', content: '価格ページ改定への営業の反応をまとめる', assigneeId: 'u5', due: '2026-10-24', progress: 'todo', carryover: 0, updatedBy: 'u3', updatedAt: '2026-10-13 14:48' },
  { id: 'i9', meetingId: 'm1', sessionId: 's2', kind: 'open', content: '無料トライアル期間を 14 日にするか 30 日にするか', resolved: false, carryover: 0, updatedBy: 'u3', updatedAt: '2026-10-13 14:48' },
  { id: 'i10', meetingId: 'm2', sessionId: 's3', kind: 'decision', content: '下期の重点は解約率の改善とする', carryover: 0, updatedBy: 'u1', updatedAt: '2026-09-29 18:05' },
  { id: 'i11', meetingId: 'm2', sessionId: 's3', kind: 'todo', content: '解約理由を集計して共有する', assigneeId: 'u7', due: '2026-10-31', progress: 'todo', carryover: 0, updatedBy: 'u1', updatedAt: '2026-09-29 18:05' },
  { id: 'i12', meetingId: 'm2', sessionId: 's3', kind: 'todo', content: '解約率の週次レポートの雛形を作る', assigneeId: 'u3', due: '2026-10-16', progress: 'todo', carryover: 0, updatedBy: 'u1', updatedAt: '2026-09-29 18:05' },
  { id: 'i13', meetingId: 'm3', sessionId: 's4', kind: 'decision', content: '初期費用は据え置きとする', carryover: 0, updatedBy: 'u5', updatedAt: '2026-10-15 17:30' },
  { id: 'i14', meetingId: 'm3', sessionId: 's4', kind: 'todo', content: '見積書の改訂版を先方に送付する', assigneeId: 'u5', due: '2026-10-17', progress: 'done', carryover: 0, updatedBy: 'u5', updatedAt: '2026-10-16 20:11' },
  { id: 'i15', meetingId: 'm3', sessionId: 's4', kind: 'todo', content: '導入スケジュール案を作る', assigneeId: 'u8', due: '2026-10-22', progress: 'todo', carryover: 0, updatedBy: 'u5', updatedAt: '2026-10-15 17:30' },
  { id: 'i16', meetingId: 'm3', sessionId: 's4', kind: 'open', content: '導入時期（先方の稟議次第）', resolved: false, carryover: 0, updatedBy: 'u5', updatedAt: '2026-10-15 17:30' },
  { id: 'i17', meetingId: 'm4', sessionId: 's5', kind: 'todo', content: 'リダイレクト設定の最終確認', assigneeId: 'u4', due: '2026-09-05', progress: 'todo', carryover: 0, updatedBy: 'u1', updatedAt: '2026-08-25 11:00' },
];

// What the AI "extracts" from any pasted text in the mock.
export const extractionResult = (participantIds: string[]) => [
  { kind: 'decision' as const, content: 'リリースノートは 10/22 に公開する', assigneeId: null, due: null },
  { kind: 'todo' as const, content: 'リリースノートの最終版をレビューする', assigneeId: participantIds.includes('u1') ? 'u1' : null, due: '2026-10-21' },
  { kind: 'todo' as const, content: 'トライアル期間別の転換率を出す', assigneeId: null, due: '2026-10-27' },
  { kind: 'todo' as const, content: 'ヘルプページの文言を更新する', assigneeId: participantIds.includes('u6') ? 'u6' : null, due: null },
  { kind: 'open' as const, content: '価格ページの公開日', assigneeId: null, due: null },
];

export const sampleRawText = `プロダクト定例 10/20
出席：田中、佐藤、鈴木、高橋、伊藤、渡辺、山本

1. 前回の宿題
- リリースノートは完成。10/22 に公開することで決定。田中さんが明日までに最終版をレビュー。
- トライアル期間の件、誰かが転換率を出す必要あり。来週月曜までに。
- ヘルプページの文言、渡辺さんが更新する。

2. 価格ページ
- 公開日はまだ決まらず。`;
