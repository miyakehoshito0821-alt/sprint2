// Mock adapter: an in-memory stand-in for the backend API.
// Every function is async and enforces the same rules the real API will (02-requirements.md).
// The build replaces this module with the orval-generated client, screen by screen.
import * as fx from './fixtures';
import { fallbackExtraction, pasteSamples } from './samples';
import type { Candidate, ExclusionLog, Item, ItemKind, Meeting, Progress, Session, User } from './types';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const db = {
  users: structuredClone(fx.users),
  meetings: structuredClone(fx.meetings),
  sessions: structuredClone(fx.sessions),
  items: structuredClone(fx.items),
  exclusions: structuredClone(fx.exclusions) as ExclusionLog[],
  aiEnabled: false,
  failNextExtraction: 'none' as 'none' | 'timeout' | 'error',
  seq: 100,
};

const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const now = () => `${fx.TODAY} ${new Date().toTimeString().slice(0, 5)}`;
const nextId = (p: string) => `${p}${++db.seq}`;

const user = (id: string) => {
  const u = db.users.find((x) => x.id === id);
  if (!u) throw new ApiError(401, 'ログインしてください');
  return u;
};
const isParticipant = (m: Meeting, userId: string) => m.participantIds.includes(userId);
const meetingFor = (meetingId: string, userId: string) => {
  const m = db.meetings.find((x) => x.id === meetingId);
  if (!m || !isParticipant(m, userId)) throw new ApiError(403, 'この会議の参加者ではないため表示できません');
  return m;
};
const requireRole = (userId: string, roles: ('pm' | 'admin')[]) => {
  if (!user(userId).roles.some((r) => roles.includes(r))) throw new ApiError(403, 'この操作の権限がありません');
};
const sessionOrder = (a: Session, b: Session) => (a.date === b.date ? a.seq - b.seq : a.date.localeCompare(b.date));
const visibleMeetingIds = (userId: string) => db.meetings.filter((m) => isParticipant(m, userId)).map((m) => m.id);

export const isUnfinished = (i: Item) => i.kind === 'todo' && i.progress !== 'done';

// ---- auth (F-01, F-03) ----
const failures: Record<string, { count: number; lockedUntil?: number }> = {};

export async function login(email: string, password: string): Promise<User> {
  await wait();
  const u = db.users.find((x) => x.email === email.trim());
  const f = (failures[email] ??= { count: 0 });
  if (f.lockedUntil && f.lockedUntil > Date.now()) {
    throw new ApiError(423, 'ログインに続けて失敗したため、15分間ログインできません。');
  }
  if (!u || password.length === 0 || password === 'wrong') {
    f.count += 1;
    if (f.count >= 5) f.lockedUntil = Date.now() + 15 * 60 * 1000;
    throw new ApiError(401, 'メールアドレスまたはパスワードが正しくありません。');
  }
  if (!u.active) throw new ApiError(401, 'メールアドレスまたはパスワードが正しくありません。');
  f.count = 0;
  return u;
}

export async function changePassword(userId: string, current: string, next: string) {
  await wait();
  if (current.length === 0) throw new ApiError(400, '現在のパスワードが正しくありません。');
  if (next.length < 12) throw new ApiError(400, 'パスワードは12文字以上にしてください。');
  if (next === current && user(userId).mustChangePassword) throw new ApiError(400, '仮パスワードとは異なるパスワードにしてください。');
  user(userId).mustChangePassword = false;
}

export async function getUser(userId: string) {
  return user(userId);
}

// ---- reference ----
export async function listUsers() {
  await wait(80);
  return db.users;
}

// ---- meetings (F-04, F-05, F-24) ----
export async function listMyMeetings(userId: string) {
  await wait();
  return db.meetings.filter((m) => isParticipant(m, userId));
}

export async function getMeeting(meetingId: string, userId: string) {
  await wait();
  return meetingFor(meetingId, userId);
}

export async function createMeeting(userId: string, name: string, participantIds: string[]) {
  await wait();
  requireRole(userId, ['pm', 'admin']);
  if (!name.trim()) throw new ApiError(400, '会議の名前を入力してください。');
  if (participantIds.length === 0) throw new ApiError(400, '参加者を1名以上選んでください。');
  if (participantIds.some((id) => !user(id).active)) throw new ApiError(400, '無効の利用者は参加者に追加できません。');
  const m: Meeting = { id: nextId('m'), name: name.trim(), participantIds, status: 'active' };
  db.meetings.push(m);
  return m;
}

// Used by both the meeting settings screen and the admin screen. Never returns item contents.
export async function updateParticipants(userId: string, meetingId: string, participantIds: string[]) {
  await wait();
  requireRole(userId, ['pm', 'admin']);
  const m = db.meetings.find((x) => x.id === meetingId);
  if (!m) throw new ApiError(404, '会議が見つかりません');
  if (participantIds.length === 0) throw new ApiError(400, '参加者を0名にはできません。');
  const added = participantIds.filter((id) => !m.participantIds.includes(id));
  if (added.some((id) => !user(id).active)) throw new ApiError(400, '無効の利用者は参加者に追加できません。');
  const removed = m.participantIds.filter((id) => !participantIds.includes(id));
  for (const id of removed) {
    const open = db.items.filter((i) => i.meetingId === meetingId && i.assigneeId === id && isUnfinished(i)).length;
    if (open > 0) {
      throw new ApiError(409, `${user(id).name}さんが担当する未完了の ToDo が ${open} 件あります。先に会議の参加者が担当を変更してください。`);
    }
  }
  m.participantIds = participantIds;
}

export async function endMeeting(userId: string, meetingId: string) {
  await wait();
  requireRole(userId, ['pm', 'admin']);
  const m = db.meetings.find((x) => x.id === meetingId);
  if (m) m.status = 'ended';
}

// Admin view: management info only (R-00-2).
export async function adminListMeetings(userId: string) {
  await wait();
  requireRole(userId, ['admin']);
  return db.meetings.map((m) => ({ ...m, isParticipant: isParticipant(m, userId) }));
}

// ---- sessions (F-06 .. F-11, F-18, F-19) ----
export async function listSessions(meetingId: string, userId: string) {
  await wait();
  meetingFor(meetingId, userId);
  return db.sessions.filter((s) => s.meetingId === meetingId).sort(sessionOrder).reverse();
}

export async function getSession(sessionId: string, userId: string) {
  await wait();
  const s = db.sessions.find((x) => x.id === sessionId);
  if (!s) throw new ApiError(404, '開催回が見つかりません');
  meetingFor(s.meetingId, userId);
  return s;
}

export async function createSession(userId: string, meetingId: string, date: string, participantIds: string[], rawText: string) {
  await wait();
  const m = meetingFor(meetingId, userId);
  if (m.status === 'ended') throw new ApiError(400, '終了した会議には開催回を作れません。');
  if (!date) throw new ApiError(400, '開催日を入力してください。');
  if (rawText.length === 0) throw new ApiError(400, '原文を貼り付けてください。');
  if (rawText.length > 50000) throw new ApiError(400, '原文は50,000文字までです。');
  if (participantIds.some((id) => !m.participantIds.includes(id))) throw new ApiError(400, '会議の参加者以外は追加できません。');
  const s: Session = { id: nextId('s'), meetingId, date, seq: ++db.seq, participantIds, rawText, status: 'draft', candidates: [], createdBy: userId };
  db.sessions.push(s);
  return s;
}

export async function getAiEnabled() {
  await wait(60);
  return db.aiEnabled;
}

export async function setAiEnabled(userId: string, enabled: boolean) {
  await wait();
  requireRole(userId, ['admin']);
  db.aiEnabled = enabled;
}

export function setFailNextExtraction(mode: 'none' | 'timeout' | 'error') {
  db.failNextExtraction = mode;
}

export async function extract(userId: string, sessionId: string) {
  const s = await getSession(sessionId, userId);
  if (!db.aiEnabled) throw new ApiError(400, 'AI 抽出は無効です。候補を手で追加してください。');
  await wait(2200);
  const mode = db.failNextExtraction;
  db.failNextExtraction = 'none';
  if (mode === 'timeout') throw new ApiError(504, 'AI 抽出が120秒以内に終わりませんでした（時間切れ）。候補を手で追加して進められます。');
  if (mode === 'error') throw new ApiError(502, 'AI 抽出に失敗しました。もう一度試すか、候補を手で追加して進められます。');
  const m = db.meetings.find((x) => x.id === s.meetingId)!;
  const activeParticipants = m.participantIds.filter((id) => user(id).active);
  const manual = s.candidates.filter((c) => c.source === 'manual');
  // Dummy extraction: nothing leaves the browser. A known sample returns its prepared candidates.
  const result = pasteSamples.find((p) => p.text === s.rawText)?.extraction ?? fallbackExtraction;
  const ai: Candidate[] = result.map((r) => {
    // R-07-2: only an active participant of this meeting can be the estimated assignee.
    const assigneeId = r.assigneeId && activeParticipants.includes(r.assigneeId) ? r.assigneeId : null;
    return {
      id: nextId('c'),
      kind: r.kind,
      content: r.content,
      assigneeId,
      due: r.due,
      aiAssignee: assigneeId !== null,
      aiDue: r.due !== null,
      unknownAssignee: r.kind === 'todo' && assigneeId === null,
      source: 'ai',
      excluded: false,
    };
  });
  s.candidates = [...ai, ...manual];
  return s;
}

export async function saveCandidates(userId: string, sessionId: string, candidates: Candidate[]) {
  const s = await getSession(sessionId, userId);
  s.candidates = candidates;
  return s;
}

export async function deleteDraft(userId: string, sessionId: string) {
  const s = await getSession(sessionId, userId);
  if (s.status === 'confirmed') throw new ApiError(400, '確定した開催回は削除できません。');
  db.sessions = db.sessions.filter((x) => x.id !== sessionId);
}

export function validateForConfirm(candidates: Candidate[]): string[] {
  const errors: string[] = [];
  const live = candidates.filter((c) => !c.excluded);
  live.forEach((c) => {
    if (!c.content.trim()) errors.push('内容が空の候補があります。');
    if (c.kind === 'todo' && (c.unknownAssignee || !c.assigneeId)) errors.push(`「${c.content || '（内容なし）'}」の担当者が決まっていません。`);
    if (c.aiAssignee || c.aiDue) errors.push(`「${c.content}」に AI の推定が残っています。確認してください。`);
  });
  return errors;
}

export async function confirmSession(userId: string, sessionId: string, candidates: Candidate[]) {
  const s = await getSession(sessionId, userId);
  const errors = validateForConfirm(candidates);
  if (errors.length > 0) throw new ApiError(400, errors.join('\n'));
  const at = now();
  candidates.filter((c) => c.excluded).forEach((c) => db.exclusions.push({ sessionId, content: c.content, by: userId, at }));
  candidates
    .filter((c) => !c.excluded)
    .forEach((c) =>
      db.items.push({
        id: nextId('i'),
        meetingId: s.meetingId,
        sessionId,
        kind: c.kind,
        content: c.content,
        assigneeId: c.kind === 'todo' ? c.assigneeId ?? undefined : undefined,
        due: c.kind === 'todo' ? c.due ?? undefined : undefined,
        progress: c.kind === 'todo' ? 'todo' : undefined,
        resolved: c.kind === 'open' ? false : undefined,
        carryover: 0,
        updatedBy: userId,
        updatedAt: at,
      }),
    );
  // Carry-over counting (R-26-2..R-26-5): later sessions of the same meeting only.
  const later = (i: Item) => {
    const origin = db.sessions.find((x) => x.id === i.sessionId)!;
    return sessionOrder(origin, s) < 0;
  };
  db.items
    .filter((i) => i.meetingId === s.meetingId && i.sessionId !== sessionId && isUnfinished(i) && later(i))
    .forEach((i) => (i.carryover += 1));
  s.status = 'confirmed';
  s.candidates = [];
  s.confirmedBy = userId;
  s.confirmedAt = at;
  return s;
}

export async function listExclusions(sessionId: string) {
  await wait(60);
  return db.exclusions.filter((e) => e.sessionId === sessionId);
}

// ---- items (F-12 .. F-16, F-20, F-21, F-26) ----
export async function listMeetingItems(meetingId: string, userId: string) {
  await wait();
  meetingFor(meetingId, userId);
  return db.items.filter((i) => i.meetingId === meetingId);
}

export async function listSessionItems(sessionId: string, userId: string) {
  const s = await getSession(sessionId, userId);
  return db.items.filter((i) => i.sessionId === s.id);
}

export async function listMyTodos(userId: string) {
  await wait();
  const visible = visibleMeetingIds(userId);
  return db.items
    .filter((i) => visible.includes(i.meetingId) && i.assigneeId === userId && isUnfinished(i))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'));
}

export async function updateItem(userId: string, itemId: string, patch: Partial<Pick<Item, 'content' | 'assigneeId' | 'due' | 'progress' | 'resolved'>>) {
  await wait(150);
  const i = db.items.find((x) => x.id === itemId);
  if (!i) throw new ApiError(404, '見つかりません');
  const m = meetingFor(i.meetingId, userId);
  if (patch.content !== undefined && !patch.content.trim()) throw new ApiError(400, '内容は空にできません。');
  if (patch.assigneeId !== undefined) {
    if (!patch.assigneeId) throw new ApiError(400, '担当者は空にできません。');
    if (!m.participantIds.includes(patch.assigneeId) || !user(patch.assigneeId).active) throw new ApiError(400, '担当者は有効な会議の参加者から選んでください。');
  }
  Object.assign(i, patch, { updatedBy: userId, updatedAt: now() });
  return i;
}

export async function search(userId: string, q: string, meetingId?: string, from?: string, to?: string) {
  await wait();
  const visible = visibleMeetingIds(userId);
  const sessionDate = (i: Item) => db.sessions.find((s) => s.id === i.sessionId)!.date;
  return db.items.filter(
    (i) =>
      visible.includes(i.meetingId) &&
      (!q || i.content.includes(q)) &&
      (!meetingId || i.meetingId === meetingId) &&
      (!from || sessionDate(i) >= from) &&
      (!to || sessionDate(i) <= to),
  );
}

// ---- users (F-17, F-23) ----
export async function addUser(adminId: string, name: string, email: string, callNames: string[] = []) {
  await wait();
  requireRole(adminId, ['admin']);
  if (!name.trim() || !email.trim()) throw new ApiError(400, '氏名とメールアドレスを入力してください。');
  if (db.users.some((u) => u.email === email.trim())) throw new ApiError(409, 'このメールアドレスは登録済みです。');
  db.users.push({ id: nextId('u'), name: name.trim(), email: email.trim(), roles: [], active: true, mustChangePassword: true, callNames });
}

/** API-31 (仮): 会議での呼ばれ方の変更 (G-8, Scope 2 on screen) */
export async function updateCallNames(adminId: string, targetId: string, callNames: string[]) {
  await wait();
  requireRole(adminId, ['admin']);
  user(targetId).callNames = callNames;
}

const activeAdmins = () => db.users.filter((u) => u.active && u.roles.includes('admin'));

export async function setUserActive(adminId: string, targetId: string, active: boolean) {
  await wait();
  requireRole(adminId, ['admin']);
  const t = user(targetId);
  if (!active && t.roles.includes('admin') && activeAdmins().length === 1) throw new ApiError(400, '有効なシステム管理者が0名になるため、無効にできません。');
  t.active = active;
}

export async function toggleRole(adminId: string, targetId: string, role: 'pm' | 'admin') {
  await wait();
  requireRole(adminId, ['admin']);
  const t = user(targetId);
  if (t.roles.includes(role)) {
    if (role === 'admin' && activeAdmins().length === 1 && t.active) throw new ApiError(400, '有効なシステム管理者が0名になるため、役割を外せません。');
    t.roles = t.roles.filter((r) => r !== role);
  } else {
    t.roles = [...t.roles, role];
  }
}

export async function reissuePassword(adminId: string, targetId: string) {
  await wait();
  requireRole(adminId, ['admin']);
  user(targetId).mustChangePassword = true;
}

export type { ItemKind, Progress };
