// S-06 会議体の設定 (F-05 参加者, F-24 会議の終了) — PM / システム管理者
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Paper, Typography } from '@mui/material';
import ArrowBackOutlined from '@mui/icons-material/ArrowBackOutlined';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getGetMeetingQueryKey, useEndMeeting, useGetMeeting } from '../api/generated/endpoints';
import { ApiError } from '../api/fetcher';
import { isAdmin, isPm, useMe } from '../api/session';
import { PageHeader } from '../components/AppLayout';
import { ParticipantEditor } from '../components/ParticipantEditor';
import { StateFrame } from '../components/StateFrame';

const notAllowed = new ApiError(403, 'E-FORBIDDEN', 'PM or system administrator only');

export function MeetingSettingsPage() {
  const { meetingId = '' } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const allowed = isPm(me) || isAdmin(me);
  const meeting = useGetMeeting(meetingId, { query: { enabled: allowed, retry: false } });
  const end = useEndMeeting();
  const [confirming, setConfirming] = useState(false);
  // 05 §0.6: E-FORBIDDEN from API-10 or API-09 shows E-STATE-FORBIDDEN; any other API-10 failure
  // E-STATE-ERROR, like reading S-06 (an API-09 failure stays in E-PARTICIPANTS-ERROR)
  const [denied, setDenied] = useState<unknown>(null);
  const failed = meeting.error ?? end.error ?? denied;

  const submitEnd = () =>
    end.mutate(
      { meetingId },
      {
        onSuccess: (data) => {
          // E-05 turns into E-04 at once; the lists (S-04, S-05, S-12) are read again
          queryClient.setQueryData(getGetMeetingQueryKey(meetingId), data);
          void queryClient.invalidateQueries();
        },
        onSettled: () => setConfirming(false),
      },
    );

  return (
    <>
      <Button data-id="S-06.E-01" startIcon={<ArrowBackOutlined />} onClick={() => navigate(`/meetings/${meetingId}`)} sx={{ mb: 1 }}>
        会議に戻る
      </Button>
      <StateFrame screen="S-06" loading={allowed && meeting.isLoading} error={allowed ? failed : notAllowed} empty={null}>
        {meeting.data && (
          <>
            <PageHeader screen="S-06" title={`${meeting.data.meeting.name} の設定`} />
            {/* 03 S-06 成功: API-10 の成功 →「設定を保存しました。」 */}
            {end.isSuccess && (
              <Alert data-id="S-06.E-STATE-SUCCESS" severity="success" sx={{ mb: 2 }}>
                設定を保存しました。
              </Alert>
            )}
            <Paper sx={{ p: 3, mb: 3 }}>
              <Typography data-id="S-06.E-02" variant="h2" sx={{ mb: 1 }}>
                参加者
              </Typography>
              <ParticipantEditor key={meeting.data.meeting.id} screen="S-06" meeting={meeting.data.meeting} onForbidden={setDenied} />
            </Paper>
            <Paper sx={{ p: 3, borderColor: 'secondary.main' }}>
              <Typography data-id="S-06.E-03" variant="h2" sx={{ mb: 1 }}>
                会議の終了
              </Typography>
              {meeting.data.meeting.endedAt ? (
                <Alert data-id="S-06.E-04" severity="info">
                  この会議は終了しています。新しい開催回は作れませんが、閲覧と、残っている ToDo の更新はできます。
                </Alert>
              ) : (
                <>
                  <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1.5 }}>
                    案件が終わったときなどに使います。終了すると新しい開催回は作れなくなります。閲覧と、残っている ToDo の更新は続けられ、未完了の ToDo は担当者の「自分の ToDo」に残ります。
                  </Typography>
                  <Box>
                    <Button data-id="S-06.E-05" data-f="F-24" variant="outlined" color="secondary" onClick={() => setConfirming(true)}>
                      この会議を終了する
                    </Button>
                  </Box>
                </>
              )}
            </Paper>
            <Dialog open={confirming} onClose={() => setConfirming(false)} data-id="S-06.E-06" aria-labelledby="end-meeting-title">
              <DialogTitle id="end-meeting-title">会議を終了しますか</DialogTitle>
              <DialogContent>
                <DialogContentText>「{meeting.data.meeting.name}」を終了します。新しい開催回は作れなくなります。</DialogContentText>
              </DialogContent>
              <DialogActions>
                <Button onClick={() => setConfirming(false)}>やめる</Button>
                <Button data-id="S-06.E-07" data-f="F-24" variant="contained" color="secondary" disabled={end.isPending} onClick={submitEnd}>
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
