import hashlib
import os

from fastapi import FastAPI
from fastapi.responses import PlainTextResponse

app = FastAPI()
VERSION = os.environ.get("APP_VERSION", "dev")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/", response_class=PlainTextResponse)
def home() -> str:
    return f"Hello from a FastAPI app deployed by ACE (version {VERSION})\n"
