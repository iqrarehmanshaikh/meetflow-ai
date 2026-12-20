"""Checkpointed meeting processing with real stage transitions."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import TypedDict
import hashlib, logging, subprocess, wave
import imageio_ffmpeg
from langgraph.graph import StateGraph, START, END
from sqlalchemy import select, update
from .database import SessionLocal
from .config import settings
from .models import (Job, Meeting, Recording, Transcript, Segment, Summary, Decision, UserSettings,
                     ActionItem, Task, Participant, Notification)
from . import ai, llm_providers

log = logging.getLogger(__name__)
executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="meeting")
live_executor = ThreadPoolExecutor(max_workers=8, thread_name_prefix="live-meeting")
STAGES = ["Audio processing", "Transcription", "Speaker identification", "Meeting analysis",
          "Summary generation", "Decision extraction", "Action item extraction", "Task creation", "Report generation"]

def initial_stages():
    return {s: "pending" for s in STAGES}

def stage(job_id, name, status):
    with SessionLocal() as db:
        job = db.get(Job, job_id)
        if not job: raise ValueError("Meeting was deleted.")
        job.stages = {**job.stages, name: status}
        db.commit()

def checkpoint(job_id, values):
    with SessionLocal() as db:
        job = db.get(Job, job_id)
        if not job: raise ValueError("Meeting was deleted.")
        job.checkpoint = {**job.checkpoint, **values}
        db.commit()

def load_data(job_id):
    with SessionLocal() as db:
        job = db.get(Job, job_id)
        if not job: raise ValueError("Meeting was deleted.")
        meeting = db.get(Meeting, job.meeting_id)
        rec = db.scalar(select(Recording).where(Recording.meeting_id == meeting.id))
        return job, meeting, rec

def execute_stage(job_id, name, fn):
    job, _, _ = load_data(job_id)
    if job.stages.get(name) in ("complete", "skipped"):
        return
    stage(job_id, name, "active")
    try:
        status = fn()
        stage(job_id, name, status or "complete")
    except Exception:
        stage(job_id, name, "failed")
        raise

class State(TypedDict):
    job_id: int

def audio_node(state):
    jid = state["job_id"]
    def work():
        _, _, rec = load_data(jid)
        source = Path(rec.path)
        dest = source.with_suffix(".normalized.wav")
        command = [imageio_ffmpeg.get_ffmpeg_exe(), "-nostdin", "-v", "error", "-y", "-i", str(source),
                   "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(dest)]
        result = subprocess.run(command, capture_output=True, timeout=1800)
        if result.returncode or not dest.exists():
            raise ValueError("The audio could not be decoded. Upload a valid recording.")
        with wave.open(str(dest)) as f:
            duration = f.getnframes() / f.getframerate()
        if duration <= 0: raise ValueError("The recording is empty.")
        with SessionLocal() as db:
            db.get(Recording, rec.id).duration = duration
            db.commit()
    execute_stage(jid, STAGES[0], work)
    return state

def transcript_node(state):
    jid = state["job_id"]
    def work():
        _, meeting, rec = load_data(jid)
        lang, segments = ai.transcribe(Path(rec.path).with_suffix(".normalized.wav"), meeting.language,
                                       lambda progress: checkpoint(jid, {"transcription_progress": progress}))
        with SessionLocal() as db:
            existing = db.scalar(select(Transcript).where(Transcript.meeting_id == meeting.id))
            if existing: db.delete(existing); db.flush()
            transcript = Transcript(meeting_id=meeting.id, language=lang, speaker_mode="unavailable")
            db.add(transcript); db.flush()
            db.add_all([Segment(transcript_id=transcript.id, **s) for s in segments])
            db.commit()
    execute_stage(jid, STAGES[1], work)
    return state

def speaker_node(state):
    jid = state["job_id"]
    def work():
        if not settings.diarization_enabled:
            return "skipped"
        from pyannote.audio import Pipeline
        if not settings.hf_token: raise ValueError("Speaker identification requires HF_TOKEN.")
        _, meeting, rec = load_data(jid)
        pipeline = Pipeline.from_pretrained("pyannote/speaker-diarization-3.1", use_auth_token=settings.hf_token)
        output = pipeline(str(Path(rec.path).with_suffix(".normalized.wav")))
        diar = getattr(output, "speaker_diarization", output)
        turns = [(turn.start, turn.end, label) for turn, _, label in diar.itertracks(yield_label=True)]
        with SessionLocal() as db:
            tr = db.scalar(select(Transcript).where(Transcript.meeting_id == meeting.id))
            tr.speaker_mode = "automatic"
            for seg in db.scalars(select(Segment).where(Segment.transcript_id == tr.id)):
                overlap = [(max(0, min(seg.end, end) - max(seg.start, start)), label) for start,end,label in turns]
                if overlap and max(overlap)[0] > 0: seg.speaker = max(overlap)[1]
            db.commit()
    execute_stage(jid, STAGES[2], work)
    return state

def analysis_node(state):
    jid = state["job_id"]
    def work():
        _, meeting, _ = load_data(jid)
        with SessionLocal() as db:
            tr = db.scalar(select(Transcript).where(Transcript.meeting_id == meeting.id))
            segments = [{"start": s.start, "text": s.text} for s in db.scalars(
                select(Segment).where(Segment.transcript_id == tr.id).order_by(Segment.start))]
            people = list(db.scalars(select(Participant.name).where(Participant.meeting_id == meeting.id)))
            prefs = db.get(UserSettings, meeting.user_id)
            style = (prefs.preferences if prefs else {}).get('summary_style', 'standard')
        llm_providers.reset_used_providers()
        result = ai.analyze(segments, people, meeting.created_at.date().isoformat(), style)
        checkpoint(jid, {"analysis": result.model_dump(mode="json"), "providers": llm_providers.used_providers()})
    execute_stage(jid, STAGES[3], work)
    return state

def persist_node(state):
    jid = state["job_id"]
    job, meeting, _ = load_data(jid)
    result = ai.AnalysisResult.model_validate(job.checkpoint["analysis"])
    def summary():
        with SessionLocal() as db:
            old = db.scalar(select(Summary).where(Summary.meeting_id == meeting.id))
            values = {k: getattr(result,k) for k in ("executive","detailed","topics","points","risks","followups")}
            if old:
                for k,v in values.items(): setattr(old,k,v)
            else: db.add(Summary(meeting_id=meeting.id, **values))
            db.commit()
    def decisions():
        with SessionLocal() as db:
            from sqlalchemy import delete
            db.execute(delete(Decision).where(Decision.meeting_id == meeting.id))
            db.add_all([Decision(meeting_id=meeting.id, **d.model_dump()) for d in result.decisions])
            db.commit()
    def actions():
        with SessionLocal() as db:
            from sqlalchemy import delete
            db.execute(delete(ActionItem).where(ActionItem.meeting_id == meeting.id))
            db.add_all([ActionItem(meeting_id=meeting.id, data=a.model_dump(mode="json")) for a in result.actions])
            db.commit()
    def tasks():
        with SessionLocal() as db:
            for action in result.actions:
                fingerprint = hashlib.sha256(ai.normalized(action.title).encode()).hexdigest()
                exists = db.scalar(select(Task).where(Task.meeting_id == meeting.id, Task.fingerprint == fingerprint))
                if not exists:
                    db.add(Task(user_id=meeting.user_id, meeting_id=meeting.id, title=action.title[:200],
                        description=action.description, assignee=action.assignee or "Unassigned",
                        deadline=action.deadline, priority=action.priority, needs_review=action.needs_review,
                        fingerprint=fingerprint))
            db.commit()
    def report():
        with SessionLocal() as db:
            prefs = db.get(UserSettings, meeting.user_id)
            if not prefs or prefs.preferences.get("notifications", True):
                db.add(Notification(user_id=meeting.user_id, message=f"Report ready: {meeting.title}"))
            db.commit()
    for name, fn in zip(STAGES[4:], [summary, decisions, actions, tasks, report]):
        execute_stage(jid, name, fn)
    return state

def build_graph():
    graph = StateGraph(State)
    for name, fn in [("audio",audio_node),("transcript",transcript_node),("speakers",speaker_node),
                     ("analysis",analysis_node),("persist",persist_node)]:
        graph.add_node(name,fn)
    graph.add_edge(START,"audio")
    for a,b in zip(["audio","transcript","speakers","analysis"],["transcript","speakers","analysis","persist"]):
        graph.add_edge(a,b)
    graph.add_edge("persist",END)
    return graph.compile()

graph = build_graph()

def run(job_id):
    with SessionLocal() as db:
        claimed = db.execute(update(Job).where(Job.id == job_id, Job.status == "queued").values(status="running"))
        db.commit()
        if not claimed.rowcount: return
    try:
        from .live_meetings import prepare_live_recording
        prepare_live_recording(job_id)
        graph.invoke({"job_id": job_id})
        with SessionLocal() as db:
            job = db.get(Job, job_id)
            if job:
                job.status = "complete"; job.error = None
                rec = db.scalar(select(Recording).where(Recording.meeting_id == job.meeting_id))
                meeting = db.get(Meeting, job.meeting_id)
                prefs = db.get(UserSettings, meeting.user_id)
                keep = (prefs.preferences if prefs else {}).get("keep_audio", True)
                original = Path(rec.path) if rec and rec.path else None
                if rec and not keep: rec.path = ""
                db.commit()
                if original:
                    try:
                        original.with_suffix(".normalized.wav").unlink(missing_ok=True)
                        if not keep: original.unlink(missing_ok=True)
                    except OSError:
                        log.exception("Could not remove processed audio for job %s", job_id)
    except Exception as exc:
        log.exception("Meeting processing failed for job %s", job_id)
        with SessionLocal() as db:
            job = db.get(Job, job_id)
            if job:
                job.status = "failed"
                job.stages = {k: ("failed" if v == "active" else v) for k,v in job.stages.items()}
                job.error = str(exc)[:400] if isinstance(exc, ValueError) else "Processing failed. Check server logs and retry."
                db.commit()

def enqueue(job_id):
    with SessionLocal() as db:
        job = db.get(Job, job_id)
        live = bool(job and (job.checkpoint or {}).get("live_bot_id"))
    (live_executor if live else executor).submit(run, job_id)
