"""Optional Recall.ai meeting bot integration. Keys stay on the server."""
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID
import secrets
import time
import httpx
from sqlalchemy import select
from .config import settings
from .database import SessionLocal
from .models import Job, Recording
from .link_import import download_recording


def meeting_platform(url):
    try:
        p = urlsplit(url)
        if p.scheme != 'https' or p.username or p.password or p.port not in (None, 443): return None
    except ValueError:
        return None
    host = (p.hostname or '').lower()
    if host == 'meet.google.com' and p.path.strip('/'): return 'Google Meet'
    if (host == 'zoom.us' or host.endswith('.zoom.us')) and p.path.startswith(('/j/', '/wc/')): return 'Zoom'
    if host in ('teams.microsoft.com', 'teams.live.com') and p.path.strip('/'): return 'Microsoft Teams'
    return None


def recall_request(method, path, **kwargs):
    if not settings.recall_api_key: raise ValueError('Live meeting capture requires RECALL_API_KEY on the server.')
    region = settings.recall_region
    if region not in ('us-east-1', 'us-west-2', 'eu-central-1', 'ap-northeast-1'):
        raise ValueError('Invalid Recall region configuration.')
    try:
        response = httpx.request(method, f'https://{region}.recall.ai/api/v1/{path}',
            headers={'Authorization': 'Token ' + settings.recall_api_key}, timeout=30, **kwargs)
        response.raise_for_status()
        return response.json() if response.content else {}
    except (httpx.HTTPError, ValueError) as exc:
        raise ValueError('The meeting bot service could not complete the request. Check its configuration and meeting access.') from exc


def create_bot(url):
    if not meeting_platform(url): raise ValueError('Use a Google Meet, Zoom or Teams meeting invitation.')
    result = recall_request('POST', 'bot/', json={'meeting_url': url, 'bot_name': 'MeetFlow AI',
        'recording_config': {'audio_mixed_mp3': {}}})
    return str(UUID(result['id']))


def leave_bot(bot_id):
    recall_request('POST', f'bot/{UUID(bot_id)}/leave_call/')


def prepare_live_recording(job_id):
    with SessionLocal() as db:
        job = db.get(Job, job_id)
        bot_id = (job.checkpoint or {}).get('live_bot_id')
        if not bot_id or db.scalar(select(Recording).where(Recording.meeting_id == job.meeting_id)): return
        meeting_id = job.meeting_id
    deadline = time.monotonic() + 4 * 3600
    while time.monotonic() < deadline:
        with SessionLocal() as db:
            job = db.get(Job, job_id)
            if not job or job.status != 'running': raise ValueError('Live capture was stopped.')
        bot = recall_request('GET', f'bot/{UUID(bot_id)}/')
        changes = bot.get('status_changes') or []
        code = changes[-1].get('code', '') if changes else ''
        if code == 'fatal': raise ValueError('The meeting bot could not join or record. Check the meeting permissions and create a new capture.')
        with SessionLocal() as db:
            job = db.get(Job, job_id)
            job.checkpoint = {**job.checkpoint, 'live_status': code or 'joining'}
            db.commit()
        for recording in bot.get('recordings') or []:
            media = (recording.get('media_shortcuts') or {}).get('audio_mixed') or {}
            url = (media.get('data') or {}).get('download_url')
            if (media.get('status') or {}).get('code') == 'done' and url:
                path = settings.storage_dir / (secrets.token_hex(24) + '.mp3')
                try:
                    size, mime = download_recording(url, path, settings.max_audio_mb * 1024 * 1024)
                    with SessionLocal() as db:
                        job = db.get(Job, job_id)
                        if not job or job.status != 'running': raise ValueError('Live capture was stopped.')
                        db.add(Recording(meeting_id=meeting_id, path=str(path.resolve()), mime=mime, size=size))
                        job.checkpoint = {**job.checkpoint, 'live_status': 'downloaded'}
                        db.commit()
                except Exception:
                    path.unlink(missing_ok=True)
                    raise
                return
        if code == 'done' and not bot.get('recordings'):
            raise ValueError('The meeting ended without a recording.')
        time.sleep(15)
    try: leave_bot(bot_id)
    except ValueError: pass
    raise ValueError('Live capture timed out after four hours. Start a new capture if needed.')
