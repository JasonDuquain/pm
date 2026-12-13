from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from . import routes, static_files
from .boards import InvalidChange
from .db import init_db


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(lifespan=lifespan)


@app.exception_handler(InvalidChange)
def invalid_change(_request: Request, exc: InvalidChange) -> JSONResponse:
    return JSONResponse({"detail": str(exc)}, status_code=400)


app.include_router(routes.router)
if static_files.STATIC_DIR:
    static_files.mount_static_assets(app, static_files.STATIC_DIR)
# Last, because it has a catch-all route.
app.include_router(static_files.router)
