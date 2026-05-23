import requests
import os

backend_uploads = r"c:\Users\ASUS\Desktop\EduMind - AGcopy\edumind-backend\uploads"
file_to_test = "1773649898169-kartik.pdf"
full_path = os.path.join(backend_uploads, file_to_test)

url = "http://127.0.0.1:8000/ingest"
payload = {"file_path": full_path}

print(f"Testing ingestion for {full_path}...")
try:
    response = requests.post(url, json=payload)
    print(f"Status Code: {response.status_code}")
    print(f"Response Body: {response.json()}")
except Exception as e:
    print(f"Error: {e}")
