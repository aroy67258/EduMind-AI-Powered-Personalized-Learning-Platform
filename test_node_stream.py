import requests
import json

url = "http://127.0.0.1:5000/api/chat"
payload = {
    "question": "What is SQL? Give a short answer.",
    "logged_in": False,
    "document_id": None,
    "chat_history": []
}

print("--- Testing Node.js Streaming Bridge ---")
try:
    response = requests.post(url, json=payload, stream=True)
    response.raise_for_status()
    
    for chunk in response.iter_content(chunk_size=None):
        if chunk:
            print(chunk.decode('utf-8'), end='', flush=True)
    print("\n--- Success ---")
except Exception as e:
    print(f"\nError: {e}")
