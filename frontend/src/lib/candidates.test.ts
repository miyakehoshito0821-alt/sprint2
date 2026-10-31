import { describe, expect, it } from 'vitest';
import { ApiError, type ErrorDetail } from '../api/fetcher';
import { blankCandidate, type Candidate, confirmErrors, confirmFailure, extractFailure, inScreenOrder } from './candidates';

const cand = (patch: Partial<Candidate>): Candidate => ({ ...blankCandidate('decision'), content: '決定', ...patch });
const validation = (...details: ErrorDetail[]) => new ApiError(400, 'E-VALIDATION', '', details);
const ERROR = '読み込めませんでした。通信状態を確かめて、もう一度お試しください。';

// 03 S-08 バリデーション表 (E-40)
describe('confirmErrors', () => {
  it('passes valid candidates of each kind', () => {
    expect(confirmErrors([cand({}), cand({ kind: 'todo', assigneeId: 'u2' }), cand({ kind: 'open' })])).toEqual([]);
  });

  it('lists each reason once, in order, and skips excluded candidates', () => {
    expect(
      confirmErrors([
        cand({ content: ' ' }),
        cand({ kind: 'todo', content: '' }),
        cand({ kind: 'todo', content: '見積もり' }),
        cand({ kind: 'todo', content: '確認', assigneeId: 'u2', aiDueUnconfirmed: true }),
        cand({ kind: 'todo', content: '', excludedAt: '2026-10-19T01:00:00Z' }),
      ]),
    ).toEqual([
      '内容が空の候補があります。',
      '「（内容なし）」の担当者が決まっていません。',
      '「見積もり」の担当者が決まっていません。',
      '「確認」に AI の推定が残っています。確認してください。',
    ]);
  });
});

// 05 API-20 Output（エラー）→ S-08.E-40
describe('confirmFailure', () => {
  const sent = [cand({ content: '決定' }), cand({ kind: 'todo', content: '見積もり' })];

  it.each([
    [{ field: 'candidates[0].content', rule: 'required', index: 0 }, '内容が空の候補があります。'],
    [{ field: 'candidates[1].assigneeId', rule: 'required', index: 1 }, '「見積もり」の担当者が決まっていません。'],
    [{ field: 'candidates[1].assigneeId', rule: 'not_participant', index: 1 }, '「見積もり」の担当者が決まっていません。'],
    [{ field: 'candidates[1].assigneeId', rule: 'inactive_user', index: 1 }, '「見積もり」の担当者が決まっていません。'],
    [{ field: 'candidates[1].aiDueUnconfirmed', rule: 'ai_estimate_unconfirmed', index: 1 }, '「見積もり」に AI の推定が残っています。確認してください。'],
    [{ field: 'heldOn', rule: 'required' }, '開催日を入力してください。'],
    [{ field: 'rawText', rule: 'required' }, '原文を貼り付けてください。'],
    [{ field: 'participantIds', rule: 'not_participant' }, '会議の参加者以外は追加できません。'],
    [{ field: 'candidates', rule: 'max_items' }, ERROR],
  ])('maps %j', (detail, line) => {
    expect(confirmFailure(validation(detail), sent)).toEqual([line]);
  });

  it('maps E-MEETING-ENDED and anything else', () => {
    expect(confirmFailure(new ApiError(409, 'E-MEETING-ENDED', ''), sent)).toEqual(['終了した会議には開催回を作れません。']);
    expect(confirmFailure(new ApiError(500, 'E-INTERNAL', ''), sent)).toEqual([ERROR]);
    expect(confirmFailure(new TypeError('network'), sent)).toEqual([ERROR]);
  });
});

// 03 S-08 エラー表 (E-09)
describe('extractFailure', () => {
  it.each([
    [new ApiError(409, 'E-AI-DISABLED', ''), 'AI 抽出は無効です。候補を手で追加してください。'],
    [new ApiError(504, 'E-AI-TIMEOUT', ''), 'AI 抽出が120秒以内に終わりませんでした（時間切れ）。候補を手で追加して進められます。'],
    [new DOMException('aborted', 'AbortError'), 'AI 抽出が120秒以内に終わりませんでした（時間切れ）。候補を手で追加して進められます。'],
    [new ApiError(502, 'E-AI-FAILED', ''), 'AI 抽出に失敗しました。もう一度試すか、候補を手で追加して進められます。'],
    [new ApiError(500, 'E-INTERNAL', ''), 'AI 抽出に失敗しました。もう一度試すか、候補を手で追加して進められます。'],
  ])('maps %s', (error, text) => {
    expect(extractFailure(error)).toBe(text);
  });
});

it('sends the candidates in the order of the screen, kind by kind', () => {
  const [a, b, c, d] = [cand({ kind: 'open' }), cand({ kind: 'todo' }), cand({}), cand({ kind: 'todo' })];
  expect(inScreenOrder([a, b, c, d])).toEqual([c, b, d, a]);
});
