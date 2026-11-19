"""Portable suite contract helpers extracted from the source validator.

Only parsing, canonical contract hashing and bounded file hashing live here.
No installed Skill or validator CLI is imported at runtime.
"""
from __future__ import annotations

import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path

MAX_VALIDATION_FILE_BYTES = 16 * 1024 * 1024
TASK_BLOCK_RE = re.compile(
    r"^## (?P<heading>Task [^\r\n]+)\r?\n(?P<body>.*?)(?=^## Task |^## Failure signals|\Z)",
    re.MULTILINE | re.DOTALL,
)
PROMPT_RE = re.compile(r"Prompt:\s*```text\s*(?P<prompt>.*?)\s*```", re.DOTALL)
ROUTE_SECTION_RE = re.compile(r"Expected route:\s*(?P<section>.*?)(?=\nMust conclude:)", re.DOTALL)
CONCLUSION_SECTION_RE = re.compile(r"Must conclude:\s*(?P<section>.*?)(?=\n## |\Z)", re.DOTALL)
BACKTICK_PATH_RE = re.compile(r"`((?:references|scripts)/[A-Za-z0-9_.\/-]+)`")
BULLET_RE = re.compile(r"^- (.+)$", re.MULTILINE)
FAILURE_SIGNALS_BLOCK_RE = re.compile(
    r"^## Failure signals\r?\n(?P<body>.*)\Z",
    re.MULTILINE | re.DOTALL,
)


@dataclass(frozen=True)
class SelfTestCase:
    heading: str
    prompt: str
    routes: tuple[str, ...]
    conclusions: tuple[str, ...]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    total = 0
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            total += len(chunk)
            if total > MAX_VALIDATION_FILE_BYTES:
                raise ValueError(
                    f"{path.name} exceeds the {MAX_VALIDATION_FILE_BYTES}-byte validation limit"
                )
            digest.update(chunk)
    return digest.hexdigest()


def parse_self_test_suite(suite_text: str) -> list[SelfTestCase]:
    cases: list[SelfTestCase] = []
    for match in TASK_BLOCK_RE.finditer(suite_text):
        heading = match.group("heading").strip()
        body = match.group("body")
        prompt_match = PROMPT_RE.search(body)
        route_match = ROUTE_SECTION_RE.search(body)
        conclusion_match = CONCLUSION_SECTION_RE.search(body)
        prompt = prompt_match.group("prompt").strip() if prompt_match else ""
        routes = (
            tuple(BACKTICK_PATH_RE.findall(route_match.group("section")))
            if route_match
            else ()
        )
        conclusions = (
            tuple(item.strip() for item in BULLET_RE.findall(conclusion_match.group("section")))
            if conclusion_match
            else ()
        )
        cases.append(
            SelfTestCase(
                heading=heading,
                prompt=prompt,
                routes=routes,
                conclusions=conclusions,
            )
        )
    return cases


def normalize_newlines(value: str) -> str:
    return value.replace("\r\n", "\n").replace("\r", "\n")


def official_suite_contract_digest(suite_text: str) -> str:
    normalized = normalize_newlines(suite_text)
    task_blocks = [
        match.group(0).rstrip()
        for match in TASK_BLOCK_RE.finditer(normalized)
    ]
    failure_match = FAILURE_SIGNALS_BLOCK_RE.search(normalized)
    failure_signals = failure_match.group(0).rstrip() if failure_match else ""
    payload = json.dumps(
        {
            "tasks": task_blocks,
            "failure_signals": failure_signals,
        },
        ensure_ascii=False,
        separators=(",", ":"),
        sort_keys=True,
    ).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()
