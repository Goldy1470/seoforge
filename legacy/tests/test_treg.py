import json
import httpx
import pytest
from seoforge import treg


def client(monkeypatch, payload, status=200):
    requests=[]
    transport=httpx.MockTransport(lambda request: requests.append(request) or httpx.Response(status,json=payload,headers={'X-Treg-Cost-Micro':'150','X-Treg-Call-Id':'receipt-1'}))
    real=httpx.Client
    monkeypatch.setenv('TREG_TOKEN','private-test-token')
    monkeypatch.setenv('TREG_ORG','test-team')
    monkeypatch.setattr(treg.httpx,'Client',lambda **kw: real(transport=transport,**kw))
    return requests


def test_serp_cap_receipt_and_exports(monkeypatch):
    requests=client(monkeypatch,{'output':{'results':[{'title':'Example','url':'https://example.com'}]}})
    report=treg.research('SEO')
    headers=requests[0].headers
    assert headers['X-Treg-Route-Max-Cost']=='0.02'
    assert headers['X-Treg-Org']=='test-team'
    assert headers['Idempotency-Key']==report['request_id']
    assert 'customer=owner' in headers['X-Treg-Meta']
    assert report['charged_micro']==150
    assert report['call_id']=='receipt-1'
    assert 'private-test-token' not in json.dumps(report)
    from pathlib import Path
    assert Path(report['exports']['csv']).exists()


@pytest.mark.parametrize('payload,status', [({'error':'private upstream error'},402),({'output':[]},200),({'output':{'results':[]}},202)])
def test_errors_not_exported_as_success(monkeypatch,payload,status):
    client(monkeypatch,payload,status)
    with pytest.raises(RuntimeError):
        treg.research('SEO')


def test_ai_provider_failure_is_not_empty_success(monkeypatch):
    client(monkeypatch,{'status_code':20000,'tasks':[{'status_code':40100}]})
    with pytest.raises(ValueError):
        treg.research('SEO',ai_volume=True)


def test_customer_calls_require_site_binding(monkeypatch):
    monkeypatch.setattr(treg.tenancy,'current',lambda: object())
    with pytest.raises(ValueError,match='Site-bound'):
        treg.research('SEO')
