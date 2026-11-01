"""F-11 開催回の確定: create the session already confirmed (05 API-20; 04 T-07, T-08, T-10, T-11).
Everything is written in one transaction, including the carry-over (R-26). The writing of the
confirmed content is shared with the confirmation of a draft (API-33, app/services/drafts.py)."""

import datetime
import uuid
from collections.abc import Mapping, Sequence
from typing import Any

from sqlalchemy import select, tuple_, update
from sqlalchemy.orm import Session

from app.api.errors import ApiError
from app.models import (
    ExcludedCandidate,
    Item,
    Meeting,
    MeetingParticipant,
    MeetingSession,
    SessionParticipant,
    User,
)
from app.schemas.sessions import CandidateIn, ConfirmSession

# 05 API-20: an excluded candidate's excludedAt must be before now + 5 minutes (clock skew).
EXCLUDED_AT_LEEWAY = datetime.timedelta(minutes=5)


def candidate_error(n: int, field: str, rule: str) -> dict[str, Any]:
    return {"field": f"candidates[{n}].{field}", "rule": rule, "index": n}


def candidate_errors(
    candidates: Sequence[CandidateIn], members: Mapping[uuid.UUID, bool], now: datetime.datetime
) -> list[dict[str, Any]]:
    """05 API-20 step 5 for the candidates. `members` maps each participant of the meeting (T-06)
    to whether they are active. Returns every error of every candidate, in order."""
    errors = []
    for n, c in enumerate(candidates):
        if c.excluded_at is not None:
            # An excluded candidate is only recorded (T-11); its other fields do not matter.
            if c.excluded_at >= now + EXCLUDED_AT_LEEWAY:
                errors.append(candidate_error(n, "excludedAt", "range"))
            continue
        if not c.content:
            errors.append(candidate_error(n, "content", "required"))  # R-11-4
        if c.kind == "todo":
            if c.assignee_id is None:
                errors.append(candidate_error(n, "assigneeId", "required"))  # R-11-3, R-11-5
            elif c.assignee_id not in members:
                errors.append(candidate_error(n, "assigneeId", "not_participant"))  # R-10-7
            elif not members[c.assignee_id]:
                errors.append(candidate_error(n, "assigneeId", "inactive_user"))
        else:
            if c.assignee_id is not None:
                errors.append(candidate_error(n, "assigneeId", "not_applicable"))
            if c.due_on is not None:
                errors.append(candidate_error(n, "dueOn", "not_applicable"))
        # R-11-6: an AI estimate left unconfirmed blocks the confirmation.
        if c.ai_assignee_unconfirmed:
            errors.append(candidate_error(n, "aiAssigneeUnconfirmed", "ai_estimate_unconfirmed"))
        if c.ai_due_unconfirmed:
            errors.append(candidate_error(n, "aiDueUnconfirmed", "ai_estimate_unconfirmed"))
    return errors


def members(session: Session, meeting_id: uuid.UUID) -> dict[uuid.UUID, bool]:
    rows = session.execute(
        select(User.id, User.is_active)
        .join(MeetingParticipant, MeetingParticipant.user_id == User.id)
        .where(MeetingParticipant.meeting_id == meeting_id)
    )
    return {user_id: active for user_id, active in rows}


def carry_over(session: Session, confirmed: MeetingSession) -> None:
    """05 API-20 step 7 (04 T-10 持ち越しの加算): every open ToDo of the same meeting whose origin
    session comes before the confirmed one in (held_on, created_at, id) order gains one. The
    items' updated_by / updated_at stay: this is not a user's edit."""
    earlier = select(MeetingSession.id).where(
        MeetingSession.meeting_id == confirmed.meeting_id,
        tuple_(MeetingSession.held_on, MeetingSession.created_at, MeetingSession.id)
        < tuple_(confirmed.held_on, confirmed.created_at, confirmed.id),
    )
    session.execute(
        update(Item)
        .where(
            Item.meeting_id == confirmed.meeting_id,
            Item.kind == "todo",
            Item.progress != "done",
            Item.session_id.in_(earlier),
        )
        .values(carryover_count=Item.carryover_count + 1)
        .execution_options(synchronize_session=False)
    )


def confirm_session(
    session: Session,
    user: User,
    meeting_id: uuid.UUID,
    body: ConfirmSession,
    now: datetime.datetime,
) -> uuid.UUID:
    """05 API-20 steps 2–10. The caller has checked that the user takes part (step 1)."""
    # Step 2: one confirmation at a time per meeting, so the carry-over counts each one once.
    meeting = session.scalars(
        select(Meeting)
        .where(Meeting.id == meeting_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one()
    if meeting.ended_at is not None:
        raise ApiError(409, "E-MEETING-ENDED", "the meeting has ended")  # R-06-6
    if session.get(MeetingSession, body.session_id) is not None:
        details = [{"field": "sessionId", "rule": "exists"}]
        raise ApiError(409, "E-ALREADY-CREATED", "the session already exists", details)

    members_by_id = members(session, meeting_id)
    errors: list[dict[str, Any]] = []
    if any(i not in members_by_id for i in body.participant_ids):
        errors.append({"field": "participantIds", "rule": "not_participant"})  # R-06-2
    errors += candidate_errors(body.candidates, members_by_id, now)
    if errors:
        raise ApiError(400, "E-VALIDATION", "request validation failed", errors)

    # Step 6 (R-11-2)
    confirmed = MeetingSession(
        id=body.session_id,
        meeting_id=meeting_id,
        held_on=body.held_on,
        status="confirmed",
        raw_text=body.raw_text,
        created_by=user.id,
        created_at=now,
        updated_by=user.id,
        updated_at=now,
        confirmed_by=user.id,
        confirmed_at=now,
    )
    session.add(confirmed)
    session.flush()
    session.add_all(
        SessionParticipant(session_id=confirmed.id, user_id=i, created_at=now)
        for i in body.participant_ids
    )
    # Steps 7–9; the excluded candidates are the user's (step 9).
    exclusions = [(user.id, c.excluded_at) for c in body.candidates]
    write_confirmation(session, confirmed, body.candidates, exclusions, user, now)
    session.commit()  # Step 10
    return confirmed.id


def write_confirmation(
    session: Session,
    confirmed: MeetingSession,
    candidates: Sequence[CandidateIn],
    exclusions: Sequence[tuple[uuid.UUID | None, datetime.datetime | None]],
    user: User,
    now: datetime.datetime,
) -> None:
    """05 API-20 steps 7–9, shared with API-33 step 7: the carry-over, then the kept candidates to
    T-10 and the excluded ones to T-11, with who excluded each and when (`exclusions`, one per
    candidate). The caller commits."""
    # Step 7, before the new items exist: they start at 0 (R-26-1).
    carry_over(session, confirmed)
    # Steps 8 and 9
    kept = [c for c in candidates if c.excluded_at is None]
    session.add_all(_item(c, position, confirmed, user, now) for position, c in enumerate(kept))
    session.add_all(
        ExcludedCandidate(
            session_id=confirmed.id,
            kind=c.kind,
            content=c.content,
            excluded_by=excluded_by,
            excluded_at=excluded_at,
            created_at=now,
        )
        for c, (excluded_by, excluded_at) in zip(candidates, exclusions, strict=True)
        if c.excluded_at is not None
    )


def _item(
    c: CandidateIn, position: int, confirmed: MeetingSession, user: User, now: datetime.datetime
) -> Item:
    todo, open_item = c.kind == "todo", c.kind == "open"
    return Item(
        meeting_id=confirmed.meeting_id,
        session_id=confirmed.id,
        kind=c.kind,
        content=c.content,
        assignee_id=c.assignee_id if todo else None,
        due_on=c.due_on if todo else None,
        progress="todo" if todo else None,  # F-11: a confirmed ToDo starts 未着手
        resolved=False if open_item else None,
        carryover_count=0,
        position=position,
        created_at=now,
        updated_by=user.id,
        updated_at=now,
    )
