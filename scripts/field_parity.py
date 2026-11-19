#!/usr/bin/env python3
"""Offline strict JSON Pointer comparison; no network or expression evaluation."""
import argparse
import json
import re


def validate_pointer(path):
    if not isinstance(path, str) or (path and not path.startswith('/')):
        raise ValueError('JSON Pointer must be empty or begin with /')
    if re.search(r'~(?![01])', path):
        raise ValueError('invalid JSON Pointer escape')


def pointer(document, path):
    validate_pointer(path)
    value = document
    for token in path.split('/')[1:]:
        if re.search(r'~(?![01])', token):
            raise ValueError('invalid JSON Pointer escape')
        token = token.replace('~1', '/').replace('~0', '~')
        if isinstance(value, list):
            if not re.fullmatch(r'0|[1-9][0-9]*', token):
                raise KeyError(token)
            value = value[int(token)]
        elif isinstance(value, dict):
            value = value[token]
        else:
            raise KeyError(token)
    return value


def strict_equal(left, right):
    if type(left) is not type(right):
        return False
    if isinstance(left, dict):
        return left.keys() == right.keys() and all(strict_equal(left[k], right[k]) for k in left)
    if isinstance(left, list):
        return len(left) == len(right) and all(strict_equal(a, b) for a, b in zip(left, right))
    return left == right


def compare(api, expected, mappings):
    if not isinstance(mappings, list):
        return {'passed': False, 'fields': [], 'status': 'configuration_error',
                'error': 'mappings must be a list'}
    result = []
    for index, item in enumerate(mappings):
        row = {}
        try:
            if not isinstance(item, dict):
                raise ValueError('mapping must be an object')
            for key in ('api_pointer', 'expected_pointer'):
                if key not in item:
                    raise ValueError('mapping requires ' + key)
                validate_pointer(item[key])
                row[key] = item[key]
        except ValueError as exc:
            result.append({'index': index, 'status': 'configuration_error',
                           'error': str(exc)})
            continue
        try:
            left = pointer(api, row['api_pointer'])
            right = pointer(expected, row['expected_pointer'])
            row['status'] = 'pass' if strict_equal(left, right) else 'mismatch'
            # Values may contain sensitive material: report types rather than raw contents.
            row.update(api_type=type(left).__name__, expected_type=type(right).__name__)
        except (KeyError, IndexError, ValueError) as exc:
            row.update(status='unresolved', error=type(exc).__name__)
        result.append(row)
    return {'passed': bool(result) and all(r['status'] == 'pass' for r in result), 'fields': result}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('api_json')
    parser.add_argument('expected_json')
    parser.add_argument('mapping_json')
    args = parser.parse_args()
    def load(path):
        with open(path, encoding='utf-8') as stream:
            return json.load(stream)
    try:
        report = compare(load(args.api_json), load(args.expected_json), load(args.mapping_json))
    except (OSError, ValueError) as exc:
        report = {'passed': False, 'fields': [], 'status': 'input_error',
                  'error': type(exc).__name__}
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
