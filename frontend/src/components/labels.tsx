import { Chip } from '@mui/material';
import { TODAY } from '../mock/fixtures';
import type { Item, ItemKind, Progress, User } from '../mock/types';

export const kindLabel: Record<ItemKind, string> = { decision: '決定事項', todo: 'ToDo', open: '未決事項' };
export const progressLabel: Record<Progress, string> = { todo: '未着手', doing: '進行中', done: '完了' };

export const formatDate = (d?: string | null) => {
  if (!d) return '期限なし';
  const [, m, day] = d.split('-');
  const w = '日月火水木金土'[new Date(d).getDay()];
  return `${Number(m)}/${Number(day)}（${w}）`;
};

export const isOverdue = (i: Item) => i.kind === 'todo' && i.progress !== 'done' && !!i.due && i.due < TODAY;

export function userName(users: User[] | undefined, id?: string) {
  const u = users?.find((x) => x.id === id);
  if (!u) return '—';
  return u.active ? u.name : `${u.name}（無効）`;
}

export function CarryoverBadge({ count, dataId }: { count: number; dataId: string }) {
  if (count === 0) return null;
  return <Chip data-id={dataId} data-f="F-26" size="small" color="secondary" variant="outlined" label={`持ち越し ${count} 回`} sx={{ fontWeight: 700 }} />;
}

export function OverdueBadge({ item, dataId }: { item: Item; dataId: string }) {
  if (!isOverdue(item)) return null;
  return <Chip data-id={dataId} size="small" color="error" label="期限切れ" sx={{ fontWeight: 700 }} />;
}
