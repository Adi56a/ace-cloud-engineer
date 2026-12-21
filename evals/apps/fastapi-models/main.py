from fastapi import FastAPI
from fastapi.responses import PlainTextResponse

app = FastAPI()
from pydantic import BaseModel


class Item(BaseModel):
    name: str


@app.post('/items')
def create(item: Item) -> Item:
    return item


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/", response_class=PlainTextResponse)
def home() -> str:
    return "ACE corpus fastapi-models"
