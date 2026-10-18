// S-03 自分の ToDo (F-13) — the screen after login
import { Stack, Typography } from '@mui/material';
import { listMyMeetings, listMyTodos } from '../mock/adapter';
import { useMe, useMockQuery } from '../mock/session';
import { PageHeader } from '../components/AppLayout';
import { EmptyNote, StateFrame } from '../components/StateFrame';
import { TodoTable } from '../components/TodoTable';
import { isOverdue } from '../components/labels';

export function MyTodosPage() {
  const me = useMe();
  const todos = useMockQuery(['my-todos'], () => listMyTodos(me.id));
  const meetings = useMockQuery(['my-meetings'], () => listMyMeetings(me.id)).data;
  const overdue = todos.data?.filter(isOverdue).length ?? 0;

  return (
    <>
      <PageHeader
        screen="S-03"
        title="自分の ToDo"
        sub={
          todos.data && (
            <Stack direction="row" spacing={2} data-id="S-03.E-01">
              <span>未完了 {todos.data.length} 件</span>
              {overdue > 0 && (
                <Typography component="span" sx={{ color: 'error.main', fontWeight: 700 }}>
                  期限切れ {overdue} 件
                </Typography>
              )}
            </Stack>
          )
        }
      />
      <Typography data-id="S-03.E-02" variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>
        参加しているすべての会議体から、自分が担当する未完了の ToDo を期限の近い順に並べています（期限なしは最後）。
      </Typography>
      <StateFrame
        screen="S-03"
        loading={todos.isLoading}
        error={todos.error}
        isEmpty={todos.data?.length === 0}
        empty={<EmptyNote title="未完了の ToDo はありません" body="会議で担当が決まると、確定したときにここに並びます。" />}
        successMessage="進捗を更新しました。"
      >
        <div data-f="F-13">
          <TodoTable screen="S-03" items={todos.data ?? []} meetings={meetings} showMeeting showAssignee={false} />
        </div>
      </StateFrame>
    </>
  );
}
