// S-03 自分の ToDo (F-13) — the screen after login. API-24; the progress changes with API-25.
import { Alert, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { stateErrorMessage } from '../api/errors';
import { useListMyTodos } from '../api/generated/endpoints';
import { PageHeader } from '../components/AppLayout';
import { EmptyNote, StateFrame } from '../components/StateFrame';
import { TodoTable } from '../components/TodoTable';

export function MyTodosPage() {
  const todos = useListMyTodos();
  const [saved, setSaved] = useState<boolean | null>(null);
  const rows = todos.data?.todos;
  const overdue = rows?.filter((t) => t.isOverdue).length ?? 0;

  return (
    <>
      <PageHeader
        screen="S-03"
        title="自分の ToDo"
        sub={
          rows && (
            <Stack direction="row" spacing={2} data-id="S-03.E-01">
              <span>未完了 {rows.length} 件</span>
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
        参加しているすべての会議から、自分が担当する未完了の ToDo を期限の近い順に並べています（期限なしは最後）。
      </Typography>
      {/* 03 S-03: 成功 「進捗を更新しました。」, 進捗の更新失敗 → the error wording above the list */}
      {saved === true && (
        <Alert data-id="S-03.E-STATE-SUCCESS" severity="success" sx={{ mb: 2 }}>
          進捗を更新しました。
        </Alert>
      )}
      {saved === false && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {stateErrorMessage}
        </Alert>
      )}
      <StateFrame
        screen="S-03"
        loading={todos.isLoading}
        error={todos.error}
        isEmpty={rows?.length === 0}
        empty={<EmptyNote title="未完了の ToDo はありません" body="会議で担当が決まると、確定したときにここに並びます。" />}
        successMessage="進捗を更新しました。"
      >
        <div data-f="F-13">
          <TodoTable screen="S-03" items={rows ?? []} showMeeting showAssignee={false} onProgressSaved={setSaved} />
        </div>
      </StateFrame>
    </>
  );
}
