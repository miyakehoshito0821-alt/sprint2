// S-10 検索 (F-21, F-25): the confirmed decisions, ToDo items and open items of the meetings the
// user takes part in, by keyword, meeting and period (API-26); the meetings come from API-06.
// The search follows the input (03 S-10 操作); a result opens its session in S-09.
import { Alert, Box, Chip, InputAdornment, List, ListItemButton, ListItemText, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import { keepPreviousData } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useListMyMeetings, useSearch } from '../api/generated/endpoints';
import type { SearchParams } from '../api/generated/model';
import { PageHeader } from '../components/AppLayout';
import { EmptyNote, StateFrame } from '../components/StateFrame';
import { kindLabel } from '../components/labels';

/** Only the conditions that are set go to API-26: an empty one does not narrow (05 API-26). */
function conditions(q: string, meetingId: string, heldFrom: string, heldTo: string): SearchParams {
  const params: SearchParams = {};
  if (q.trim()) params.q = q;
  if (meetingId) params.meetingId = meetingId;
  if (heldFrom) params.heldFrom = heldFrom;
  if (heldTo) params.heldTo = heldTo;
  return params;
}

export function SearchPage() {
  const navigate = useNavigate();
  // 03 S-10: the keyword starts empty, so the first results are every confirmed item
  const [q, setQ] = useState('');
  const [meetingId, setMeetingId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const meetings = useListMyMeetings().data?.meetings ?? [];
  const results = useSearch(conditions(q, meetingId, from, to), { query: { retry: false, placeholderData: keepPreviousData } });
  const found = results.data?.results ?? [];

  return (
    <>
      <PageHeader screen="S-10" title="検索" sub="参加している会議の、確定した決定事項・ToDo・未決事項から探します（原文の中は探しません）。" />
      <Paper sx={{ p: 2, mb: 2 }}>
        <Stack spacing={1.5}>
          <TextField
            data-id="S-10.E-01"
            data-f="F-21"
            placeholder="キーワード（例: リリースノート）"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchOutlined /></InputAdornment> }, htmlInput: { 'aria-label': 'キーワード' } }}
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} data-f="F-25">
            <TextField data-id="S-10.E-02" select label="会議" value={meetingId} onChange={(e) => setMeetingId(e.target.value)} sx={{ minWidth: 240 }}>
              <MenuItem value="">すべて</MenuItem>
              {meetings.map((m) => (
                <MenuItem key={m.id} value={m.id}>
                  {m.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField data-id="S-10.E-03" type="date" label="開催日（から）" value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField data-id="S-10.E-04" type="date" label="開催日（まで）" value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          </Stack>
        </Stack>
      </Paper>
      <StateFrame
        screen="S-10"
        loading={results.isLoading}
        error={results.error}
        isEmpty={results.data?.results.length === 0}
        empty={<EmptyNote title="見つかりませんでした" body="キーワードを短くするか、会議・期間の条件を外してみてください。" />}
      >
        <Typography data-id="S-10.E-05" variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
          {found.length} 件
        </Typography>
        {results.data?.truncated && (
          <Alert data-id="S-10.E-08" data-f="F-21" severity="info" sx={{ mb: 1 }}>
            200件を超えたため、新しい順に200件を表示しています。キーワードや期間で絞り込んでください。
          </Alert>
        )}
        <Paper>
          <List data-id="S-10.E-06" disablePadding>
            {found.map((r) => (
              <ListItemButton key={r.itemId} divider data-id="S-10.E-07" onClick={() => navigate(`/meetings/${r.meeting.id}/sessions/${r.session.id}`)}>
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      <Chip size="small" label={kindLabel[r.kind]} color={r.kind === 'decision' ? 'primary' : r.kind === 'open' ? 'secondary' : 'default'} variant="outlined" />
                      <Box component="span">{r.content}</Box>
                    </Stack>
                  }
                  secondary={`${r.meeting.name} ・ 開催回を開く`}
                />
              </ListItemButton>
            ))}
          </List>
        </Paper>
      </StateFrame>
    </>
  );
}
