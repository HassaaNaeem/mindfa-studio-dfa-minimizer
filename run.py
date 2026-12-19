"""Start MinDFA Studio with one command:  python run.py

Starts the FastAPI server and opens the app in your default browser.
"""
import threading
import webbrowser

HOST = "127.0.0.1"
PORT = 8000


def _open_browser() -> None:
    webbrowser.open(f"http://{HOST}:{PORT}/")


if __name__ == "__main__":
    try:
        import uvicorn
    except ImportError:
        raise SystemExit("uvicorn is not installed. Run:  pip install -r requirements.txt")

    threading.Timer(1.5, _open_browser).start()
    uvicorn.run("api.main:app", host=HOST, port=PORT, reload=False)
