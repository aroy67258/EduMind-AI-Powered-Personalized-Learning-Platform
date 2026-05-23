import socket
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
try:
    s.bind(('127.0.0.1', 8001))
    print("Successfully bound to port 8001")
except Exception as e:
    print(f"Failed to bind: {e}")
finally:
    s.close()
