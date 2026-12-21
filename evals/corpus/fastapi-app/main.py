import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"])
client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))


@app.get("/ask")
def ask(q: str):
    return {"answer": q}
