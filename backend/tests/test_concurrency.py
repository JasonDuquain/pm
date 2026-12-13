from concurrent.futures import ThreadPoolExecutor


def test_parallel_reads(alice, board_id) -> None:
    with ThreadPoolExecutor(10) as executor:
        statuses = executor.map(
            lambda _: alice.get(f"/api/boards/{board_id}").status_code, range(100)
        )
    assert set(statuses) == {200}


def test_parallel_writes_are_all_kept(alice, board, board_id) -> None:
    column_id = board["columns"][1]["id"]

    def _add(number: int) -> int:
        body = {"columnId": column_id, "title": f"Card {number}", "position": 0}
        return alice.post("/api/cards", json=body).status_code

    with ThreadPoolExecutor(10) as executor:
        assert set(executor.map(_add, range(30))) == {201}
    updated = alice.get(f"/api/boards/{board_id}").json()
    assert len(updated["columns"][1]["cardIds"]) == 31
