"""Build the GitHub Pages site from the same records as the local preview."""
from shutil import copyfile

from preview import ASSETS, DOWNLOADS, HERE, archive, case_data, catalog, questions


def build(output):
    for name in ASSETS:
        target = output / name
        target.parent.mkdir(parents=True, exist_ok=True)
        copyfile(HERE / name, target)

    (output / 'catalog.json').write_bytes(catalog)
    (output / 'case').mkdir(exist_ok=True)
    for key in questions:
        (output / 'case' / f'{key}.json').write_bytes(case_data(key))

    (output / 'download').mkdir(exist_ok=True)
    for group in DOWNLOADS:
        (output / 'download' / f'BridgeQA-ZH-{group}.zip').write_bytes(archive(group))


if __name__ == '__main__':
    build(HERE / 'dist')
