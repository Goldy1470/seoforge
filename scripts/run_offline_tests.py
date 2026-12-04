"""Run repository tests with real HTTP transports disabled."""
import os
import sys
from pathlib import Path

for key in ('DATAFORSEO_LOGIN', 'DATAFORSEO_PASSWORD', 'OPENAI_API_KEY',
            'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'SLACK_WEBHOOK_URL',
            'OPENSEO_API_KEY', 'SERPDEV_API_KEY', 'SEOFORGE_SERP_TRACKER_API_KEY',
            'SEOFORGE_SMTP_HOST', 'GSC_PROPERTY', 'TREG_TOKEN', 'TREG_ORG'):
    os.environ[key] = ''

os.environ['PYTEST_DISABLE_PLUGIN_AUTOLOAD'] = '1'

import httpx
import pytest


def blocked(*args, **kwargs):
    raise httpx.ConnectError('Real HTTP disabled during offline verification')


async def async_blocked(*args, **kwargs):
    raise httpx.ConnectError('Real HTTP disabled during offline verification')


httpx.HTTPTransport.handle_request = blocked
httpx.AsyncHTTPTransport.handle_async_request = async_blocked
root = Path(__file__).resolve().parent.parent
os.chdir(root)
sys.path.insert(0, str(root))
import tempfile


def main():
    # Some existing tests keep directory connections open until process exit.
    # Keep their private temp tree for the OS temp cleaner on Windows.
    temporary = Path(tempfile.mkdtemp(prefix="rankra-offline-"))
    arguments = sys.argv[1:] or ['tests', '-q']
    return pytest.main([*arguments, '--disable-warnings',
                        '--basetemp=' + str(temporary / 'tests'),
                        '-o', 'cache_dir=' + str(temporary / 'cache'),
                        # autoload is disabled above; the pytest-asyncio
                        # plugin module is loaded explicitly so the ini
                        # option asyncio_default_fixture_loop_scope
                        # (pyproject) registers instead of warning as
                        # unknown config
                        '-p', 'pytest_asyncio.plugin'])


if __name__ == '__main__':
    sys.exit(main())
