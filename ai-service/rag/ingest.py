import faiss
import numpy as np

dimension = 384
index = faiss.IndexFlatL2(dimension)

documents = []

def add_document(text, embedding):

    index.add(np.array([embedding]))
    documents.append(text)


def search(query_embedding, k=3):

    distances, indices = index.search(
        np.array([query_embedding]), k
    )

    results = [documents[i] for i in indices[0]]

    return results