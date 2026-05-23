print("Starting import...")
try:
    from main import app
    print("Import successful!")
except Exception as e:
    print(f"Import failed: {e}")
