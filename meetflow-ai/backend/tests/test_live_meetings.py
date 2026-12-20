import pytest
from backend.app.live_meetings import meeting_platform, create_bot
from unittest.mock import patch


@pytest.mark.parametrize('url,platform', [
    ('https://meet.google.com/abc-defg-hij', 'Google Meet'),
    ('https://us02web.zoom.us/j/123456789', 'Zoom'),
    ('https://teams.microsoft.com/l/meetup-join/abc', 'Microsoft Teams'),
    ('https://meet.google.com.evil.example/abc', None),
    ('http://meet.google.com/abc', None),
])
def test_platform(url, platform):
    assert meeting_platform(url) == platform


def test_bot_requests_audio_only():
    with patch('backend.app.live_meetings.recall_request', return_value={'id':'12345678-1234-1234-1234-123456789abc'}) as request:
        assert create_bot('https://meet.google.com/abc-defg-hij') == '12345678-1234-1234-1234-123456789abc'
        assert request.call_args.kwargs['json']['recording_config'] == {'audio_mixed_mp3': {}}
