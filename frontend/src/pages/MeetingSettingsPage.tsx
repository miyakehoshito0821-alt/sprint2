// S-06 会議体の設定 (F-05 参加者) — PM / システム管理者. Scope 1 has no F-24 (会議の終了): E-03〜E-07 are not shown.
import { Button, Paper, Typography } from '@mui/material';
import ArrowBackOutlined from '@mui/icons-material/ArrowBackOutlined';
import { useNavigate, useParams } from 'react-router-dom';
import { useGetMeeting } from '../api/generated/endpoints';
import { ApiError } from '../api/fetcher';
import { isAdmin, isPm, useMe } from '../mock/session';
import { PageHeader } from '../components/AppLayout';
import { ParticipantEditor } from '../components/ParticipantEditor';
import { StateFrame } from '../components/StateFrame';

const notAllowed = new ApiError(403, 'E-FORBIDDEN', 'PM or system administrator only');

export function MeetingSettingsPage() {
  const { meetingId = '' } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const allowed = isPm(me) || isAdmin(me);
  const meeting = useGetMeeting(meetingId, { query: { enabled: allowed, retry: false } });

  return (
    <>
      <Button data-id="S-06.E-01" startIcon={<ArrowBackOutlined />} onClick={() => navigate(`/meetings/${meetingId}`)} sx={{ mb: 1 }}>
        会議に戻る
      </Button>
      <StateFrame screen="S-06" loading={allowed && meeting.isLoading} error={allowed ? meeting.error : notAllowed} empty={null} successMessage="設定を保存しました。">
        {meeting.data && (
          <>
            <PageHeader screen="S-06" title={`${meeting.data.meeting.name} の設定`} />
            <Paper sx={{ p: 3, mb: 3 }}>
              <Typography data-id="S-06.E-02" variant="h2" sx={{ mb: 1 }}>
                参加者
              </Typography>
              <ParticipantEditor key={meeting.data.meeting.id} screen="S-06" meeting={meeting.data.meeting} />
            </Paper>
          </>
        )}
      </StateFrame>
    </>
  );
}
