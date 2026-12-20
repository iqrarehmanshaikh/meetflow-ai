"""Resolve a small set of explicit deadline expressions against the meeting date."""
from datetime import date,datetime,timedelta
import re
MONTHS="January February March April May June July August September October November December".split()
WEEKDAYS="Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split()

def resolve_deadline(evidence:str,anchor:date) -> date|None:
    iso=re.search(r"\b(\d{4}-\d{2}-\d{2})\b",evidence)
    if iso:
        try: return date.fromisoformat(iso.group(1))
        except ValueError: return None
    month=re.search(r"\b("+"|".join(MONTHS)+r")\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b",evidence,re.I)
    if month:
        try:
            m=next(i+1 for i,n in enumerate(MONTHS) if n.lower()==month.group(1).lower())
            d=date(int(month.group(3) or anchor.year),m,int(month.group(2)))
            if not month.group(3) and d<anchor: d=d.replace(year=d.year+1)
            return d
        except ValueError: return None
    if re.search(r"\btomorrow\b",evidence,re.I): return anchor+timedelta(days=1)
    weekday=re.search(r"\b(?:by|on|due)\s+("+"|".join(WEEKDAYS)+r")\b",evidence,re.I)
    if weekday:
        target=next(i for i,n in enumerate(WEEKDAYS) if n.lower()==weekday.group(1).lower())
        return anchor+timedelta(days=(target-anchor.weekday())%7)
    return None
