from fastapi import FastAPI

app = FastAPI(title="Retours terrain - service IA", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
