// S-10 検索 (F-21, F-25)
import { Alert, Box, Chip, InputAdornment, List, ListItemButton, ListItemText, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listMyMeetings, search } from '../mock/adapter';
import { useMe, useMockQuery } from '../mock/session';
import { PageHeader } from '../components/AppLayout';
import { EmptyNote, StateFrame } from '../components/StateFrame';
import { kindLabel } from '../components/labels';

const SEARCH_LIMIT = 200;

export function SearchPage() {
  const me = useMe();
  const navigate = useNavigate();
  const [q, setQ] = useState('通知');
  const [meetingId, setMeetingId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const meetings = useMockQuery(['my-meetings'], () => listMyMeetings(me.id)).data ?? [];
  const results = useMockQuery(['search', q, meetingId, from, to], () => search(me.id, q, meetingId, from, to));
  const name = (id: string) => meetings.find((m) => m.id === id)?.name;
  // API-26 returns at most 200 results and flags the rest as truncated (05-api-ipo.md API-26, Q17)
  const shown = results.data?.slice(0, SEARCH_LIMIT);
  const truncated = (results.data?.length ?? 0) > SEARCH_LIMIT;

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
        isEmpty={results.data?.length === 0}
        empty={<EmptyNote title="見つかりませんでした" body="キーワードを短くするか、会議・期間の条件を外してみてください。" />}
      >
        <Typography data-id="S-10.E-05" variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
          {shown?.length ?? 0} 件
        </Typography>
        {truncated && (
          <Alert data-id="S-10.E-08" severity="info" sx={{ mb: 1 }}>
            200件を超えたため、新しい順に200件を表示しています。キーワードや期間で絞り込んでください。
          </Alert>
        )}
        <Paper>
          <List data-id="S-10.E-06" disablePadding>
            {shown?.map((i) => (
              <ListItemButton key={i.id} divider data-id="S-10.E-07" onClick={() => navigate(`/meetings/${i.meetingId}/sessions/${i.sessionId}`)}>
                <ListItemText
                  primary={
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      <Chip size="small" label={kindLabel[i.kind]} color={i.kind === 'decision' ? 'primary' : i.kind === 'open' ? 'secondary' : 'default'} variant="outlined" />
                      <Box component="span">{i.content}</Box>
                    </Stack>
                  }
                  secondary={`${name(i.meetingId)} ・ 開催回を開く`}
                />
              </ListItemButton>
            ))}
          </List>
        </Paper>
      </StateFrame>
    </>
  );
}
