import socket
from unittest.mock import patch
import pytest
from backend.app.link_import import public_target, recording_url


def test_drive_link():
    assert recording_url('https://drive.google.com/file/d/abc_123/view').startswith(
        'https://drive.usercontent.google.com/download?id=abc_123')


@pytest.mark.parametrize('url', ['http://example.com/a', 'https://user:pass@example.com/a', 'https://example.com:8443/a'])
def test_reject_unsafe_urls(url):
    with pytest.raises(ValueError): public_target(url)


def test_reject_private_dns():
    with patch('backend.app.link_import.socket.getaddrinfo', return_value=[(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('127.0.0.1', 443))]):
        with pytest.raises(ValueError, match='Private'): public_target('https://example.com/a')
