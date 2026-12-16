"""Validate provenance structure and coverage against embedded v1 file hashes."""
import hashlib
import json
from pathlib import Path, PurePosixPath


def validate_provenance(root):
    try:
        value = json.loads((root / 'provenance.json').read_text())
        if type(value.get('schema_version')) is not int or value['schema_version'] != 1 or value.get('delivery_version') != '3.0.0':
            raise ValueError('invalid schema/version')
        baseline = value['baseline']['files']
        if not isinstance(baseline, dict) or len(baseline) != 267:
            raise ValueError('invalid v1 inventory')
        entries = value['entries']; covered = set()
        for entry in entries:
            name = entry['file']; path = PurePosixPath(name)
            if path.is_absolute() or '..' in path.parts or name in covered or not (root / name).is_file():
                raise ValueError('invalid or duplicate provenance file: ' + name)
            covered.add(name)
            if entry['reuse'] not in ('local-change', 'idea-only', 'direct-reuse', 'adapted'):
                raise ValueError('invalid reuse classification')
            for key in ('license', 'purpose', 'validation'):
                if type(entry.get(key)) is not str or not entry[key].strip():
                    raise ValueError('missing provenance ' + key)
            source = entry.get('source')
            if entry['reuse'] == 'local-change':
                if source is not None:
                    raise ValueError('local-change must not invent upstream source')
            else:
                import re
                if not isinstance(source, dict) or not re.fullmatch('[a-f0-9]{40}', source.get('commit', '')):
                    raise ValueError('missing fixed source commit')
                for key in ('repository', 'file', 'symbol'):
                    if type(source.get(key)) is not str or not source[key]:
                        raise ValueError('missing source ' + key)
                if entry['reuse'] in ('direct-reuse', 'adapted'):
                    if not (root / entry.get('notice_file', '')).is_file():
                        raise ValueError('direct reuse requires license/copyright notice')
        ignored = {'node_modules', '__pycache__', '.git', '.cache', '.idea'}
        actual = {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                  for p in root.rglob('*') if p.is_file() and not ignored.intersection(p.relative_to(root).parts)}
        changed = {name for name, digest in actual.items() if baseline.get(name) != digest}
        if set(baseline) - set(actual):
            raise ValueError('v1 resource removed')
        if changed != covered:
            raise ValueError('provenance coverage mismatch: ' + str(sorted(changed ^ covered)))
        return []
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        return ['provenance: ' + str(exc)]
