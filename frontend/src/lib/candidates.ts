// The candidates S-08 edits before API-20 (03 S-08; 05 API-17, API-20). In Scope 1 nothing is
// saved until the session is confirmed, so the candidates live only in the screen.
import { stateErrorMessage } from '../api/errors';
import { ApiError } from '../api/fetcher';
import { uuidV4 } from './uuid';
import type { CandidateIn, ExtractedCandidate } from '../api/generated/model';

export type Kind = CandidateIn['kind'];
export const kinds: Kind[] = ['decision', 'todo', 'open'];

/** A CandidateIn being edited. `id` is made by the screen and sent to API-20 as it is. */
export type Candidate = CandidateIn;

/** What S-07 hands to S-08 (Scope 1: nothing is stored until API-20). */
export interface Imported {
  heldOn: string;
  participantIds: string[];
  rawText: string;
}

export const blankCandidate = (kind: Kind): Candidate => ({
  id: uuidV4(),
  kind,
  content: '',
  assigneeId: null,
  dueOn: null,
  aiAssigneeUnconfirmed: false,
  aiDueUnconfirmed: false,
  source: 'manual',
  excludedAt: null,
});

export const fromExtracted = (c: ExtractedCandidate): Candidate => ({ ...c, id: uuidV4(), excludedAt: null });

/** A ToDo without an assignee is 担当者不明 (S-08.E-28). */
export const needsAssignee = (c: Candidate) => c.kind === 'todo' && !c.assigneeId;

/** The order API-20 receives: the order of the screen, kind by kind (S-08.E-10〜E-12). */
export const inScreenOrder = (candidates: Candidate[]) => kinds.flatMap((k) => candidates.filter((c) => c.kind === k));

const unassigned = (content: string) => `「${content || '（内容なし）'}」の担当者が決まっていません。`;
const unconfirmed = (content: string) => `「${content}」に AI の推定が残っています。確認してください。`;
const emptyContent = '内容が空の候補があります。';

/** S-08 バリデーション表: the reasons E-40 lists before API-20 is called, one line each. */
export function confirmErrors(candidates: Candidate[]): string[] {
  const errors = new Set<string>();
  for (const c of candidates) {
    if (c.excludedAt) continue;
    if (!c.content.trim()) errors.add(emptyContent);
    if (needsAssignee(c)) errors.add(unassigned(c.content));
    if (c.aiAssigneeUnconfirmed || c.aiDueUnconfirmed) errors.add(unconfirmed(c.content));
  }
  return [...errors];
}

/** 05 API-20 Output（エラー）: the E-40 lines for an API-20 failure. `sent` is the candidates in
 *  the order they were sent, so `index` finds the one an error is about. E-ALREADY-CREATED and
 *  E-FORBIDDEN are handled by the screen (S-09 / E-STATE-FORBIDDEN). */
export function confirmFailure(error: unknown, sent: Candidate[]): string[] {
  if (!(error instanceof ApiError)) return [stateErrorMessage];
  if (error.code === 'E-MEETING-ENDED') return ['終了した会議には開催回を作れません。'];
  if (error.code !== 'E-VALIDATION') return [stateErrorMessage];
  const lines = new Set<string>();
  for (const d of error.details) {
    const content = d.index === undefined ? '' : (sent[d.index]?.content ?? '');
    if (d.field?.endsWith('.content') && d.rule === 'required') lines.add(emptyContent);
    else if (d.field?.endsWith('.assigneeId') && ['required', 'not_participant', 'inactive_user'].includes(d.rule ?? '')) lines.add(unassigned(content));
    else if (d.rule === 'ai_estimate_unconfirmed') lines.add(unconfirmed(content));
    else if (d.field === 'heldOn' && d.rule === 'required') lines.add('開催日を入力してください。');
    else if (d.field === 'rawText' && d.rule === 'required') lines.add('原文を貼り付けてください。');
    else if (d.field === 'participantIds' && d.rule === 'not_participant') lines.add('会議の参加者以外は追加できません。');
    else lines.add(stateErrorMessage);
  }
  return lines.size ? [...lines] : [stateErrorMessage];
}

/** 03 S-08 エラー表: the E-09 text for an API-17 failure, or for the screen's own 125-second
 *  limit (05 API-17: the screen gives up after 125 s and shows the time-out). */
export function extractFailure(error: unknown): string {
  if (error instanceof ApiError && error.code === 'E-AI-DISABLED') return 'AI 抽出は無効です。候補を手で追加してください。';
  // The abort is told by its name: a DOMException from another realm (fetch's) fails instanceof.
  const aborted = (error as { name?: unknown } | null)?.name === 'AbortError';
  if ((error instanceof ApiError && error.code === 'E-AI-TIMEOUT') || aborted) {
    return 'AI 抽出が120秒以内に終わりませんでした（時間切れ）。候補を手で追加して進められます。';
  }
  return 'AI 抽出に失敗しました。もう一度試すか、候補を手で追加して進められます。';
}
