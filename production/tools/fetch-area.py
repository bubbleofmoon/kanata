"""Retrieve the three named, publicly licensed source inputs into an ignored cache.

Use only on a production workstation. Runtime pages never need network access.
"""
from __future__ import annotations
import argparse
import hashlib
import io
import json
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile
from datetime import datetime, timezone

PROJECT = Path(__file__).resolve().parents[1]
DEFAULT = PROJECT / '.scratch' / 'raw'
OSM = 'https://api.openstreetmap.org/api/0.6/way/165632713/full.json'
ORTHO = 'https://kanagawa-pointcloud.s3.ap-northeast-1.amazonaws.com/2021/01/LP/Ortho/TIFF/09/MD/52/09MD5232.zip'
AGENT = 'Kanata/1.0 (https://github.com/bubbleofmoon/kanata)'


def request(url, byte_range=None):
    if not url.startswith(('https://api.openstreetmap.org/', 'https://assets.cms.plateau.reearth.io/',
                           'https://kanagawa-pointcloud.s3.ap-northeast-1.amazonaws.com/')):
        raise ValueError('Unexpected data provider')
    headers = {'User-Agent': AGENT, 'Accept-Encoding': 'identity'}
    if byte_range:
        headers['Range'] = 'bytes=%d-%d' % byte_range
    return urlopen(Request(url, headers=headers), timeout=90)


class RemoteArea(io.RawIOBase):
    """Let ZipFile read a single GML tile with HTTP range requests."""
    def __init__(self, url):
        self.url = url
        self.offset = self.start = 0
        self.block = b''
        with request(url, (0, 31)) as f:
            if f.status != 206:
                raise OSError('Supply the PLATEAU ZIP locally if ranges are unavailable.')
            self.length = int(f.headers['Content-Range'].split('/')[-1])

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.offset

    def seek(self, position, whence=0):
        self.offset = [0, self.offset, self.length][whence] + position
        return self.offset

    def read(self, n=-1):
        n = self.length - self.offset if n < 0 else min(self.length - self.offset, n)
        if n <= 0:
            return b''
        if not (self.start <= self.offset and self.offset+n <= self.start+len(self.block)):
            self.start = self.offset
            end = min(self.length, self.start + max(32768, n))
            if end - self.start > 100 * 1024**2:
                raise ValueError('Unexpectedly large GML entry')
            with request(self.url, (self.start, end - 1)) as f:
                if f.headers.get('Content-Range') != f'bytes {self.start}-{end-1}/{self.length}':
                    raise OSError('Wrong range returned for PLATEAU archive')
                self.block = f.read(end - self.start)
        self.offset += n
        return self.block[self.offset - self.start - n:self.offset - self.start]


def fetch(directory, ortho=False):
    sources = json.loads((PROJECT / 'inputs/source-manifest.json').read_text('utf8'))['rawSources']
    sources[0]['sourceUrl'] = OSM
    if ortho:
        sources.append({'sourceUrl': ORTHO, 'expectedFile': 'ortho-09MD5232.zip', 'expectedSha256': None})
    directory.mkdir(parents=True, exist_ok=True)
    receipts = []
    for item in sources:
        name = item['expectedFile']
        if name != Path(name).name:
            raise ValueError(name)
        url = item['sourceUrl']
        path = directory / name
        if path.exists():
            data = path.read_bytes()
        elif name.endswith('.gml'):
            with ZipFile(RemoteArea(url)) as archive:
                matches = [n for n in archive.namelist() if n.endswith('/udx/bldg/' + name) or n == 'udx/bldg/' + name]
                if len(matches) != 1:
                    raise ValueError('Missing or ambiguous PLATEAU tile')
                data = archive.read(matches[0])
        else:
            with request(url) as f:
                data = f.read(64 * 1024**2)
            if name.endswith('.json'):
                if not any(it['type'] == 'way' and it['id'] == 165632713 for it in json.loads(data)['elements']):
                    raise ValueError('Unexpected OSM data')
            else:
                with ZipFile(io.BytesIO(data)) as archive:
                    if archive.testzip() is not None:
                        raise ValueError('Invalid ZIP')
        digest = hashlib.sha256(data).hexdigest()
        if item.get('expectedSha256') and item['expectedSha256'] != digest:
            raise ValueError(f'{name} differs from recorded snapshot: {digest}')
        if not path.exists():
            path.write_bytes(data)
        print(name, len(data), digest, flush=True)
        receipts.append(dict(file=name, source=url, size=len(data), sha256=digest))
    receipt = dict(verifiedAt=datetime.now(timezone.utc).isoformat(), files=receipts)
    (directory/'source-receipt.json').write_text(json.dumps(receipt, indent=2)+'\n', 'utf8')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--cache', type=Path, default=DEFAULT)
    p.add_argument('--ortho', action='store_true', help='Also download one Kanagawa ortho tile for C09')
    args = p.parse_args()
    fetch(args.cache, args.ortho)
