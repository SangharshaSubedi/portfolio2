"""Fetch public feed headlines and source links. No article-body scraping."""
import argparse
import concurrent.futures
import datetime as dt
import email.utils
import hashlib
import html
from html.parser import HTMLParser
import json
import pathlib
import re
import sys
import unicodedata
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

HERE = pathlib.Path(__file__).resolve().parent
UTC = dt.timezone.utc
MAX_BYTES = 4 * 1024 * 1024

class Plain(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
    def handle_data(self, d):
        self.parts.append(d)

def clean(text):
    p = Plain()
    try:
        p.feed(text or "")
        return " ".join(html.unescape(" ".join(p.parts)).split())
    except Exception:
        return ""

def lname(tag):
    return tag.rsplit("}", 1)[-1]

def find_text(el, *names):
    for name in names:
        for child in el:
            if lname(child.tag) == name:
                result = "".join(child.itertext()).strip()
                if result:
                    return result
    return ""

def canonical(url, base):
    p = urllib.parse.urlsplit(urllib.parse.urljoin(base,url))
    if p.scheme not in ("http","https") or not p.hostname or p.username or p.password:
        return ""
    query = [(k,v) for k,v in urllib.parse.parse_qsl(p.query,keep_blank_values=True)
             if not k.lower().startswith("utm_") and k.lower() not in ("fbclid","gclid")]
    return urllib.parse.urlunsplit((p.scheme,p.netloc,p.path,urllib.parse.urlencode(query),""))

def stamp(s):
    if not s:
        return None
    try:
        d = email.utils.parsedate_to_datetime(s)
    except (ValueError,TypeError,OverflowError):
        try:
            d = dt.datetime.fromisoformat(s.replace("Z","+00:00"))
        except (ValueError,TypeError):
            return None
    if d.tzinfo is None:
        return None
    return d.astimezone(UTC).isoformat(timespec="seconds")

def parse_feed(raw, config):
    # Public RSS/Atom has no need for DTDs or entities.
    if re.search(br"<!\s*(DOCTYPE|ENTITY)", raw, re.I):
        raise ValueError("DTD/entity declarations not allowed")
    xml = ET.fromstring(raw)
    result = []
    for entry in xml.iter():
        if lname(entry.tag) not in ("item","entry"):
            continue
        title = clean(find_text(entry,"title"))
        link = ""
        for child in entry:
            if lname(child.tag) == "link":
                if child.attrib.get("rel","alternate") != "alternate":
                    continue
                link = child.attrib.get("href") or child.text or ""
                if link.strip():
                    break
        url = canonical(link.strip(),config["url"])
        if not title or not link.strip() or not url:
            continue
        published = stamp(find_text(entry,"pubDate","published","date","updated"))
        item = {"id":hashlib.sha256(url.encode()).hexdigest()[:24],
                "title":title,"url":url,"source":config["name"],"section":config["section"],
                "language":config["language"],"publishedAt":published}
        # Disabled unless you have permission for a source's image display.
        if config.get("allowImages",False):
            for media in entry.iter():
                kind = lname(media.tag)
                if kind == "thumbnail" or (kind in ("enclosure","content") and
                    (media.attrib.get("type","").startswith("image/") or media.attrib.get("medium")=="image")):
                    image = canonical(media.attrib.get("url",""),config["url"])
                    if image and media.attrib.get("url"):
                        item["image"] = image
                        break
        result.append(item)
    if not result:
        raise ValueError("no usable entries")
    return result[:55]

def fetch(config):
    try:
        req=urllib.request.Request(config["url"],headers={"User-Agent":"Yomira personal RSS reader/1.0","Accept":"application/rss+xml, application/atom+xml, application/xml, text/xml, */*"})
        with urllib.request.urlopen(req,timeout=18) as response:
            raw=response.read(MAX_BYTES+1)
        if len(raw)>MAX_BYTES:
            raise ValueError("feed exceeds limit")
        articles=parse_feed(raw,config)
        return articles,{"name":config["name"],"section":config["section"],"status":"ok","count":len(articles)}
    except Exception as exc:
        print(f'{config["name"]}: {type(exc).__name__}: {exc}',file=sys.stderr)
        return [],{"name":config["name"],"section":config["section"],"status":"unavailable","count":0}

def nepali_digits(s):
    return str(s).translate(str.maketrans("0123456789","०१२३४५६७८९"))

def calendar(now):
    nepal_day=now.astimezone(ZoneInfo("Asia/Kathmandu")).date()
    result={"nepalDay":nepal_day.isoformat(),"calculatedAt":now.isoformat(timespec="seconds"),"bs":None,"tithi":None}
    try:
        import nepali_datetime
        bs=nepali_datetime.date.from_datetime_date(nepal_day)
        months=["बैशाख","जेठ","असार","साउन","भदौ","असोज","कात्तिक","मंसिर","पुस","माघ","फागुन","चैत"]
        result["bs"]=nepali_digits(bs.year)+" "+months[bs.month-1]+" "+nepali_digits(bs.day)+" गते"
    except Exception as exc:
        print(f"Nepali calendar unavailable: {exc}",file=sys.stderr)
    try:
        import astronomy
        midnight = dt.datetime.combine(nepal_day, dt.time.min, tzinfo=ZoneInfo("Asia/Kathmandu")).astimezone(UTC)
        observer = astronomy.Observer(27.7172, 85.3240, 1400)
        start = astronomy.Time.Parse(midnight.strftime("%Y-%m-%dT%H:%M:%SZ"))
        sunrise = astronomy.SearchRiseSet(astronomy.Body.Sun, observer, astronomy.Direction.Rise, start, 1.0)
        phase = astronomy.MoonPhase(sunrise)
        i=int((phase%360)//12)
        names=["प्रतिपदा","द्वितीया","तृतीया","चतुर्थी","पञ्चमी","षष्ठी","सप्तमी","अष्टमी","नवमी","दशमी","एकादशी","द्वादशी","त्रयोदशी","चतुर्दशी"]
        result["tithi"]=("शुक्ल " if i<15 else "कृष्ण ")+(names[i%15] if i%15<14 else ("पूर्णिमा" if i<15 else "औंसी"))
    except Exception as exc:
        print(f"Tithi unavailable: {exc}",file=sys.stderr)
    return result

def fingerprint(a):
    return re.sub(r"[^\w]+","",unicodedata.normalize("NFKC",a["title"]).casefold())

def merge(fresh,old,configs,statuses,now):
    cutoff=now-dt.timedelta(days=3)
    enabled={c["name"] for c in configs}
    failed={s["name"] for s in statuses if s["status"]!="ok"}
    candidates=list(fresh)
    for a in old:
        if a.get("source") not in enabled:
            continue
        # Retain recent dated articles; undated ones only if that source is down.
        date=a.get("publishedAt")
        try: recent=bool(date and dt.datetime.fromisoformat(date)>=cutoff)
        except (ValueError,TypeError): recent=False
        if recent or (not date and a.get("source") in failed):
            candidates.append(a)
    unique=[]; ids=set(); titles=set()
    for a in sorted(candidates,key=lambda x:x.get("publishedAt") or "",reverse=True):
        f=fingerprint(a)
        if a["id"] in ids or f in titles:
            continue
        ids.add(a["id"]); titles.add(f);unique.append(a)
    # Balance the news sections so more prolific feeds do not crowd them out.
    output=[]
    for section in ("Nepal","Japan","World","Business"):
        output.extend([a for a in unique if a["section"]==section][:100])
    return sorted(output,key=lambda a:a.get("publishedAt") or "",reverse=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=pathlib.Path,required=True)
    parser.add_argument("--previous",type=pathlib.Path)
    args=parser.parse_args()
    configs=json.loads((HERE/"feeds.json").read_text())
    previous={}
    if args.previous and args.previous.exists():
        previous=json.loads(args.previous.read_text())
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        results=list(executor.map(fetch,configs))
    fresh=[a for articles,_ in results for a in articles]
    statuses=[s for _,s in results]
    now=dt.datetime.now(UTC)
    if not fresh:
        print("All sources failed; keeping prior edition.",file=sys.stderr)
        # Do not replace previously published data with a blank edition.
        return 1
    payload={"version":1,"updatedAt":now.isoformat(timespec="seconds"),
             "articles":merge(fresh,previous.get("articles",[]),configs,statuses,now),
             "sources":statuses,"calendar":calendar(now)}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    temp=args.output.with_suffix(".tmp")
    temp.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    temp.replace(args.output)
    print(f"Collected {len(payload['articles'])} articles")
    return 0
if __name__=="__main__":
    raise SystemExit(main())
