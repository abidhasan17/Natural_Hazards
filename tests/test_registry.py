"""Permanent numbers must survive everything that the sources do from one version to the next."""
import random

from science import registry as R

FIRST = [["se:1", "spc:1950:1"], ["se:2", "se:3"], ["spc:1950:2"], ["se:4"]]


def start():
    return R.assign(FIRST, [], "T", "1.0")


def test_first_version_counts_up():
    ids, rows = start()
    assert ids == ["T-000001", "T-000002", "T-000003", "T-000004"]
    R.check(rows)


def test_same_sources_same_numbers_in_any_order():
    ids, rows = start()
    mixed = list(range(4))
    random.Random(3).shuffle(mixed)
    again, _ = R.assign([FIRST[k] for k in mixed], rows, "T", "1.1")
    assert again == [ids[k] for k in mixed]


def test_a_source_number_is_added_or_lost():
    ids, rows = start()
    again, rows = R.assign([["se:1"], ["se:2", "se:3", "se:9"], ["spc:1950:2", "se:10"], ["se:4"]], rows, "T", "1.1")
    assert again == ids
    later, _ = R.assign([["spc:1950:1"], ["se:9"], ["se:10"], ["se:4"]], rows, "T", "1.2")      # only the other number is left
    assert later == ids


def test_split_keeps_the_number_for_the_larger_part():
    ids, rows = R.assign([["se:1", "se:2", "se:3"]], [], "T", "1.0")
    again, rows = R.assign([["se:3"], ["se:1", "se:2"]], rows, "T", "1.1")
    assert again == ["T-000002", "T-000001"]
    assert rows[1]["see"] == "T-000001"                        # split from
    R.check(rows)


def test_merge_leads_to_the_number_that_stays():
    ids, rows = start()
    again, rows = R.assign([["se:1", "spc:1950:1", "se:2", "se:3", "se:5"], ["spc:1950:2"], ["se:4"]], rows, "T", "1.1")
    assert again[0] in ("T-000001", "T-000002") and len(set(again)) == 3
    gone = ({"T-000001", "T-000002"} - {again[0]}).pop()
    assert R.current(gone, rows) == again[0]
    R.check(rows)


def test_withdrawn_numbers_are_not_given_out_again():
    _, rows = start()
    _, rows = R.assign(FIRST[:3], rows, "T", "1.1")
    assert rows[3]["status"] == "withdrawn" and R.current("T-000004", rows) is None
    again, rows = R.assign(FIRST[:3] + [["se:77"]], rows, "T", "1.2")
    assert again[3] == "T-000005"
    R.check(rows)


def test_an_event_that_vanishes_within_one_version_is_closed_too():
    """A build that is repeated with better rules, before anything is published."""
    _, rows = start()
    _, rows = R.assign([["se:1", "spc:1950:1"], ["se:2", "se:3", "se:4"], ["spc:1950:2"]], rows, "T", "1.0")
    assert R.current("T-000004", rows) == "T-000002"
    R.check(rows)


def test_many_random_updates():
    rng, pool = random.Random(7), iter(range(10 ** 6))
    events = [[f"se:{next(pool)}" for _ in range(rng.choice([1, 1, 1, 2, 3]))] for _ in range(400)]
    ids, rows = R.assign(events, [], "T", "0")
    for step in range(1, 12):
        before = {k: i for keys, i in zip(events, ids) for k in keys}
        events = [list(e) for e in events if rng.random() > 0.01]
        for e in events:
            if rng.random() < 0.05:
                e.append(f"se:{next(pool)}")
            if len(e) > 1 and rng.random() < 0.05:
                e.pop(rng.randrange(len(e)))
        events += [[f"se:{next(pool)}"] for _ in range(5)]
        rng.shuffle(events)
        ids, rows = R.assign(events, rows, "T", str(step))
        R.check(rows)
        assert len(set(ids)) == len(ids)
        assert all(before.get(k, i) == i for keys, i in zip(events, ids) for k in keys)          # nothing was split or merged, so nothing may move
