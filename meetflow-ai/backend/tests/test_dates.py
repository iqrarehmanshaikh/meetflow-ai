from datetime import date
from backend.app.dates import resolve_deadline
def test_explicit_deadlines():
    anchor=date(2026,12,20)
    assert resolve_deadline("due 2027-01-05",anchor)==date(2027,1,5)
    assert resolve_deadline("by Friday",anchor)==date(2026,12,25)
    assert resolve_deadline("tomorrow",anchor)==date(2026,12,21)
    assert resolve_deadline("by January 5",anchor)==date(2027,1,5)
    assert resolve_deadline("soon",anchor) is None
