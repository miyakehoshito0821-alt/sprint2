"""F-19 下書き (Scope 2): create a draft session, save its candidates, delete it, confirm it
(05 API-14, API-18, API-19, API-33; 04 T-07, T-08, T-09, T-10, T-11)."""

import datetime
import uuid
from collections.abc import Mapping, Sequence
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.models import (
    Candidate,
    Meeting,
    MeetingParticipant,
    MeetingSession,
    SessionParticipant,
    User,
)
from app.schemas.sessions import CandidateIn, CreateSession
from app.services.confirm import (
    EXCLUDED_AT_LEEWAY,
    candidate_error,
    candidate_errors,
    write_confirmation,
)
from app.services.confirm import members as meeting_members


def session_confirmed() -> ApiError:
    # 05 §0.8: a draft operation on a confirmed session (R-11-7, R-19-2)
    return ApiError(409, "E-SESSION-CONFIRMED", "the session is confirmed")


def already_created() -> ApiError:
    details = [{"field": "sessionId", "rule": "exists"}]  # 05 §0.8
    return ApiError(409, "E-ALREADY-CREATED", "the session already exists", details)


def _participant_ids(session: Session, meeting_id: uuid.UUID) -> set[uuid.UUID]:
    rows = session.scalars(
        select(MeetingParticipant.user_id).where(MeetingParticipant.meeting_id == meeting_id)
    )
    return set(rows)


def create_draft(
    session: Session, user: User, meeting: Meeting, body: CreateSession, now: datetime.datetime
) -> uuid.UUID:
    """05 API-14 steps 2–5. The caller has checked that the user takes part (step 1)."""
    if meeting.ended_at is not None:
        raise ApiError(409, "E-MEETING-ENDED", "the meeting has ended")  # R-06-6
    if session.get(MeetingSession, body.session_id) is not None:
        raise already_created()
    if not set(body.participant_ids) <= _participant_ids(session, meeting.id):
        details = [{"field": "participantIds", "rule": "not_participant"}]  # R-06-2
        raise ApiError(400, "E-VALIDATION", "request validation failed", details)

    draft = MeetingSession(
        id=body.session_id,
        meeting_id=meeting.id,
        held_on=body.held_on,
        status="draft",
        raw_text=body.raw_text,
        created_by=user.id,
        created_at=now,
        updated_by=user.id,
        updated_at=now,
    )
    session.add(draft)
    try:
        session.flush()
    except IntegrityError:
        # The same request sent twice at once: the other one created the row first.
        session.rollback()
        raise already_created() from None
    session.add_all(
        SessionParticipant(session_id=draft.id, user_id=i, created_at=now)
        for i in body.participant_ids
    )
    session.commit()
    return draft.id


def delete_draft(session: Session, draft: MeetingSession) -> None:
    """05 API-19 steps 2–3. T-08 and T-09 go with it (ON DELETE CASCADE, 04 Q24)."""
    if draft.status == "confirmed":
        raise session_confirmed()
    session.delete(draft)
    session.commit()


def draft_candidate_errors(
    candidates: Sequence[CandidateIn], members: Mapping[uuid.UUID, bool], now: datetime.datetime
) -> list[dict[str, Any]]:
    """05 API-18 step 3 for the candidates of a draft. Unlike a confirmation, a draft may keep a
    blank content, a ToDo without an assignee and the AI marks (04 T-09); what T-09's constraints
    refuse is reported instead of failing in the database."""
    errors = []
    for n, c in enumerate(candidates):
        if c.kind != "todo":
            for field, value in (
                ("assigneeId", c.assignee_id is not None),
                ("dueOn", c.due_on is not None),
                ("aiAssigneeUnconfirmed", c.ai_assignee_unconfirmed),
                ("aiDueUnconfirmed", c.ai_due_unconfirmed),
            ):
                if value:
                    errors.append(candidate_error(n, field, "not_applicable"))
        else:
            if c.assignee_id is not None and c.assignee_id not in members:
                errors.append(candidate_error(n, "assigneeId", "not_participant"))
            elif c.assignee_id is not None and not members[c.assignee_id]:
                errors.append(candidate_error(n, "assigneeId", "inactive_user"))
            # A mark says the value is the AI's estimate, so there must be a value (04 T-09).
            if c.ai_assignee_unconfirmed and c.assignee_id is None:
                errors.append(candidate_error(n, "aiAssigneeUnconfirmed", "not_applicable"))
            if c.ai_due_unconfirmed and c.due_on is None:
                errors.append(candidate_error(n, "aiDueUnconfirmed", "not_applicable"))
        if c.excluded_at is not None and c.excluded_at >= now + EXCLUDED_AT_LEEWAY:
            errors.append(candidate_error(n, "excludedAt", "range"))
    return errors


def lock_draft(session: Session, draft: MeetingSession) -> MeetingSession:
    """T-07 row lock, so a save and a confirmation of the same draft run one at a time
    (05 API-33 step 2); the status is read again under the lock."""
    locked = session.scalars(
        select(MeetingSession)
        .where(MeetingSession.id == draft.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one()
    if locked.status == "confirmed":
        raise session_confirmed()
    return locked


def exclusions(
    session: Session,
    draft_id: uuid.UUID,
    candidates: Sequence[CandidateIn],
    user: User,
) -> list[tuple[uuid.UUID | None, datetime.datetime | None]]:
    """05 API-18 step 4 (04 T-09 外した印): a candidate already excluded in the saved draft keeps
    who excluded it and when; a newly excluded one is the user's, at the excludedAt sent."""
    saved = {
        c.id: (c.excluded_by, c.excluded_at)
        for c in session.scalars(select(Candidate).where(Candidate.session_id == draft_id))
        if c.excluded_by is not None
    }
    result: list[tuple[uuid.UUID | None, datetime.datetime | None]] = []
    for c in candidates:
        if c.excluded_at is None:
            result.append((None, None))
        elif c.id in saved:
            result.append(saved[c.id])
        else:
            result.append((user.id, c.excluded_at))
    return result


def save_candidates(
    session: Session,
    user: User,
    draft: MeetingSession,
    candidates: Sequence[CandidateIn],
    now: datetime.datetime,
) -> MeetingSession:
    """05 API-18 steps 2–5: replace the draft's candidates with the ones sent."""
    draft = lock_draft(session, draft)
    errors = draft_candidate_errors(candidates, meeting_members(session, draft.meeting_id), now)
    if errors:
        raise ApiError(400, "E-VALIDATION", "request validation failed", errors)

    excluded = exclusions(session, draft.id, candidates, user)
    session.execute(delete(Candidate).where(Candidate.session_id == draft.id))
    session.add_all(
        Candidate(
            id=c.id,
            session_id=draft.id,
            kind=c.kind,
            content=c.content,
            assignee_id=c.assignee_id,
            due_on=c.due_on,
            ai_assignee_unconfirmed=c.ai_assignee_unconfirmed,
            ai_due_unconfirmed=c.ai_due_unconfirmed,
            source=c.source,
            excluded_by=excluded_by,
            excluded_at=excluded_at,
            position=position,
            created_at=now,
            updated_at=now,
        )
        for position, (c, (excluded_by, excluded_at)) in enumerate(
            zip(candidates, excluded, strict=True)
        )
    )
    draft.updated_by = user.id
    draft.updated_at = now
    session.commit()
    return draft


def confirm_draft(
    session: Session,
    user: User,
    draft: MeetingSession,
    candidates: Sequence[CandidateIn],
    now: datetime.datetime,
) -> uuid.UUID:
    """05 API-33 steps 2–9. The caller has checked that the user takes part (step 1)."""
    # Step 2: the meeting first, as API-20 does, so confirmations of one meeting run one at a
    # time and the carry-over counts each once; then the draft, against a save (API-18).
    meeting = session.scalars(
        select(Meeting)
        .where(Meeting.id == draft.meeting_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one()
    draft = lock_draft(session, draft)  # Step 3: E-SESSION-CONFIRMED (R-11-7)
    if meeting.ended_at is not None:
        raise ApiError(409, "E-MEETING-ENDED", "the meeting has ended")  # R-06-6
    # Step 4: API-20 step 5's rules
    errors = candidate_errors(candidates, meeting_members(session, meeting.id), now)
    if errors:
        raise ApiError(400, "E-VALIDATION", "request validation failed", errors)

    excluded = exclusions(session, draft.id, candidates, user)  # Step 5
    # Step 6 (R-11-2)
    draft.status = "confirmed"
    draft.confirmed_by = user.id
    draft.confirmed_at = now
    draft.updated_by = user.id
    draft.updated_at = now
    session.flush()
    write_confirmation(session, draft, candidates, excluded, user, now)  # Step 7
    # Step 8: the candidates now live in T-10 and T-11 only (04 T-09)
    session.execute(delete(Candidate).where(Candidate.session_id == draft.id))
    session.commit()  # Step 9
    return draft.id
