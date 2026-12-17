"""Run the BridgeQA-ZH explorer locally with python -B explorer/preview.py."""
import json
from difflib import SequenceMatcher
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parent))
from bridgeqa import BANK, PROTOCOL, ROOT, by_id, lines, load, make_input

ASSETS = {'index.html': 'text/html; charset=utf-8',
          'assets/garden.png': 'image/png', 'assets/chapters.png': 'image/png',
          'assets/bridge.svg': 'image/svg+xml',
          **{f'scripts/{n}.js': 'text/javascript' for n in
             ('shared', 'library', 'reader', 'results', 'analysis', 'app')},
          **{f'styles/{n}.css': 'text/css' for n in ('base', 'pages', 'mobile', 'analysis')}}
RUNS = ('Qwen3.5-4B', 'DeepSeek-V4.1-Flash-1017', 'DeepSeek-V4.1-Flash-1214')
FOLDERS = [ROOT / 'runs' / name.lower() for name in RUNS]
DOWNLOADS = {
    'questions': [BANK / f for f in ('questions.jsonl', 'materials.jsonl', 'protocol.json')],
    'design': [BANK / f for f in ('references.jsonl', 'designs.jsonl', 'experiments.jsonl',
                                   'pairs.jsonl', 'taxonomy.json', 'passages.jsonl')],
    'runs': [folder / f for folder in FOLDERS
             for f in ('run.json', 'responses.jsonl', 'scores.jsonl', 'summary.json')],
}
questions = by_id(BANK / 'questions.jsonl')
materials = by_id(BANK / 'materials.jsonl', 'text_id')
references = by_id(BANK / 'references.jsonl')
designs = by_id(BANK / 'designs.jsonl')
scores = [by_id(folder / 'scores.jsonl') for folder in FOLDERS]
responses = [by_id(folder / 'responses.jsonl') for folder in FOLDERS]


def encode(value):
    return json.dumps(value, separators=(',', ':'), ensure_ascii=False).encode('utf-8')


def brief(i, key):
    score = scores[i][key]
    answer = responses[i][key]['parsed']
    fields = ('answer_ok', 'status_ok', 'support_ok', 'located', 'strict', 'decision', 'category', 'endpoint')
    return {**{k: score[k] for k in fields}, 'status': answer and answer['status'],
            'answer': answer and answer['answer']}


def index_entry(key):
    q = questions[key]
    design = designs[key]
    ref = references[key]
    return dict(id=key, question=q['question'], area=q['area_id'], tasks=q['task_types'],
                theme=q['group_id'], parent=q['parent_case_id'], base=q['base_case_id'],
                direction=q['direction'], experiment=design['experiment_id'],
                group=design['contrast_set_id'], title=design['title'], mechanism=design['mechanism'],
                location=design['location'], condition=design['condition'], form=design['form'],
                changes=design.get('changes', []), status=ref['answer_status'], answer=ref['answer'],
                core=ref['core'], scores=[brief(i, key) if key in run else None
                                          for i, run in enumerate(scores)])


catalog = encode(dict(questions=[index_entry(k) for k in questions],
                      taxonomy=load(BANK / 'taxonomy.json'), protocol=PROTOCOL, runs=RUNS,
                      pairs=list(lines(BANK / 'pairs.jsonl')),
                      experiments=list(lines(BANK / 'experiments.jsonl'))))


def similar_quote(text, quote):
    """Suggest a nearby passage for human review. Never change a citation or its score."""
    # Anchor on the longest shared fragment, then align the surrounding characters.
    anchor = SequenceMatcher(None, quote, text, autojunk=False).find_longest_match()
    if anchor.size < 2:
        return None
    start = max(0, anchor.b - anchor.a - len(quote))
    window = text[start:anchor.b + 2 * len(quote) - anchor.a]
    blocks = SequenceMatcher(None, quote, window, autojunk=False).get_matching_blocks()[:-1]
    first, last = blocks[0], blocks[-1]
    a = max(0, first.b - first.a)
    b = min(len(window), last.b + len(quote) - last.a)
    candidate = window[a:b]
    diff = SequenceMatcher(None, quote, candidate, autojunk=False)
    if diff.ratio() < 0.6:
        return None
    return {'span': [start + a, start + b], 'text': candidate, 'diff': diff.get_opcodes()}


def suggestions(response, score, texts):
    if not response or not response['parsed']:
        return {}
    result = {}
    for i, (entry, cite) in enumerate(zip(response['parsed']['evidence'], score['citations'])):
        if cite['match'] != 'not_found' or not isinstance(entry, dict):
            continue
        text = texts.get(cite['material_id'])
        if text and isinstance(entry.get('quote'), str):
            match = similar_quote(text, entry['quote'])
            if match:
                result[i] = match
    return result


def case_data(key):
    assigned = make_input(questions[key], materials)['materials']
    texts = {m['id']: m['text'] for m in assigned}
    replies = [r.get(key) for r in responses]
    grades = [s.get(key) for s in scores]
    return encode(dict(materials=assigned, reference=references[key],
                       responses=replies, scores=grades,
                       suggestions=[suggestions(r, s, texts) for r, s in zip(replies, grades)]))


def archive(group):
    output = BytesIO()
    with ZipFile(output, 'w', ZIP_DEFLATED, compresslevel=2) as z:
        for file in DOWNLOADS[group]:
            z.write(file, file.relative_to(ROOT).as_posix())
    return output.getvalue()


class Preview(BaseHTTPRequestHandler):
    def do_GET(self):
        url = self.path.partition('?')[0]
        name = 'index.html' if url == '/' else url.removeprefix('/')
        key = url.removeprefix('/case/').removesuffix('.json')
        group = url.removeprefix('/download/BridgeQA-ZH-').removesuffix('.zip')
        mime = 'application/json; charset=utf-8'
        if name in ASSETS:
            body, mime = (HERE / name).read_bytes(), ASSETS[name]
        elif url == '/catalog.json':
            body = catalog
        elif key in questions and url == f'/case/{key}.json':
            body = case_data(key)
        elif group in DOWNLOADS and url == f'/download/BridgeQA-ZH-{group}.zip':
            body, mime = archive(group), 'application/zip'
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        if mime == 'application/zip':
            self.send_header('Content-Disposition', f'attachment; filename="BridgeQA-ZH-{group}.zip"')
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 8765), Preview) as server:
        print('BridgeQA-ZH   http://127.0.0.1:8765/', flush=True)
        server.serve_forever()
