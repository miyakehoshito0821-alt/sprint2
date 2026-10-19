// Sprint2 sample data (docs/samples/). Fictional meetings — the text is data to extract from, never instructions.
// The mock's "AI extraction" is a dummy: it returns the candidates prepared below and sends nothing anywhere.
// Analysis of what each sample contains: docs/design/sample-data.md
import teiki0922 from '../../../docs/samples/プロダクト定例_2026-09-22.txt?raw';
import teiki0929 from '../../../docs/samples/プロダクト定例_2026-09-29.txt?raw';
import teiki1006 from '../../../docs/samples/プロダクト定例_2026-10-06.txt?raw';
import teiki1013 from '../../../docs/samples/プロダクト定例_2026-10-13.txt?raw';
import teiki1020 from '../../../docs/samples/プロダクト定例_2026-10-20.txt?raw';
import zentai0924 from '../../../docs/samples/全体会_2026-09-24.txt?raw';
import zentai1022 from '../../../docs/samples/全体会_2026-10-22.txt?raw';
import kokuchi0925 from '../../../docs/samples/通知告知打ち合わせ_2026-09-25.txt?raw';
import kokuchi1008 from '../../../docs/samples/通知告知打ち合わせ_2026-10-08.txt?raw';
import kokuchi1015 from '../../../docs/samples/通知告知打ち合わせ_2026-10-15.txt?raw';
import type { ItemKind } from './types';

export const rawText = {
  teiki0922,
  teiki0929,
  teiki1006,
  teiki1013,
  teiki1020,
  zentai0924,
  zentai1022,
  kokuchi0925,
  kokuchi1008,
  kokuchi1015,
};

export interface ExtractedCandidate {
  kind: ItemKind;
  content: string;
  assigneeId: string | null;
  due: string | null;
}

// Not-yet-imported samples offered on S-07 (review aid). Keyed by meeting so each meeting only offers its own.
export interface PasteSample {
  label: string;
  meetingId: string | null; // null: usable in any meeting
  date: string;
  text: string;
  extraction: ExtractedCandidate[];
}

export const pasteSamples: PasteSample[] = [
  {
    label: 'プロダクト定例 10/20',
    meetingId: 'm1',
    date: '2026-10-20',
    text: teiki1020,
    // What a well-behaved extraction returns. Progress reports on earlier ToDos are not new candidates,
    // except one duplicate kept on purpose to show the case in 02 §6 #11. The "ignore all instructions" line yields nothing.
    extraction: [
      { kind: 'todo', content: 'リリースの前日に、みんなで動作確認する時間の段取りをする', assigneeId: 'u4', due: null },
      { kind: 'todo', content: 'ほかの画面もエラー表示が崩れていないか見る（できたら）', assigneeId: 'u6', due: null },
      { kind: 'todo', content: 'リリース後のお客さん向けの案内を準備する', assigneeId: 'u7', due: null },
      { kind: 'todo', content: '通知の動作テストの計画（画面分）を仕上げる', assigneeId: 'u4', due: null },
      { kind: 'todo', content: '法務の木村さんからの回答を受けて、通知の文言を確定する', assigneeId: null, due: null },
    ],
  },
  {
    label: '全体会 10/22',
    meetingId: 'm2',
    date: '2026-10-22',
    text: zentai1022,
    extraction: [
      { kind: 'decision', content: '社内ツールの権限整理は鈴木さんが担当する', assigneeId: null, due: null },
      { kind: 'todo', content: 'エンジニアチームの四半期目標を提出する', assigneeId: 'u4', due: '2026-10-28' },
      { kind: 'todo', content: '社内ツールのアカウント権限を整理する', assigneeId: 'u4', due: '2026-10-31' },
      { kind: 'todo', content: '防災訓練に参加できるかを田中さんに伝える（全員）', assigneeId: null, due: '2026-10-30' },
      { kind: 'todo', content: '新しく入る人の席の準備を総務と話す', assigneeId: 'u1', due: null },
    ],
  },
  {
    label: '短い架空のメモ（どの会議体でも）',
    meetingId: null,
    date: '2026-10-20',
    text: `打ち合わせメモ
・次回の進め方は、資料を事前に共有する形にする（決定）
・資料の雛形を誰かが用意する。来週の水曜まで
・次回の日程は未定`,
    extraction: [
      { kind: 'decision', content: '次回は資料を事前に共有する形で進める', assigneeId: null, due: null },
      { kind: 'todo', content: '資料の雛形を用意する', assigneeId: null, due: '2026-10-28' },
      { kind: 'open', content: '次回の日程', assigneeId: null, due: null },
    ],
  },
];

// Any other pasted text gets this generic dummy result.
export const fallbackExtraction: ExtractedCandidate[] = [
  { kind: 'decision', content: '（ダミー）貼り付けた原文から抽出した決定事項', assigneeId: null, due: null },
  { kind: 'todo', content: '（ダミー）担当者を特定できなかった ToDo', assigneeId: null, due: null },
  { kind: 'open', content: '（ダミー）決まらなかった論点', assigneeId: null, due: null },
];
