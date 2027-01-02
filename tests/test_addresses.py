"""The address of a tornado's page must stay when pieces of it move, and no two tornadoes may share one."""
from datetime import datetime

from tornadoes import addresses


def made(*t):
    return [{"id": int(rows[0]) if rows else -1950000001 - n, "key": key, "rows": rows, "b": datetime(2006, 3, 12)} for n, (key, rows) in enumerate(t)]


KEPT = {"spc:2006:103": 1, "se:1": 1, "se:2": 1, "spc:2006:105": 3, "se:3": 3, "se:4": 3, "spc:1950:9": -1950000009}


def test_nothing_changes():
    m = made(("2006:103", ["1", "2"]), ("2006:105", ["3", "4"]), ("1950:9", []))
    addresses(m, KEPT)
    assert [q["id"] for q in m] == [1, 3, -1950000009]


def test_pieces_are_swapped():
    m = made(("2006:103", ["3", "2"]), ("2006:105", ["1", "4"]))             # even the first piece went over
    addresses(m, KEPT)
    assert [q["id"] for q in m] == [1, 3]


def test_a_piece_becomes_a_tornado_of_its_own():
    m = made(("2006:103", ["2"]), ("2006:105", ["3", "4"]), ("", ["1", "7"]))      # number 1 is still the address of the first
    addresses(m, KEPT)
    assert [q["id"] for q in m] == [1, 3, 7]
    m = made(("2006:103", ["2"]), ("2006:105", ["3", "4"]), ("", ["1"]))            # and no other number is left
    addresses(m, KEPT)
    assert [q["id"] for q in m] == [1, 3, -2006000001]
