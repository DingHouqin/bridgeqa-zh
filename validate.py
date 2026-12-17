"""Validate the BridgeQA-ZH dataset, experimental links and per-run results."""
from collections import Counter

from jsonschema import Draft202012Validator

from bridgeqa import ROOT, BANK, by_id, load, lines, make_input, summarize


def require(condition, label):
    if not condition:
        raise ValueError(label)


def check_schema():
    schema = load(ROOT / 'schema.json')
    Draft202012Validator.check_schema(schema)
    base = Draft202012Validator(schema)
    validators = {name: base.evolve(schema=spec) for name, spec in schema['$defs'].items()}
    for folder in (BANK, ROOT / 'runs'):
        for path in folder.rglob('*.json*'):
            if path.suffix not in ('.json', '.jsonl'):
                continue
            kind = path.stem.removesuffix('s') if path.suffix == '.jsonl' else path.stem
            rows = lines(path) if path.suffix == '.jsonl' else [load(path)]
            for i, row in enumerate(rows, 1):
                err = next(validators[kind].iter_errors(row), None)
                if err:
                    raise ValueError(f'{path.name}:{i} {err.json_path} {err.message[:160]}')
    return validators['input']


def check_bank(questions, refs, materials, tax, validate_input):
    designs = by_id(BANK / 'designs.jsonl')
    experiments = by_id(BANK / 'experiments.jsonl', 'experiment_id')
    passages = by_id(BANK / 'passages.jsonl', 'passage_id')
    groups = {g['id']: g['base_case_ids'] for g in tax['groups']}
    require(questions.keys() == designs.keys() == refs.keys(), 'Case IDs')
    require({m['passage_id'] for m in materials.values()} == passages.keys(), 'Passages')
    bases = [k for group in groups.values() for k in group]
    require(Counter(bases) == Counter(k for k, q in questions.items() if q['role'] == 'mother'),
            'Mother questions')
    used = set()
    for k, q in questions.items():
        ref, design = refs[k], designs[k]
        require(experiments[design['experiment_id']]['area_id'] == q['area_id'], k)
        require(q['base_case_id'] in groups[q['group_id']], k)
        seen = set()
        ancestor = k
        while ancestor is not None:
            require(ancestor not in seen, k)
            seen.add(ancestor)
            last = ancestor
            ancestor = questions[ancestor]['parent_case_id']
        require(last == q['base_case_id'], k)
        visible = make_input(q, materials)
        validate_input.validate(visible)
        texts = {m['id']: m['text'] for m in visible['materials']}
        require(len(texts) == len(q['materials']), k)
        used.update(m['text_id'] for m in q['materials'])
        for step in ref['proof'] + ref.get('facts', []):
            require(set(step['material_ids']) <= texts.keys(), k)
            for ev in step.get('evidence', []):
                require(ev['quote'] in texts[ev['material_id']], k)
        for ev in ref.get('evidence', []):
            require(ev['quote'] in texts[ev['material_id']], k)
        for part in design.get('insertions', []):
            require(all(0 <= a < b <= len(texts[part['material_id']]) for a, b in part['spans']), k)
        for edit in design.get('changes', []):
            require(edit['after'] in texts[edit['material_id']], k)
    require(used == materials.keys(), 'Material coverage')
    for pair in lines(BANK / 'pairs.jsonl'):
        a, b = pair['left_case_id'], pair['right_case_id']
        require(a != b and questions[a]['base_case_id'] == questions[b]['base_case_id'], (a, b))
        if pair['scope'] == 'endpoint':
            require(questions[b]['parent_case_id'] == a and
                    designs[a]['condition'] == designs[b]['condition'], (a, b))


def check_run(folder, questions, refs, materials, tax):
    config = load(folder / 'run.json')
    responses = by_id(folder / 'responses.jsonl')
    scores = by_id(folder / 'scores.jsonl')
    require(config['run_id'] == folder.name, folder)
    require(responses and responses.keys() == scores.keys() <= questions.keys(), folder)
    for k, result in scores.items():
        r, ref = responses[k], refs[k]
        require(r['run_id'] == result['run_id'] == folder.name, k)
        require(ref['answer_status'] in result['accepted_statuses'], k)
        parsed = r['parsed']
        if parsed is None:
            require(r['finish_reason'] == 'length' and result['decision'] == '截断未交', k)
            continue
        texts = {m['material_id']: materials[m['text_id']]['text'] for m in questions[k]['materials']}
        for ev, loc in zip(parsed['evidence'], result['citations'], strict=True):
            require(ev['material_id'] == loc['material_id'], k)
            for start, stop in loc['spans']:
                text = texts[ev['material_id']]
                require(0 <= start < stop <= len(text), k)
                if loc['match'] == 'exact':
                    require(text[start:stop] == ev['quote'], k)
        if ref['disputed']:
            require(result['decision'] == '参考争议', k)
            continue
        require(result['decision'] == '已判', k)
        require(result['status_ok'] == (parsed['status'] in result['accepted_statuses']), k)
        locations = result['citations']
        require(result['located'] == (bool(locations) and all(x['spans'] for x in locations)), k)
        require(result['strict'] == all(result[field] for field in config['scoring']['criteria']), k)
    stats = summarize(folder.name, questions, scores, tax['areas'])
    require(stats == load(folder / 'summary.json'), 'Summary differs from scores')
    print(folder.name, stats['overall'])


def main():
    validate_input = check_schema()
    questions = by_id(BANK / 'questions.jsonl')
    refs = by_id(BANK / 'references.jsonl')
    materials = by_id(BANK / 'materials.jsonl', 'text_id')
    tax = load(BANK / 'taxonomy.json')
    check_bank(questions, refs, materials, tax, validate_input)
    print(len(questions), 'questions,', len(materials), 'materials')
    for path in (ROOT / 'runs').glob('*/run.json'):
        check_run(path.parent, questions, refs, materials, tax)


if __name__ == '__main__':
    main()
