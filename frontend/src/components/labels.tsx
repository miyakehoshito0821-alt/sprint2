import type { Item } from '../api/generated/model';

type ItemKind = Item['kind'];
type Progress = NonNullable<Item['progress']>;

export const kindLabel: Record<ItemKind, string> = { decision: '決定事項', todo: 'ToDo', open: '未決事項' };
export const progressLabel: Record<Progress, string> = { todo: '未着手', doing: '進行中', done: '完了' };

export const formatDate = (d?: string | null) => {
  if (!d) return '期限なし';
  const [, m, day] = d.split('-');
  const w = '日月火水木金土'[new Date(d).getDay()];
  return `${Number(m)}/${Number(day)}（${w}）`;
};
