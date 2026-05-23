import requests
import json

BASE_URL = "http://127.0.0.1:8000"

def test_guest_mode():
    print("\n--- Testing Guest Mode ---")
    payload = {
        "question": "What is the capital of France?",
        "logged_in": False,
        "document_id": None,
        "chat_history": []
    }
    try:
        response = requests.post(f"{BASE_URL}/ask", json=payload, stream=True)
        response.raise_for_status()
        for chunk in response.iter_content(chunk_size=None, decode_unicode=True):
            if chunk:
                print(chunk, end="", flush=True)
        print("\n")
    except Exception as e:
        print(f"Error in Guest Mode: {e}")

def test_rag_mode():
    print("\n--- Testing RAG Mode ---")
    payload = {
        "question": "Explain quantum computing simply.",
        "logged_in": True,
        "document_id": None,
        "chat_history": []
    }
    try:
        response = requests.post(f"{BASE_URL}/ask", json=payload, stream=True)
        response.raise_for_status()
        for chunk in response.iter_content(chunk_size=None, decode_unicode=True):
            if chunk:
                print(chunk, end="", flush=True)
        print("\n")
    except Exception as e:
        print(f"Error in RAG Mode: {e}")

if __name__ == "__main__":
    test_guest_mode()
    test_rag_mode()
