from fastapi import APIRouter

from . import accounts, admin, boards, cards, chat

router = APIRouter()
for module in (accounts, admin, boards, cards, chat):
    router.include_router(module.router)


@router.get("/health")
def health_check() -> dict:
    return {"status": "ok"}
