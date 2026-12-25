"""Deterministic, sentence-aware word windows for educational source text."""
import re

MAX_WORDS = 55
OVERLAP_WORDS = 10
_SENTENCE_END = re.compile(r"[.!?][\"'”’)]*$")


def chunk_text(text: str, max_words: int = MAX_WORDS,
               overlap_words: int = OVERLAP_WORDS) -> list[str]:
    """Preserve word order, normalise whitespace, and overlap adjacent windows.

    Word counts are a cheap size heuristic, not model tokenizer counts.
    """
    if not isinstance(text, str):
        raise TypeError("text must be a string")
    if (type(max_words) is not int or type(overlap_words) is not int
            or max_words < 1 or not 0 <= overlap_words < max_words):
        raise ValueError("require 0 <= overlap_words < max_words")
    words = re.findall(r"\S+", text)
    chunks: list[str] = []
    start = 0
    while start < len(words):
        end = min(start + max_words, len(words))
        if end < len(words):
            # Prefer a sentence boundary in the last quarter of the window.
            # The minimum length must exceed overlap to guarantee progress.
            earliest = start + max(overlap_words + 1, (max_words * 3 + 3) // 4)
            for candidate in range(end, earliest - 1, -1):
                if _SENTENCE_END.search(words[candidate - 1]):
                    end = candidate
                    break
        chunks.append(" ".join(words[start:end]))
        if end == len(words):
            break
        start = end - overlap_words
    return chunks
