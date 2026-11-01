// S-08 候補の確認・確定 on the generated client (07 FE rows of TC-06-01・06, TC-07-02・06・07・08・09,
// TC-09-02・03, TC-10-01・02・03・06・08, TC-11-03・04・07・10・11, TC-18-01・02, TC-19-01). Each
// case comes from S-07, as the user does: S-07 creates the draft (API-14), S-08 reads it (API-13),
// saves it (API-18) and confirms it (API-33). The API is MSW, holding one draft; people are SEED-BASE.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CandidateOut, ConfirmDraft, CreateSession, ExtractedCandidate, Meeting, SaveCandidates, SessionDetail } from '../../src/api/generated/model';
import { apiError, kenta, renderApp } from '../app';
import { server } from '../server';

/** A test that walks a whole screen flow; it can pass 5 seconds when every file runs in parallel. */
const LONG_FLOW_MS = 15_000;

/** Typing a whole text key by key is slow; the content is pasted into the focused field. */
async function fill(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, text: string) {
  await user.click(field);
  await user.paste(text);
}


const id = (n: number) => `0193a000-0000-7000-8000-00000000000${n}`;
const takahashi = { id: id(8), name: '高橋 彩', isActive: true };
const m3: Meeting = {
  id: '0193b000-0000-7000-8000-000000000003',
  name: '通知告知打ち合わせ',
  endedAt: null,
  participants: [
    takahashi,
    { id: id(3), name: '佐藤 めぐみ', isActive: true },
    { id: kenta.id, name: kenta.name, isActive: true },
    { id: id(1), name: '田中 大輔', isActive: true },
    { id: id(7), name: '中村 美咲', isActive: false },
  ],
};
const RAW = '田中: 来週の金曜までに見積もりをお願いできますか。\n高橋: 了解です。';
const EXTRACT = `*/api/v1/meetings/${m3.id}/extractions`;
const SAVED_AT = '2026-10-20T05:05:00Z'; // 14:05 in Asia/Tokyo

const extracted = (patch: Partial<ExtractedCandidate>): ExtractedCandidate => ({
  kind: 'decision',
  content: 'リリースは11月1日',
  assigneeId: null,
  dueOn: null,
  aiAssigneeUnconfirmed: false,
  aiDueUnconfirmed: false,
  source: 'ai',
  ...patch,
});

interface Given {
  ai?: boolean;
  /** API-33's answer; 200 unless told otherwise. */
  confirm?: () => Response;
  /** API-18's answer; the saved candidates and SAVED_AT unless told otherwise. */
  save?: (body: SaveCandidates) => Response;
  /** What API-13 gives back for the draft before anything is saved. */
  candidates?: CandidateOut[];
  status?: SessionDetail['status'];
}

/** One draft on the server: API-14 creates it, API-13 reads it, API-18 saves its candidates.
 *  Records the API-14, API-18 and API-33 bodies. */
function given({ ai = false, confirm, save, candidates = [], status = 'draft' }: Given = {}) {
  const created: CreateSession[] = [];
  const saved: SaveCandidates[] = [];
  const sent: ConfirmDraft[] = [];
  let stored = candidates;
  const detail = (sessionId: string): SessionDetail => {
    const body = created[0];
    return {
      id: sessionId,
      meetingId: m3.id,
      heldOn: body?.heldOn ?? '2026-10-20',
      status,
      participants: m3.participants.filter((p) => !body || body.participantIds.includes(p.id)),
      confirmedBy: null,
      confirmedAt: null,
      rawText: body?.rawText ?? RAW,
      candidates: stored,
    };
  };
  server.use(
    http.get('*/api/v1/me', () => HttpResponse.json({ user: kenta })),
    http.get(`*/api/v1/meetings/${m3.id}`, () => HttpResponse.json({ meeting: m3 })),
    http.get('*/api/v1/settings/ai-extraction', () => HttpResponse.json({ enabled: ai, updatedBy: null, updatedAt: null })),
    http.post(`*/api/v1/meetings/${m3.id}/sessions`, async ({ request }) => {
      const body = (await request.json()) as CreateSession;
      created.push(body);
      return HttpResponse.json({ sessionId: body.sessionId }, { status: 201 });
    }),
    http.get('*/api/v1/sessions/:sessionId', ({ params }) => HttpResponse.json({ session: detail(String(params.sessionId)) })),
    http.put('*/api/v1/sessions/:sessionId/candidates', async ({ request }) => {
      const body = (await request.json()) as SaveCandidates;
      saved.push(body);
      if (save) return save(body);
      stored = body.candidates.map((c) => ({ ...c, excludedBy: c.excludedAt ? takahashi : null }));
      return HttpResponse.json({ candidates: stored, savedAt: SAVED_AT });
    }),
    http.post('*/api/v1/sessions/:sessionId/confirm', async ({ request, params }) => {
      sent.push((await request.json()) as ConfirmDraft);
      return confirm ? confirm() : HttpResponse.json({ sessionId: params.sessionId });
    }),
  );
  return { created, saved, sent };
}

const savedCandidate = (patch: Partial<CandidateOut>): CandidateOut => ({
  id: '0193e000-0000-4000-8000-000000000001',
  kind: 'decision',
  content: '保存した決定',
  assigneeId: null,
  dueOn: null,
  aiAssigneeUnconfirmed: false,
  aiDueUnconfirmed: false,
  source: 'manual',
  excludedAt: null,
  excludedBy: null,
  ...patch,
});

/** S-07 → 取り込む → S-08 */
async function openReview(user = userEvent.setup()) {
  const router = renderApp(`/meetings/${m3.id}/sessions/new`);
  fireEvent.change(await screen.findByLabelText(/開催日/), { target: { value: '2026-10-20' } });
  await user.click(screen.getByLabelText('原文'));
  await user.paste(RAW);
  await user.click(screen.getByRole('button', { name: '取り込んで候補の確認へ' }));
  await screen.findByRole('heading', { name: '候補の確認・確定' });
  const sessionId = router.state.location.pathname.split('/')[4];
  return { router, user, sessionId };
}

const cards = () => [...document.querySelectorAll<HTMLElement>('[data-id="S-08.E-20"]')];
const addButton = (kind: string) => screen.getByRole('button', { name: `${kind}の候補を追加` });
const confirmButton = () => screen.getByRole('button', { name: '確定する' });
const e40 = () => document.querySelector('[data-id="S-08.E-40"]')?.textContent ?? '';

async function chooseAssignee(user: ReturnType<typeof userEvent.setup>, card: HTMLElement, name: string) {
  await user.click(within(card).getByRole('combobox', { name: /担当者/ }));
  await user.click(await screen.findByRole('option', { name }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('S-08', () => {
  it('shows the raw text beside the candidates (TC-10-01, TC-10-06)', async () => {
    given();
    await openReview();

    expect(document.querySelector('[data-id="S-08.E-04"]')?.textContent).toBe(RAW);
    expect(document.querySelector('[data-id="S-08.E-10"]')).not.toBeNull();
    expect(screen.getByText(/前回までの ToDo で、この回に完了・期限の変更・担当者の変更が報告されたものは/)).toBeInTheDocument();
    // E-07 もう一度抽出する only once there are AI candidates (03 S-08.E-05)
    expect(screen.getByRole('button', { name: 'AI で抽出する' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'もう一度抽出する' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '下書き保存' })).toBeEnabled();
    // Nothing changed since the draft was created (E-42 only with unsaved changes)
    expect(screen.queryByText('未保存の変更があります')).not.toBeInTheDocument();
    // The first case of the file walks S-07 → S-08 while the screens load for the first time
  }, LONG_FLOW_MS);

  it('confirms hand-entered candidates with API-33 and opens S-09 (TC-06-01, TC-09-01 FE)', async () => {
    const { created, sent } = given();
    const { router, user, sessionId } = await openReview();

    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), 'リリースは11月1日');
    await user.click(addButton('ToDo'));
    const todo = cards()[1];
    await fill(user, within(todo).getByLabelText(/内容/), '見積もりを作る');
    await chooseAssignee(user, todo, '高橋 彩');
    await user.click(addButton('未決事項'));
    await fill(user, within(cards()[2]).getByLabelText(/内容/), '通知の文面');
    await user.click(confirmButton());

    expect(await screen.findByText(`S-09 ${sessionId}`)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/meetings/${m3.id}/sessions/${sessionId}`);
    expect(created).toEqual([{ sessionId, heldOn: '2026-10-20', participantIds: m3.participants.map((p) => p.id), rawText: RAW }]);
    expect(sent).toHaveLength(1);
    const body = sent[0];
    expect(body.candidates.map((c) => [c.kind, c.content, c.assigneeId, c.source, c.excludedAt])).toEqual([
      ['decision', 'リリースは11月1日', null, 'manual', null],
      ['todo', '見積もりを作る', takahashi.id, 'manual', null],
      ['open', '通知の文面', null, 'manual', null],
    ]);
  }, LONG_FLOW_MS);

  it('offers only the active participants as assignees (TC-09-03)', async () => {
    given();
    const { user } = await openReview();
    await user.click(addButton('ToDo'));

    await user.click(within(cards()[0]).getByRole('combobox', { name: /担当者/ }));

    const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(options).toEqual(['高橋 彩', '佐藤 めぐみ', '佐藤 健太', '田中 大輔']);
  });

  it('extracts with API-17, keeping what was added by hand (TC-07-02, TC-09-02)', async () => {
    given({ ai: true });
    let body: unknown = null;
    server.use(
      http.post(EXTRACT, async ({ request }) => {
        body = await request.json();
        await delay(300);
        return HttpResponse.json({ candidates: [extracted({}), extracted({ kind: 'open', content: '通知の文面' })] });
      }),
    );
    const { user } = await openReview();

    await user.click(screen.getByRole('button', { name: 'AI で抽出する' }));
    expect(await screen.findByText(/抽出しています。最大120秒かかります。/)).toBeInTheDocument();
    await user.click(addButton('ToDo'));

    await waitFor(() => expect(cards()).toHaveLength(3));
    expect(body).toEqual({ heldOn: '2026-10-20', rawText: RAW });
    const sources = cards().map((c) => within(c).getByText(/AI 抽出|手で追加/).textContent);
    expect(sources.sort()).toEqual(['AI 抽出', 'AI 抽出', '手で追加']);
  });

  /** Two AI candidates and one added by hand; API-17 answers `second` the next time. */
  async function extractedTwiceReady(second: ExtractedCandidate[]) {
    const calls: unknown[] = [];
    server.use(
      http.post(EXTRACT, async ({ request }) => {
        calls.push(await request.json());
        return HttpResponse.json({
          candidates: calls.length === 1 ? [extracted({}), extracted({ kind: 'open', content: '通知の文面' })] : second,
        });
      }),
    );
    const { user } = await openReview();
    await user.click(addButton('ToDo'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '手で足した ToDo');
    await user.click(screen.getByRole('button', { name: 'AI で抽出する' }));
    await waitFor(() => expect(cards()).toHaveLength(3));
    return { user, calls };
  }

  const contents = () => cards().map((c) => (within(c).getByLabelText(/内容/) as HTMLTextAreaElement).value);

  it('replaces only the AI candidates when extracting again (TC-18-01, R-18-1)', async () => {
    const { saved } = given({ ai: true });
    const { user, calls } = await extractedTwiceReady([extracted({ content: '新しい決定' })]);
    // An edit to an AI candidate is lost by the re-extraction (R-18-2)
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '（直した）');

    expect(screen.queryByRole('button', { name: 'AI で抽出する' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'もう一度抽出する' }));
    await user.click(await screen.findByRole('button', { name: '抽出し直す' }));

    await waitFor(() => expect(contents()).toEqual(['新しい決定', '手で足した ToDo']));
    expect(calls).toEqual([
      { heldOn: '2026-10-20', rawText: RAW },
      { heldOn: '2026-10-20', rawText: RAW },
    ]);
    expect(screen.getByText('未保存の変更があります')).toBeInTheDocument();

    // The result is saved like any other change (F-19)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'もう一度抽出しますか' })).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: '下書き保存' }));
    await screen.findByText(/下書きを保存しました/);
    expect(saved[0].candidates.map((c) => [c.content, c.source])).toEqual([
      ['新しい決定', 'ai'],
      ['手で足した ToDo', 'manual'],
    ]);
  });

  it('asks before extracting again, and does nothing when the user stops (TC-18-02, R-18-2)', async () => {
    given({ ai: true });
    const { user, calls } = await extractedTwiceReady([]);

    await user.click(screen.getByRole('button', { name: 'もう一度抽出する' }));
    const dialog = await screen.findByRole('dialog', { name: 'もう一度抽出しますか' });
    expect(within(dialog).getByText('AI が出した候補が新しい結果に置き換わり、それらに加えた修正は失われます。手で追加した候補は残ります。')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'やめる' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'もう一度抽出しますか' })).not.toBeInTheDocument());
    expect(calls).toHaveLength(1);
    expect(cards()).toHaveLength(3);
  });

  it('keeps the candidates when extracting again fails', async () => {
    given({ ai: true });
    const { user } = await extractedTwiceReady([]);
    server.use(http.post(EXTRACT, () => apiError(502, 'E-AI-FAILED')));

    await user.click(screen.getByRole('button', { name: 'もう一度抽出する' }));
    await user.click(await screen.findByRole('button', { name: '抽出し直す' }));

    expect(await screen.findByText('AI 抽出に失敗しました。もう一度試すか、候補を手で追加して進められます。')).toBeInTheDocument();
    expect(cards()).toHaveLength(3);
  });

  it('marks AI estimates until they are confirmed or changed (TC-07-06, TC-10-08, TC-11-04)', async () => {
    const { sent } = given({ ai: true });
    server.use(
      http.post(EXTRACT, () =>
        HttpResponse.json({
          candidates: [extracted({ kind: 'todo', content: '見積もりを作る', assigneeId: takahashi.id, dueOn: '2026-10-30', aiAssigneeUnconfirmed: true, aiDueUnconfirmed: true })],
        }),
      ),
    );
    const { user } = await openReview();
    await user.click(screen.getByRole('button', { name: 'AI で抽出する' }));
    const card = (await waitFor(() => cards()[0]))!;

    expect(within(card).getAllByText('AI の推定・未確認')).toHaveLength(2);
    await user.click(confirmButton());
    expect(e40()).toContain('「見積もりを作る」に AI の推定が残っています。確認してください。');
    expect(sent).toHaveLength(0);

    await user.click(within(card).getByRole('button', { name: 'この担当者で確認' })); // (a)
    fireEvent.change(within(card).getByLabelText(/期限/), { target: { value: '2026-10-31' } }); // (b)
    expect(within(card).queryByText('AI の推定・未確認')).not.toBeInTheDocument();
    await user.click(confirmButton());

    await screen.findByText(/^S-09/);
    expect(sent[0].candidates[0]).toMatchObject({ assigneeId: takahashi.id, dueOn: '2026-10-31', aiAssigneeUnconfirmed: false, aiDueUnconfirmed: false, source: 'ai' });
  });

  it.each([
    [502, 'E-AI-FAILED', 'AI 抽出に失敗しました。もう一度試すか、候補を手で追加して進められます。'], // TC-07-08
    [409, 'E-AI-DISABLED', 'AI 抽出は無効です。候補を手で追加してください。'],
    [504, 'E-AI-TIMEOUT', 'AI 抽出が120秒以内に終わりませんでした（時間切れ）。候補を手で追加して進められます。'],
  ])('shows E-09 for %i %s and lets the user go on by hand', async (status, code, text) => {
    given({ ai: true });
    server.use(http.post(EXTRACT, () => apiError(status, code)));
    const { user } = await openReview();

    await user.click(screen.getByRole('button', { name: 'AI で抽出する' }));

    expect(await screen.findByText(text)).toBeInTheDocument();
    await user.click(addButton('決定事項'));
    expect(cards()).toHaveLength(1);
  });

  it('gives up after 125 seconds and shows the time-out (TC-07-07 FE)', async () => {
    given({ ai: true });
    server.use(
      http.post(EXTRACT, async () => {
        await delay(130_000);
        return HttpResponse.json({ candidates: [] });
      }),
    );
    const { user } = await openReview();
    vi.useFakeTimers({ shouldAdvanceTime: true });

    await user.click(screen.getByRole('button', { name: 'AI で抽出する' }));
    await screen.findByText(/抽出しています/);
    await act(() => vi.advanceTimersByTimeAsync(124_000));
    expect(screen.queryByText(/時間切れ/)).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1_500));
    vi.useRealTimers();

    expect(await screen.findByText('AI 抽出が120秒以内に終わりませんでした（時間切れ）。候補を手で追加して進められます。')).toBeInTheDocument();
  });

  it('cannot extract while AI extraction is disabled, but can confirm by hand (TC-07-09 FE)', async () => {
    const { sent } = given({ ai: false });
    const { user } = await openReview();

    expect(screen.getByRole('button', { name: 'AI で抽出する' })).toBeDisabled();
    expect(document.querySelector('[data-id="S-08.E-SEND"]')?.textContent).toContain('原文は外部へは送信しません');
    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '決定');
    await user.click(confirmButton());

    await screen.findByText(/^S-09/);
    expect(sent).toHaveLength(1);
  });

  it('does not call API-33 while a ToDo has no assignee (TC-10-02, TC-11-03)', async () => {
    const { sent } = given();
    const { user } = await openReview();
    await user.click(addButton('決定事項'));
    const card = cards()[0];
    await fill(user, within(card).getByLabelText(/内容/), '見積もりを作る');

    await user.click(within(card).getByRole('combobox', { name: '種類' }));
    await user.click(await screen.findByRole('option', { name: 'ToDo' }));
    await user.click(confirmButton());

    expect(e40()).toContain('「見積もりを作る」の担当者が決まっていません。');
    expect(sent).toHaveLength(0);
  });

  it('resolves an unknown assignee by moving the candidate to 未決事項 (TC-10-03)', async () => {
    given();
    const { user } = await openReview();
    await user.click(addButton('ToDo'));
    const card = cards()[0];
    await fill(user, within(card).getByLabelText(/内容/), '見積もり');

    const e28 = card.querySelector<HTMLElement>('[data-id="S-08.E-28"]')!;
    expect(within(e28).getByText('① 上の「担当者」で選ぶ')).toBeInTheDocument();
    expect(within(e28).getByRole('button', { name: '③ 不要として外す' })).toBeInTheDocument();
    await user.click(within(e28).getByRole('button', { name: '② 未決事項に移す' }));

    const moved = document.querySelector<HTMLElement>('[data-id="S-08.E-12"] [data-id="S-08.E-20"]')!;
    expect(within(moved).getByLabelText(/内容/)).toHaveValue('担当者不明：見積もり');
  });

  it('shows the reasons API-33 gives, naming the candidate by its index (TC-11-03)', async () => {
    given({ confirm: () => apiError(400, 'E-VALIDATION', [{ field: 'candidates[1].assigneeId', rule: 'not_participant', index: 1 }]) });
    const { user } = await openReview();
    await user.click(addButton('ToDo'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '見積もり');
    await chooseAssignee(user, cards()[0], '高橋 彩');
    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '決定');

    await user.click(confirmButton());

    await waitFor(() => expect(e40()).toContain('「見積もり」の担当者が決まっていません。'));
  });

  it.each([
    [() => apiError(409, 'E-MEETING-ENDED'), '終了した会議には開催回を作れません。'], // TC-06-06 FE (S-08.E-40)
    [() => apiError(500, 'E-INTERNAL'), '読み込めませんでした。通信状態を確かめて、もう一度お試しください。'],
  ])('shows E-40 for a failed confirmation and keeps the input', async (confirm, text) => {
    given({ confirm });
    const { user } = await openReview();
    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '決定');

    await user.click(confirmButton());

    await waitFor(() => expect(e40()).toContain(text));
    expect(within(cards()[0]).getByLabelText(/内容/)).toHaveValue('決定');
  });

  it('goes to S-09 when someone else confirmed the draft first (05 API-33 E-SESSION-CONFIRMED)', async () => {
    given({ confirm: () => apiError(409, 'E-SESSION-CONFIRMED') });
    const { user, sessionId } = await openReview();
    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '決定');

    await user.click(confirmButton());

    expect(await screen.findByText(`S-09 ${sessionId}`)).toBeInTheDocument();
    expect(e40()).toBe('');
  });

  it('confirms with nothing left after asking (TC-11-10)', async () => {
    const { sent } = given();
    const { user } = await openReview();
    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '外す決定');
    await user.click(screen.getByRole('button', { name: '不要として外す' }));

    await user.click(confirmButton());
    expect(await screen.findByText(/この回は決定事項・ToDo・未決事項なしで確定します。/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'なしで確定する' }));

    await screen.findByText(/^S-09/);
    expect(sent[0].candidates).toHaveLength(1);
    expect(sent[0].candidates[0].content).toBe('外す決定');
    expect(sent[0].candidates[0].excludedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it('does not confirm with no candidates when the user goes back (TC-11-11)', async () => {
    const { sent } = given();
    const { user } = await openReview();

    await user.click(confirmButton());
    await user.click(await screen.findByRole('button', { name: '戻って確認する' }));

    await waitFor(() => expect(screen.getByRole('heading', { name: '候補の確認・確定' })).toBeInTheDocument());
    expect(sent).toHaveLength(0);
  });

  it('warns before leaving and keeps the input when the user stays (TC-11-07)', async () => {
    given();
    const { router, user } = await openReview();
    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '直した候補');

    await user.click(screen.getByRole('button', { name: '会議' }));
    expect(await screen.findByText('入力した内容が失われます')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'この画面に留まる' }));

    expect(router.state.location.pathname).toMatch(/\/review$/);
    expect(within(cards()[0]).getByLabelText(/内容/)).toHaveValue('直した候補');
  });

  it('discards unsaved changes when the user leaves anyway (R-11-8)', async () => {
    const { saved, sent } = given();
    const { router, user } = await openReview();
    await user.click(addButton('決定事項'));

    await user.click(screen.getByRole('button', { name: '会議に戻る' }));
    await user.click(await screen.findByRole('button', { name: '破棄して移動する' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/meetings/${m3.id}`));
    expect(saved).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it('leaves without a warning when nothing changed: the draft is already saved (F-19)', async () => {
    given();
    const { router, user } = await openReview();

    await user.click(screen.getByRole('button', { name: '会議に戻る' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/meetings/${m3.id}`));
    expect(screen.queryByText('入力した内容が失われます')).not.toBeInTheDocument();
  });

  it('saves the draft with API-18 and says when (TC-19-01 FE, S-08.E-41)', async () => {
    const { saved } = given();
    const { user } = await openReview();
    await user.click(addButton('ToDo'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '見積もり');
    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '外す決定');
    await user.click(within(cards()[0]).getByRole('button', { name: '不要として外す' }));
    expect(screen.getByText('未保存の変更があります')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '下書き保存' }));

    expect(await screen.findByText('下書きを保存しました（14:05）。会議の「開催回」から続きを再開できます。')).toBeInTheDocument();
    expect(screen.queryByText('未保存の変更があります')).not.toBeInTheDocument();
    // A draft keeps a ToDo with no assignee (04 T-09); the order is the screen's, kind by kind
    expect(saved[0].candidates.map((c) => [c.kind, c.content, c.assigneeId, c.excludedAt !== null])).toEqual([
      ['decision', '外す決定', null, true],
      ['todo', '見積もり', null, false],
    ]);
    await user.click(addButton('未決事項'));
    expect(screen.queryByText(/下書きを保存しました/)).not.toBeInTheDocument();
  });

  it('shows what was saved when the draft is opened again (AC-19-1)', async () => {
    given();
    const { router, user, sessionId } = await openReview();
    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '保存した決定');
    await user.click(screen.getByRole('button', { name: '下書き保存' }));
    await screen.findByText(/下書きを保存しました/);

    await user.click(screen.getByRole('button', { name: '会議に戻る' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/meetings/${m3.id}`));
    await act(() => router.navigate(`/meetings/${m3.id}/sessions/${sessionId}/review`));

    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(within(cards()[0]).getByLabelText(/内容/)).toHaveValue('保存した決定');
  });

  it('reopens a saved draft with its candidates (AC-19-1, 03 S-08 初期)', async () => {
    given({
      candidates: [
        savedCandidate({}),
        savedCandidate({ id: '0193e000-0000-4000-8000-000000000002', kind: 'todo', content: '保存した ToDo', assigneeId: takahashi.id }),
        savedCandidate({ id: '0193e000-0000-4000-8000-000000000003', content: '外した決定', excludedAt: '2026-10-20T05:00:00Z', excludedBy: takahashi }),
      ],
    });
    renderApp(`/meetings/${m3.id}/sessions/0193c000-0000-4000-8000-000000000001/review`);

    expect(await screen.findByRole('heading', { name: '候補の確認・確定' })).toBeInTheDocument();
    expect(document.querySelector('[data-id="S-08.E-04"]')?.textContent).toBe(RAW);
    expect(cards().map((c) => (within(c).getByLabelText(/内容/) as HTMLTextAreaElement).value)).toEqual(['保存した決定', '保存した ToDo']);
    expect(document.querySelector('[data-id="S-08.E-30"]')?.textContent).toContain('外した決定');
    expect(screen.queryByText('未保存の変更があります')).not.toBeInTheDocument();
  });

  it('opens S-09 for a session that is already confirmed (AC-18-3)', async () => {
    given({ status: 'confirmed' });
    const router = renderApp(`/meetings/${m3.id}/sessions/0193c000-0000-4000-8000-000000000001/review`);

    expect(await screen.findByText('S-09 0193c000-0000-4000-8000-000000000001')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/meetings/${m3.id}/sessions/0193c000-0000-4000-8000-000000000001`);
  });

  it.each([
    [() => apiError(500, 'E-INTERNAL'), '読み込めませんでした。通信状態を確かめて、もう一度お試しください。'],
    [() => apiError(400, 'E-VALIDATION', [{ field: 'candidates[0].assigneeId', rule: 'not_participant', index: 0 }]), '読み込めませんでした。通信状態を確かめて、もう一度お試しください。'],
  ])('shows E-40 for a failed save and keeps the input (05 API-18)', async (save, text) => {
    given({ save });
    const { user } = await openReview();
    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '決定');

    await user.click(screen.getByRole('button', { name: '下書き保存' }));

    await waitFor(() => expect(e40()).toContain(text));
    expect(screen.getByText('未保存の変更があります')).toBeInTheDocument();
    expect(within(cards()[0]).getByLabelText(/内容/)).toHaveValue('決定');
  });

  it('goes to S-09 when the draft was confirmed before the save (05 API-18 E-SESSION-CONFIRMED)', async () => {
    given({ save: () => apiError(409, 'E-SESSION-CONFIRMED') });
    const { user, sessionId } = await openReview();
    await user.click(addButton('決定事項'));

    await user.click(screen.getByRole('button', { name: '下書き保存' }));

    expect(await screen.findByText(`S-09 ${sessionId}`)).toBeInTheDocument();
  });

  it('shows 権限なし when API-13 says the user is not a participant', async () => {
    given();
    server.use(http.get('*/api/v1/sessions/:sessionId', () => apiError(403, 'E-FORBIDDEN')));
    renderApp(`/meetings/${m3.id}/sessions/0193c000-0000-4000-8000-000000000001/review`);

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
  });

  it('shows 権限なし when API-33 says the user is not a participant', async () => {
    given({ confirm: () => apiError(403, 'E-FORBIDDEN') });
    const { user } = await openReview();
    await user.click(addButton('決定事項'));
    await fill(user, within(cards()[0]).getByLabelText(/内容/), '決定');

    await user.click(confirmButton());

    expect(await screen.findByText('表示できません')).toBeInTheDocument();
  });
});
