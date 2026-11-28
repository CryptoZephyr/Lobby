#!/usr/bin/env python3
"""Uploads frontend/dist to Vercel through the REST API (files by SHA-1, then one deployment).
The token is injected by the session proxy; locally, set VERCEL_TOKEN. Usage: python3 scripts/deploy-vercel.py"""
import hashlib, json, os, sys, urllib.request
TEAM = os.environ.get('VERCEL_TEAM', 'team_I0JgGbMbG5Q01D1yUiYVqtjb')
NAME = os.environ.get('VERCEL_PROJECT', 'quest-layer')
TOKEN = os.environ.get('VERCEL_TOKEN', 'proxy-injected')
ROOT = os.path.join(os.path.dirname(__file__), '..', 'frontend', 'dist')

def req(method, path, body=None, headers=None):
    r = urllib.request.Request(f'https://api.vercel.com{path}{"&" if "?" in path else "?"}teamId={TEAM}', data=body, method=method,
                               headers={'Authorization': f'Bearer {TOKEN}', **(headers or {})})
    with urllib.request.urlopen(r, timeout=600) as res:
        return json.loads(res.read() or b'{}')

files = []
for d, _, names in os.walk(ROOT):
    for n in names:
        p = os.path.join(d, n); data = open(p, 'rb').read()
        files.append({'file': os.path.relpath(p, ROOT).replace(os.sep, '/'), 'sha': hashlib.sha1(data).hexdigest(), 'size': len(data), 'path': p})
total = sum(f['size'] for f in files)
print(f'{len(files)} files, {total/1e6:.0f} MB', flush=True)
for i, f in enumerate(files, 1):
    for attempt in range(4):
        try:
            req('POST', '/v2/files', open(f['path'], 'rb').read(), {'Content-Type': 'application/octet-stream', 'x-vercel-digest': f['sha'], 'Content-Length': str(f['size'])})
            break
        except Exception as e:
            if attempt == 3: raise
            print(f'retry {f["file"]}: {e}', flush=True)
    if i % 20 == 0 or i == len(files): print(f'uploaded {i}/{len(files)}', flush=True)
dep = req('POST', '/v13/deployments?skipAutoDetectionConfirmation=1', json.dumps({
    'name': NAME, 'target': 'production', 'projectSettings': {'framework': None},
    'files': [{'file': f['file'], 'sha': f['sha'], 'size': f['size']} for f in files]}).encode(), {'Content-Type': 'application/json'})
print('DEPLOYMENT', dep.get('id'), dep.get('url'), dep.get('readyState'), dep.get('alias'))
