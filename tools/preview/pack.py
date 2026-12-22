"""Build portable offline archives from explicit manifest entries. No external requests."""
import hashlib
import json
import re
import zipfile
from pathlib import Path

DIST = Path(__file__).resolve().parents[2] / 'dist'


def pack(folder, title, paths):
    root = (DIST / folder).resolve()
    target = DIST / (title + '.zip')
    assert len(paths) == len(set(paths))
    with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as out:
        for name in paths:
            path = (root / name).resolve()
            if root not in path.parents or path.relative_to(root).as_posix() != name:
                raise ValueError(name)
            out.write(path, folder + '/' + name)
    with zipfile.ZipFile(target) as archive:
        assert archive.testzip() is None
        assert len(archive.infolist()) == len(paths)
    print(target.name, len(paths), 'files', target.stat().st_size, 'bytes')


def pack_manifest(folder_name, title):
    folder = DIST / folder_name
    manifest = json.loads((folder / 'manifest.json').read_text('utf-8'))
    names = []
    for item in manifest:
        name = item['name']
        path = (folder / name).resolve()
        if folder.resolve() not in path.parents:
            raise ValueError(name)
        data = path.read_bytes()
        if len(data) != item['bytes'] or hashlib.sha256(data).hexdigest() != item['sha256']:
            raise ValueError('Rebuild first: ' + name)
        names.append(name)
    pack(folder.name, title, names + ['manifest.json'])


def main():
    pack_manifest('彼方-试制', '彼方-离线试玩')
    pack_manifest('彼方-人物风格模板', '彼方-人物风格模板')

    folder = DIST / '彼方-盲评'
    session = re.search(r'"session":"([0-9a-f]{16})"', (folder / '开始评审.html').read_text('utf-8'))[1]
    key = json.loads((DIST / '评审管理' / ('key-' + session + '.json')).read_text('utf-8'))
    allowed = {'LICENSE.txt', 'NOTICE.txt', '开始评审.html'}
    for i in range(1, 5):
        for side in 'LR':
            prefix = f'画面/pair-{i:02d}-{side}'
            allowed.add(prefix + '.webp')
            if i in (2, 4):
                allowed.add(prefix + '.mp4')
    if set(key['files']) != allowed or key['session'] != session:
        raise ValueError('Anonymous packet manifest differs')
    pack(folder.name, '彼方-匿名评审', key['files'])


if __name__ == '__main__':
    main()
