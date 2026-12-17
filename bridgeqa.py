"""Read BridgeQA-ZH questions, format model input and aggregate scores."""
from collections import Counter
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BANK = ROOT / 'data'


def load(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


PROTOCOL = load(BANK / 'protocol.json')


def lines(path):
    with Path(path).open(encoding='utf-8') as f:
        for line in f:
            yield json.loads(line)


def by_id(path, key='case_id'):
    result = {}
    for row in lines(path):
        if row[key] in result:
            raise ValueError(f'Duplicate {key}={row[key]} in {path}')
        result[row[key]] = row
    return result


def make_input(question, materials):
    """Build the public question using only the task protocol and assigned texts."""
    return dict(case_id=question['case_id'], instruction=PROTOCOL['instruction'],
                question=question['question'],
                materials=[dict(id=m['material_id'], text=materials[m['text_id']]['text'])
                           for m in question['materials']],
                answer_policy=PROTOCOL['answer_policy'], output_contract=PROTOCOL['output_contract'])


def make_messages(question, materials, run):
    """Format the system and user messages for a single independent request."""
    inp = make_input(question, materials)
    text = run['separator'].join(run['material_template'].format(**m)
                                 for m in inp['materials'])
    task = run['user_template'].format(number=int(inp['case_id'][1:]), case_id=inp['case_id'],
                                        question=inp['question'], instruction=inp['instruction'],
                                        answer_policy=inp['answer_policy'], materials=text,
                                        output_contract=json.dumps(inp['output_contract'], ensure_ascii=False))
    return [{'role': 'system', 'content': run['system_prompt']},
            {'role': 'user', 'content': task}]


def summarize(run_id, questions, scores, area_ids):
    def stats(rows):
        status = Counter(s['decision'] for s in rows)
        n = status['已判']
        passed = sum(s['strict'] is True for s in rows)
        correct = sum(s['answer_ok'] is True for s in rows)
        return dict(total=len(rows), decided=n, truncated=status['截断未交'],
                    disputed=status['参考争议'], correct=correct, strict_passed=passed,
                    accuracy=correct/n if n else None, strict_rate=passed/n if n else None)
    segments = {a: [] for a in area_ids}
    for k, score in scores.items():
        segments[questions[k]['area_id']].append(score)
    return dict(kind='summary', run_id=run_id, denominator='decided',
                by_area={a: stats(v) for a, v in segments.items()}, overall=stats(scores.values()))
