"""The linkage: units and zones, chains, and the last step that puts swapped pieces right. Small made-up cases with a known answer."""
import numpy as np
import pandas as pd
import pytest

import tornado_link as L


@pytest.mark.parametrize("zone, hours", [("CST-6", -6), ("CST", -6), ("CDT", -5), ("EST-5", -5), ("EDT", -4), ("MST-7", -7), ("MDT", -6), ("PST-8", -8), ("PDT", -7), ("AST-4", -4), ("AKST-9", -9), ("HST-10", -10), ("SST-11", -11), ("GMT", 0), ("GST10", 10), ("GST-10", 10), ("UNK", -6)])
def test_zones(zone, hours):
    assert L.utc_offset(zone) == hours


def test_distance():
    assert L.km(35.0, -97.0, 36.0, -97.0) == pytest.approx(111.2, abs=0.1)
    assert L.km(60.0, 10.0, 60.0, 11.0) == pytest.approx(55.6, abs=0.1)                       # half as far at 60 north


T0 = pd.Timestamp("2006-03-13 01:00")


def row(event, minute, la, lo, lb, lp, length, wid, r, hurt=0, county=1, **more):
    return {"EVENT_ID": str(event), "b": T0 + pd.Timedelta(minutes=minute), "e": T0 + pd.Timedelta(minutes=minute + 5), "la": la, "lo": lo, "lb": lb, "lp": lp, "len": length, "wid": wid, "r": r, "dead": 0, "hurt": hurt, "sf": 17, "cf": county,
            "STATE_FIPS": "17", "CZ_FIPS": str(county), "year": 2006, **more}


def line(om, minute, slat, slon, elat, elon, length, wid, mag, inj=0, **f):
    return {"yr": 2006, "om": om, "b": T0 + pd.Timedelta(minutes=minute), "mag": mag, "inj": inj, "fat": 0, "slat": slat, "slon": slon, "elat": elat, "elon": elon, "len": length, "wid": wid, "stf": 17, "ns": 1, "f1": f.get("f1", 0), "f2": 0, "f3": 0, "f4": 0}


def springfield():
    """12 March 2006, Illinois: two tornadoes one behind the other. Their pieces, as in Storm Events, and their lines in the SPC list."""
    g = pd.DataFrame([row(1, 4, 39.35, -90.68, 39.38, -90.62, 6.0, 50, 0, county=13), row(2, 11, 39.40, -90.63, 39.40, -90.60, 1.0, 40, 0, county=149), row(3, 12, 39.40, -90.62, 39.53, -90.38, 15.0, 100, 2, county=61),
                      row(4, 25, 39.50, -90.42, 39.52, -90.38, 2.0, 75, 1, county=61), row(5, 28, 39.52, -90.42, 39.57, -90.32, 8.5, 75, 1, county=171), row(6, 29, 39.50, -90.37, 39.55, -90.30, 4.8, 300, 2, county=171),
                      row(7, 35, 39.57, -90.30, 39.58, -90.27, 1.3, 75, 1, county=137), row(8, 36, 39.55, -90.28, 39.65, -90.02, 19.7, 300, 2, 1, county=137), row(9, 62, 39.68, -89.97, 39.80, -89.65, 20.5, 880, 2, 19, county=167)])
    q = pd.DataFrame([line(103, 4, 39.35, -90.68, 39.65, -90.02, 67.0, 880, 2, 20, f1=13), line(105, 25, 39.50, -90.42, 39.58, -90.27, 11.8, 75, 1, 0, f1=61)])
    return g, q


def test_swapped_pieces_are_put_right():
    g, q = springfield()
    own = L.match(g, q)
    assert [int(e) for e in g.loc[own == 0, "EVENT_ID"]] == [1, 2, 3, 6, 8, 9]
    assert [int(e) for e in g.loc[own == 1, "EVENT_ID"]] == [4, 5, 7]


def test_scores_do_not_change_the_joins():
    g, q = springfield()
    found = {}
    assert (L.match(g, q) == L.match(g, q, found)).all()
    assert found["sums"]


def test_what_fits_is_left_alone():
    g, q = springfield()
    own = np.array([0, 0, 0, 1, 1, 0, 1, 0, 0])
    again, touched = L.by_sums(g, q, own)
    assert (again == own).all() and not touched


def test_two_sets_that_fit_decide_nothing():
    g = pd.DataFrame([row(1, 0, 39.0, -90.0, 39.0, -90.0, 1.0, 50, 0), row(2, 1, 39.01, -90.0, 39.01, -90.0, 1.0, 50, 0)])
    q = pd.DataFrame([line(1, 0, 39.0, -90.0, 39.0, -90.0, 1.0, 50, 0)])
    own, touched = L.by_sums(g, q, np.array([-1, -1]))
    assert not touched and (own == -1).all()


def test_an_entry_kept_twice_is_found():
    g = pd.DataFrame([row(663078, 27, 39.5, -98.5, 39.5, -98.4, 2.82, 500, 1, om=7), row(624625, 27, 39.5, -98.5, 39.5, -98.4, 2.82, 500, 1, om=-1), row(5, 60, 39.5, -98.5, 39.5, -98.4, 2.82, 500, 1, om=-1)])
    assert L.doubles(g) == {1: 663078}


def test_chains_follow_the_tornado_across_a_county_line():
    g = pd.DataFrame([row(1, 0, 39.0, -90.0, 39.1, -89.9, 8, 100, 1, county=1), row(2, 5, 39.1, -89.9, 39.2, -89.8, 8, 100, 1, county=2), row(3, 5, 38.0, -89.9, 38.1, -89.8, 8, 100, 1, county=3)])
    a = L.chain(g)
    assert a[0] == a[1] != a[2]
