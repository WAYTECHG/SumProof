"""Keyword tokenisation for BM25 and Reciprocal Rank Fusion (RRF) of ranked lists.

RRF merges several rankings without putting their scores on one scale:

    score(doc) = sum over lists of 1 / (k + rank_in_list),   k = 60

It is the common default for hybrid (BM25 + dense) search. On FinanceBench it hurts,
because BM25 is much weaker than dense retrieval on 10-K pages and RRF weights both
lists equally; it is kept as a measured baseline.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Sequence

import numpy as np
from scipy import sparse

RRF_K = 60

_STOP = set(
    "a an and are as at be by can do does for from has have how i if in is it its of on or our so that the "
    "their them they this to was we what when which who why will with you your".split()
)


def tokenize(text: str) -> list[str]:
    """Lower-case word tokens without stop words; '1,000,000' becomes '1000000'."""
    text = re.sub(r"(?<=\d),(?=\d{3})", "", text.lower())
    return [t for t in re.findall(r"[a-z0-9]+", text) if t not in _STOP]


def rrf(rankings: Sequence[Sequence[int]], k: int = RRF_K) -> list[int]:
    """Merge ranked id lists; ties break by id so the result is deterministic."""
    scores: dict[int, float] = {}
    for ranking in rankings:
        for rank, doc in enumerate(ranking, 1):
            scores[doc] = scores.get(doc, 0.0) + 1.0 / (k + rank)
    return sorted(scores, key=lambda d: (-scores[d], d))


class SparseBM25:
    """Exact Okapi BM25 backed by a CSC sparse matrix for fast column-slice scoring.

    Matches rank_bm25.BM25Okapi (k1=1.5, b=0.75, epsilon=0.25) to floating-point precision
    while scoring queries via sparse column sums instead of Python document loops.
    """

    def __init__(self, corpus: Sequence[Sequence[str]], k1: float = 1.5, b: float = 0.75, epsilon: float = 0.25) -> None:
        n_docs = len(corpus)
        self.n_docs = n_docs
        doc_lens = np.fromiter((len(doc) for doc in corpus), dtype=np.float64, count=n_docs)
        avgdl = float(doc_lens.mean()) if n_docs else 0.0

        vocab: dict[str, int] = {}
        rows: list[int] = []
        cols: list[int] = []
        freqs: list[float] = []
        doc_freq: list[int] = []

        for doc_id, doc in enumerate(corpus):
            counts = Counter(doc)
            for token, freq in counts.items():
                term_id = vocab.get(token)
                if term_id is None:
                    term_id = len(vocab)
                    vocab[token] = term_id
                    doc_freq.append(0)
                doc_freq[term_id] += 1
                rows.append(doc_id)
                cols.append(term_id)
                freqs.append(float(freq))

        self.vocab = vocab
        n_vocab = len(vocab)
        if n_docs == 0 or n_vocab == 0:
            self.matrix = sparse.csc_matrix((n_docs, n_vocab), dtype=np.float64)
            return

        df_arr = np.asarray(doc_freq, dtype=np.float64)
        idf = np.log(n_docs - df_arr + 0.5) - np.log(df_arr + 0.5)
        eps = epsilon * float(idf.mean())
        idf = np.where(idf < 0.0, eps, idf)

        rows_arr = np.asarray(rows, dtype=np.int32)
        cols_arr = np.asarray(cols, dtype=np.int32)
        tf_arr = np.asarray(freqs, dtype=np.float64)
        denom = tf_arr + k1 * (1.0 - b + b * doc_lens[rows_arr] / avgdl)
        weights = idf[cols_arr] * (tf_arr * (k1 + 1.0) / denom)
        self.matrix = sparse.csc_matrix((weights, (rows_arr, cols_arr)), shape=(n_docs, n_vocab))

    def get_scores(self, query_tokens: Sequence[str]) -> np.ndarray:
        """Exact BM25 score vector for one tokenised query."""
        col_ids = [self.vocab[t] for t in query_tokens if t in self.vocab]
        if not col_ids:
            return np.zeros(self.n_docs, dtype=np.float64)
        return np.asarray(self.matrix[:, col_ids].sum(axis=1)).ravel()

    def top_k(self, query_tokens: Sequence[str], k: int) -> list[int]:
        """Top-k document ids with deterministic tie-breaking by id."""
        scores = self.get_scores(query_tokens)
        limit = min(k, self.n_docs)
        if limit == 0:
            return []
        if limit < self.n_docs:
            part = np.argpartition(-scores, limit - 1)[:limit]
            order = part[np.lexsort((part, -scores[part]))]
        else:
            order = np.lexsort((np.arange(self.n_docs), -scores))
        return [int(i) for i in order]
