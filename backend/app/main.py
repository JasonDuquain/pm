from fastapi import FastAPI

from . import routes, static_files
from .db import init_db

app = FastAPI()


@app.on_event("startup")
def startup() -> None:
    init_db()


app.include_router(routes.router)
if static_files.STATIC_DIR:
    static_files.mount_static_assets(app, static_files.STATIC_DIR)
# Last, because it has a catch-all route.
app.include_router(static_files.router)
