"""Shared, CPU-only educational embedding model and validation."""
import math

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
MODEL_REVISION = "c9745ed1d9f207416be6d2e6f8de32d1f16199bf"
DIMENSIONS = 384
MAX_TOKENS = 256


def load_model():
    """Download the pinned public model if absent; no paid inference API."""
    import torch
    from sentence_transformers import SentenceTransformer

    torch.set_num_threads(2)
    return SentenceTransformer(
        MODEL_NAME,
        revision=MODEL_REVISION,
        device="cpu",
        trust_remote_code=False,
        model_kwargs={"use_safetensors": True},
    )


def validate_vector(vector: object) -> list[float]:
    if not isinstance(vector, (list, tuple)) or len(vector) != DIMENSIONS:
        raise ValueError(f"expected {DIMENSIONS} embedding dimensions")
    if any(type(x) not in (int, float) or not math.isfinite(x) for x in vector):
        raise ValueError("embedding contains a non-finite or non-numeric value")
    numeric = [float(x) for x in vector]
    if not math.isclose(math.sqrt(sum(x*x for x in numeric)), 1.0, abs_tol=0.001):
        raise ValueError("embedding is not unit normalised")
    return numeric


def encode_texts(texts: list[str], model=None) -> list[dict]:
    """Return actual tokenizer counts plus validated normalised vectors.

    Refuse oversized inputs rather than relying on silent model truncation.
    """
    if not texts:
        return []
    if any(not isinstance(x, str) or not x.strip() for x in texts):
        raise ValueError("empty or invalid embedding text")
    if model is None:
        model = load_model()
    max_length = min(MAX_TOKENS, int(model.max_seq_length))
    counts = []
    for text in texts:
        ids = model.tokenizer(text, truncation=False, add_special_tokens=True)["input_ids"]
        count = len(ids)
        if not 1 <= count <= max_length:
            raise ValueError(f"input has {count} model tokens; limit is {max_length}; rechunk first")
        counts.append(count)
    vectors = model.encode(texts, batch_size=8, normalize_embeddings=True,
                           show_progress_bar=False, convert_to_numpy=True)
    vectors = vectors.tolist() if hasattr(vectors, "tolist") else vectors
    if len(vectors) != len(texts):
        raise ValueError("model returned incorrect number of embeddings")
    return [{"token_count": count, "embedding": validate_vector(vector)}
            for count, vector in zip(counts, vectors)]
