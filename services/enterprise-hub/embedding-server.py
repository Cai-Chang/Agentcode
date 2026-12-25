"""
Lightweight OpenAI-compatible Bilingual (ZH/EN) Embedding Server (BAAI/bge-m3)
for Beiliande Enterprise Hub. Runs on CPU to avoid competing with LLM GPU VRAM.
"""

import os
from typing import List, Union
import torch
from fastapi import FastAPI
from pydantic import BaseModel
from transformers import AutoModel, AutoTokenizer

MODEL_ID = os.environ.get("EMBEDDING_MODEL_ID", "BAAI/bge-m3")
CACHE_DIR = os.environ.get("EMBEDDING_CACHE_DIR", "/home/bld/beiliande-enterprise-hub/models")
PORT = int(os.environ.get("EMBEDDING_PORT", "8001"))

def resolve_model_dir() -> str:
    try:
        from modelscope import snapshot_download
        return snapshot_download(MODEL_ID, cache_dir=CACHE_DIR)
    except Exception:
        return MODEL_ID

model_dir = resolve_model_dir()
tokenizer = AutoTokenizer.from_pretrained(model_dir)
model = AutoModel.from_pretrained(model_dir)
model.eval()

app = FastAPI(title="Beiliande Enterprise Embedding Server")

class EmbeddingRequest(BaseModel):
    model: str = MODEL_ID
    input: Union[str, List[str]]

@app.get("/health")
def health():
    return {"ok": True, "model": MODEL_ID, "dim": int(model.config.hidden_size)}

@app.post("/v1/embeddings")
def create_embeddings(req: EmbeddingRequest):
    texts = [req.input] if isinstance(req.input, str) else req.input
    if not texts:
        return {"object": "list", "data": [], "model": MODEL_ID}
    encoded = tokenizer(texts, padding=True, truncation=True, max_length=1024, return_tensors="pt")
    with torch.no_grad():
        outputs = model(**encoded)
        embeddings = outputs.last_hidden_state[:, 0]
        embeddings = torch.nn.functional.normalize(embeddings, p=2, dim=1)
    data = [
        {"object": "embedding", "index": idx, "embedding": vec.tolist()}
        for idx, vec in enumerate(embeddings)
    ]
    return {"object": "list", "data": data, "model": MODEL_ID}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=PORT, log_level="warning")
