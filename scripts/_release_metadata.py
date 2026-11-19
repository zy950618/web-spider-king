"""Dependency-free validation of the package's deliberately small metadata format."""
import json


def validate_manifest(value):
    expected = {'name': 'web-spider-king', 'version': '3.0.0', 'delivery_label': 'v3',
                'status': 'experimental', 'maturity_tier': 'experimental',
                'lifecycle_stage': 'local-candidate',
                'public_redistribution': 'blocked-pending-permissions'}
    errors = []
    if not isinstance(value, dict):
        return ['manifest must be an object']
    for key, wanted in expected.items():
        if type(value.get(key)) is not str or value[key] != wanted:
            errors.append('manifest: invalid ' + key)
    for key in ('validation_scope', 'local_use'):
        if type(value.get(key)) is not str or not value[key].strip():
            errors.append('manifest: missing ' + key)
    for key in ('release_blockers', 'unverified_capabilities'):
        if not isinstance(value.get(key), list) or not value[key] or any(
                type(v) is not str or not v.strip() for v in value[key]):
            errors.append('manifest: invalid ' + key)
    return errors


def parse_metadata(text):
    """Parse only shipped YAML subset: indented maps, string lists, scalar values.

    Not a general YAML loader: aliases, tags, multiline values are rejected.
    """
    import re
    rows = [(len(line) - len(line.lstrip(' ')), line.strip())
            for line in text.splitlines() if line.strip() and not line.lstrip().startswith('#')]
    if '\t' in text:
        raise ValueError('tabs are unsupported')

    def scalar(raw):
        if raw.startswith('"') or raw in ('[]', 'true', 'false', 'null'):
            return json.loads(raw)
        if raw.startswith("'") and raw.endswith("'"):
            return raw[1:-1].replace("''", "'")
        if raw.lower() in ('yes', 'no', 'on', 'off', '~') or raw[:1] in ('&', '*', '!', '[', '{', '|', '>'):
            raise ValueError('unsupported scalar')
        if re.fullmatch(r'-?\d+(\.\d+)?', raw):
            return float(raw)
        return raw

    def block(index, indent):
        sequence = rows[index][1].startswith('- ')
        result = [] if sequence else {}
        while index < len(rows) and rows[index][0] == indent:
            _, row = rows[index]
            if sequence:
                if not row.startswith('- '):
                    raise ValueError('mixed map/list')
                result.append(scalar(row[2:])); index += 1
                continue
            match = re.fullmatch(r'([A-Za-z_][\w-]*):(?:\s+(.*))?', row)
            if not match or match[1] in result:
                raise ValueError('invalid or duplicate mapping key')
            key, raw = match.groups(); index += 1
            if raw is not None:
                result[key] = scalar(raw)
            elif index < len(rows) and rows[index][0] == indent + 2:
                result[key], index = block(index, indent + 2)
            else:
                result[key] = None
        return result, index

    if not rows or rows[0][0] != 0:
        raise ValueError('missing root mapping')
    result, end = block(0, 0)
    if end != len(rows) or not isinstance(result, dict):
        raise ValueError('invalid indentation or root')
    return result


def validate_entries(skill, interface):
    import re
    try:
        parts = skill.split('---', 2)
        if len(parts) != 3 or parts[0].strip():
            raise ValueError('missing frontmatter delimiters')
        front = parse_metadata(parts[1])
        adapter = parse_metadata(interface)
        def string(mapping, key):
            value = mapping.get(key)
            if type(value) is not str or not value.strip():
                raise ValueError('expected nonempty string: ' + key)
            return value
        if string(front, 'name') != 'web-spider-king':
            raise ValueError('SKILL identity mismatch')
        string(front, 'description')
        ui = adapter['interface']; compat = adapter['compatibility']
        if not isinstance(ui, dict) or not isinstance(compat, dict):
            raise ValueError('interface/compatibility must be maps')
        if string(ui, 'display_name') != 'Web Spider King':
            raise ValueError('display identity mismatch')
        string(ui, 'short_description')
        calls = re.findall(r'\$([\w-]+)', string(ui, 'default_prompt'))
        if calls != ['web-spider-king']:
            raise ValueError('invocation identity mismatch')
        if string(compat, 'canonical_format') != 'agent-skills':
            raise ValueError('canonical format mismatch')
        targets = compat.get('adapter_targets')
        if not isinstance(targets, list) or not targets or any(type(v) is not str or not v for v in targets):
            raise ValueError('adapter_targets must be nonempty string list')
        for section, keys in {'activation': ('mode',), 'execution': ('context', 'shell'),
                              'trust': ('source_tier', 'remote_inline_execution', 'remote_metadata_policy'),
                              'degradation': tuple(targets)}.items():
            if not isinstance(compat.get(section), dict):
                raise ValueError('missing compatibility map: ' + section)
            for key in keys:
                string(compat[section], key)
        paths = compat['activation'].get('paths')
        if not isinstance(paths, list) or any(type(v) is not str for v in paths):
            raise ValueError('activation paths must be a string list')
        return []
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        return ['entry metadata: ' + str(exc)]
