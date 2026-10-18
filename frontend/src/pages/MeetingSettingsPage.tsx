// S-06 会議体の設定 (F-05 参加者, F-24 終了) — PM / システム管理者
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Paper, Typography } from '@mui/material';
import ArrowBackOutlined from '@mui/icons-material/ArrowBackOutlined';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError, endMeeting, getMeeting } from '../mock/adapter';
import { isAdmin, isPm, useMe, useMockMutation, useMockQuery } from '../mock/session';
import { PageHeader } from '../components/AppLayout';
import { ParticipantEditor } from '../components/ParticipantEditor';
import { StateFrame } from '../components/StateFrame';

export function MeetingSettingsPage() {
  const { meetingId = '' } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const meeting = useMockQuery(['meeting', meetingId], () => getMeeting(meetingId, me.id));
  const end = useMockMutation(() => endMeeting(me.id, meetingId));
  const [confirming, setConfirming] = useState(false);
  const allowed = isPm(me) || isAdmin(me);

  return (
    <>
      <Button data-id="S-06.E-01" startIcon={<ArrowBackOutlined />} onClick={() => navigate(`/meetings/${meetingId}`)} sx={{ mb: 1 }}>
        会議体に戻る
      </Button>
      <StateFrame screen="S-06" loading={meeting.isLoading} error={allowed ? meeting.error : new ApiError(403, 'PM またはシステム管理者だけが使えます')} empty={null} successMessage="設定を保存しました。">
        {meeting.data && (
          <>
            <PageHeader screen="S-06" title={`${meeting.data.name} の設定`} />
            <Paper sx={{ p: 3, mb: 3 }}>
              <Typography data-id="S-06.E-02" variant="h2" sx={{ mb: 1 }}>
                参加者
              </Typography>
              <ParticipantEditor key={meeting.data.participantIds.join()} screen="S-06" meeting={meeting.data} />
            </Paper>
            <Paper sx={{ p: 3, borderColor: 'secondary.main' }}>
              <Typography data-id="S-06.E-03" variant="h2" sx={{ mb: 1 }}>
                会議体の終了
              </Typography>
              {meeting.data.status === 'ended' ? (
                <Alert data-id="S-06.E-04" severity="info">
                  この会議体は終了しています。新しい開催回は作れませんが、閲覧と、残っている ToDo の更新はできます。
                </Alert>
              ) : (
                <>
                  <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>
                    案件が終わったときなどに使います。終了すると新しい開催回は作れなくなります。閲覧と、残っている ToDo の更新は続けられ、未完了の ToDo は担当者の「自分の ToDo」に残ります。
                  </Typography>
                  <Box>
                    <Button data-id="S-06.E-05" data-f="F-24" variant="outlined" color="secondary" onClick={() => setConfirming(true)}>
                      この会議体を終了する
                    </Button>
                  </Box>
                </>
              )}
            </Paper>
            <Dialog open={confirming} onClose={() => setConfirming(false)} data-id="S-06.E-06">
              <DialogTitle>会議体を終了しますか</DialogTitle>
              <DialogContent>
                <DialogContentText>「{meeting.data.name}」を終了します。新しい開催回は作れなくなります。</DialogContentText>
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setConfirming(false)}>やめる</Button>
                <Button data-id="S-06.E-07" data-f="F-24" variant="contained" color="secondary" onClick={() => end.mutate(undefined, { onSuccess: () => setConfirming(false) })}>
                  終了する
                </Button>
              </DialogActions>
            </Dialog>
          </>
        )}
      </StateFrame>
    </>
  );
}
