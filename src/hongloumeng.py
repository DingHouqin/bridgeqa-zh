"""Validate the single maintained question bank. See ../data/hongloumeng/README.md."""
from pathlib import Path
from collections import Counter
import argparse
import hashlib
import json
import jsonschema


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                    separators=(',', ':')).encode('utf-8')).hexdigest()


def load_rows(path):
    return [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines() if line.strip()]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def historical_input_bindings(row, reference):
    """Validate wording revisions before accepting an older run binding.

    The historical run hash and actual request are never rewritten to make an
    old score look like a test of the current wording.
    """
    current = dict(row)
    accepted = {digest(current)}
    for revision in reversed(reference['annotations'].get('question_revisions', [])):
        require(revision['input_sha256'] == digest(current), 'Broken question revision target')
        fields = revision['previous_fields']
        require(bool(fields) and set(fields).issubset({'question', 'answer_policy'}), 'Invalid wording revision fields')
        require('question' not in fields or isinstance(fields['question'], str), 'Invalid previous question')
        require('answer_policy' not in fields or fields['answer_policy'] is None or isinstance(fields['answer_policy'], str),
                'Invalid previous answer policy')
        current.update(fields)
        require(revision['previous_input_sha256'] == digest(current), 'Broken previous input binding')
        accepted.add(digest(current))
    return accepted


def validate_rows(inputs, references, models, schema):
    for kind, rows in [('input', inputs), ('reference', references), ('model_result', models)]:
        validator = jsonschema.Draft202012Validator(schema['$defs'][kind])
        for row in rows:
            validator.validate(row)
    inputs_by_id = {r['case_id']: r for r in inputs}
    refs = {r['case_id']: r for r in references}
    results = {r['result_id']: r for r in models}
    require(len(inputs_by_id) == len(inputs), 'Duplicate case ID')
    require(len(refs) == len(references) and set(refs) == set(inputs_by_id), 'Reference coverage mismatch')
    require(len(results) == len(models), 'Duplicate model result ID')
    require(len({digest({k:v for k,v in r.items() if k != 'case_id'}) for r in inputs}) == len(inputs),
            'Duplicate full input contract')
    referenced_results = []
    for cid, row in inputs_by_id.items():
        ref = refs[cid]
        material_ids = [m['id'] for m in row['materials']]
        require(len(set(material_ids)) == len(material_ids), f'Duplicate material: {cid}')
        require(ref['question'] == row['question'], f'Question mismatch: {cid}')
        require(ref['input_sha256'] == digest(row), f'Input binding mismatch: {cid}')
        historical_input_bindings(row, ref)
        require([{'id':m['id'], 'text':m['modern']} for m in ref['materials']] == row['materials'],
                f'Material/source projection mismatch: {cid}')
        for step in ref['proof']:
            require(bool(step['claim'].strip()), f'Empty proof claim: {cid}')
            require(set(step['material_ids']).issubset(material_ids), f'Dangling proof material: {cid}')
        parent = ref['family']['parent_case_id']
        require(parent is None or (parent in refs and parent != cid), f'Dangling parent: {cid}')
        if ref['family']['role'] == 'independent_step':
            require(parent is not None, f'Independent step missing parent: {cid}')
        for rid in ref['model_result_refs']:
            require(rid in results and results[rid]['case_id'] == cid, f'Dangling model reference: {cid}')
            referenced_results.append(rid)
    require(Counter(referenced_results) == Counter(results.keys()), 'Orphan or multiply bound model result')
    for m in models:
        require(m['case_id'] in inputs_by_id, 'Model case not found')
        require(m['unified_input_sha256'] in historical_input_bindings(inputs_by_id[m['case_id']], refs[m['case_id']]),
                'Model input binding mismatch')
        if m['status'] == 'completed':
            require(isinstance(m['original_input'], dict), 'Completed answer missing original input')
            require(isinstance(m['original_response'], str) and m['original_response'].strip(),
                    'Completed answer missing raw response')
        if m['status'] == 'technical_missing':
            require(m['original_response'] is None, 'Technical missing slot has an answer')
    return {'input_records':len(inputs), 'reference_records':len(references),
            'materials':sum(len(r['materials']) for r in inputs), 'model_slots':len(models),
            'model_statuses':dict(Counter(m['status'] for m in models)),
            'proof_claims':sum(len(r['proof']) for r in references),
            'parent_links':sum(r['family']['parent_case_id'] is not None for r in references),
            'roles':dict(Counter(r['family']['role'] for r in references))}


def validate_organization(references, directions, taxonomy):
    """Check organization links; see ../data/hongloumeng/classification.md."""
    refs = {r['case_id']: r for r in references}
    bases = {cid for cid, r in refs.items() if r['family']['role'] == 'mother'}
    groups = {}
    membership = {}
    for group in taxonomy['groups']:
        gid = group['id']
        require(gid not in groups and bool(group['base_case_ids']), 'Duplicate or empty group')
        groups[gid] = group
        for cid in group['base_case_ids']:
            require(cid in bases and cid not in membership, f'Invalid group member: {cid}')
            membership[cid] = gid
    require(set(membership) == bases, 'Group coverage mismatch')
    role_operations = {
        'mother': {'base'},
        'variant': {'targeted_noise', 'unrelated_noise', 'context', 'noise_layout',
                    'delete_support', 'delete_irrelevant', 'delete_hint', 'wording', 'restatement', 'endpoint_only'},
        'diagnostic': {'no_material', 'missing_identity', 'converse', 'converse_noise'},
        'independent_step': {'step'},
    }
    relation = {'mother': 'none', 'variant': 'variant_of',
                'diagnostic': 'diagnoses', 'independent_step': 'step_of'}
    for cid, r in refs.items():
        org = r['annotations']['organization']
        role = r['family']['role']
        require(role in role_operations and org['operation'] in role_operations[role],
                f'Role/operation mismatch: {cid}')
        require(org['parent_relation'] == relation[role], f'Parent relation mismatch: {cid}')
        require(r['direction'] in directions and directions[r['direction']] == r['direction_label'],
                f'Direction label mismatch: {cid}')
        require(r['direction'] not in org['secondary_directions'] and
                set(org['secondary_directions']).issubset(directions), f'Invalid secondary topic: {cid}')
        require(bool(org['task_types']) and set(org['task_types']).issubset(taxonomy['task_types']),
                f'Unknown task type: {cid}')
        require(org['operation'] in taxonomy['operations'], f'Unknown operation: {cid}')
        require((r['family']['parent_case_id'] is None) == (role == 'mother'),
                f'Unexpected missing or extra parent: {cid}')
        current = cid
        seen = set()
        while True:
            require(current in refs and current not in seen, f'Broken or cyclic parent chain: {cid}')
            seen.add(current)
            parent = refs[current]['family']['parent_case_id']
            if parent is None:
                break
            current = parent
        require(current in bases and current == org['base_case_id'], f'Wrong base: {cid}')
        require(org['group_id'] == membership[current], f'Wrong group: {cid}')
        require(r['family']['mother_id'] == refs[current]['family']['mother_id'], f'Wrong mother ID: {cid}')
    return {'base_questions': len(bases), 'question_groups': len(groups), 'unlinked_non_mothers': 0,
            'operation_counts': dict(Counter(r['annotations']['organization']['operation'] for r in references))}


def validate_dataset(directory):
    schema = json.loads((directory/'schema.json').read_text(encoding='utf-8'))
    manifest = json.loads((directory/'manifest.json').read_text(encoding='utf-8'))
    inputs = load_rows(directory/'inputs.jsonl')
    references = load_rows(directory/'references.jsonl')
    models = load_rows(directory/'model-results.jsonl')
    stats = validate_rows(inputs, references, models, schema)
    for filename, expected in manifest['files'].items():
        require(hashlib.sha256((directory/filename).read_bytes()).hexdigest() == expected,
                f'Manifest hash mismatch: {filename}')
    for key in ['input_records','reference_records','materials','model_slots','roles','model_statuses']:
        require(stats[key] == manifest[key], f'Manifest count mismatch: {key}')
    aliases = json.loads((directory/'aliases.json').read_text(encoding='utf-8'))
    require(len(aliases) == len(inputs) and {r['case_id'] for r in aliases} == {r['case_id'] for r in inputs},
            'Alias coverage mismatch')
    directions = json.loads((directory/'directions.json').read_text(encoding='utf-8'))
    taxonomy = json.loads((directory/'taxonomy.json').read_text(encoding='utf-8'))
    organization = validate_organization(references, directions, taxonomy)
    require(organization == manifest['organization'], 'Organization count mismatch')
    require(dict(Counter(r['direction'] for r in references)) == manifest['direction_counts'],
            'Direction count mismatch')
    require(dict(Counter(r['direction'] for r in references if r['family']['role'] == 'mother')) ==
            manifest['base_direction_counts'], 'Base direction count mismatch')
    return {'passed':True, **stats, 'organization': organization}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(__file__).resolve().parents[1]/'data/hongloumeng')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    report = validate_dataset(args.data_dir)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
