import concurrent.futures
import json
import re
import subprocess
import urllib.parse
import urllib.robotparser
import xml.etree.ElementTree as XML
from html.parser import HTMLParser

SITE = 'https://buildemics-directory-neon.vercel.app'
BOTS = ['OAI-SearchBot', 'ChatGPT-User', 'Googlebot', 'PerplexityBot']


class Document(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.canonical = []
        self.metadata = {}
        self.structured = []
        self.body = []
        self.mode = ''
        self.feed(source)

    def handle_starttag(self, tag, attributes):
        props = dict(attributes)
        if tag == 'link' and props.get('rel') == 'canonical':
            self.canonical.append(props.get('href'))
        if tag == 'meta':
            self.metadata[props.get('property', props.get('name'))] = props.get('content')
        if tag in ('script', 'style'):
            self.mode = 'jsonld' if props.get('type') == 'application/ld+json' else 'skip'

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.mode = ''

    def handle_data(self, data):
        if self.mode == 'jsonld':
            self.structured.append(json.loads(data))
        elif not self.mode:
            self.body.append(data)


def get(path, user_agent='Buildemics readiness audit'):
    result = subprocess.run(
        ['curl','-4','--max-time','18','--retry','2','--retry-all-errors','-sS',
         '-A', user_agent,'-w','\n%{http_code}\t%{content_type}',path if path.startswith('https://') else SITE + path],
        capture_output=True, check=True,
    )
    body, header = result.stdout.rsplit(b'\n',1)
    code, content_type = header.decode().split('\t',1)
    assert code == '200', (path, user_agent, code)
    return body, content_type


def text(path, user_agent='Buildemics readiness audit'):
    return get(path,user_agent)[0].decode()


def directory(**query):
    return json.loads(text('/api/directory?' + urllib.parse.urlencode(query)))['students']


students = directory()
sample = next(student for student in students if student['displayName']=='Anika Mehta (Sample)')
slug = sample['slug']
profile_path = '/students/' + slug
canonical = SITE + profile_path
public_urls = {SITE + '/students/' + student['slug'] for student in students}
samples = [student for student in students if student['displayName'].endswith('(Sample)')]
assert len(samples) >= 8
assert any(student['displayName'] == 'Yash Pillai (Sample)' and student['isBuildemicsResearcher'] for student in samples)
flags = [student['isBuildemicsResearcher'] for student in students]
assert flags == sorted(flags, reverse=True)

with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    robots, sitemap, llms, listing = list(pool.map(text, ('/robots.txt','/sitemap.xml','/llms.txt','/students')))

rules = urllib.robotparser.RobotFileParser()
rules.parse(robots.splitlines())
sitemap_urls = {item.text for item in XML.fromstring(sitemap).iter() if item.tag.endswith('}loc')}
assert public_urls <= sitemap_urls
assert all(url in llms for url in public_urls)
assert SITE+'/sitemap.xml' in robots and SITE+'/students' in llms
assert all(student['displayName'] in ' '.join(Document(listing).body) for student in students)
assert all(rules.can_fetch(bot,canonical) and not rules.can_fetch(bot,SITE+'/api/directory') for bot in BOTS)
assert not rules.can_fetch('GPTBot',canonical)


def crawler_read(bot):
    source = text(profile_path,bot)
    html = Document(source)
    assert sample['displayName'] in ' '.join(html.body)
    assert 'Does tree canopy keep city streets cooler?' in ' '.join(html.body)
    assert html.canonical == [canonical]
    assert 'noindex' not in (html.metadata.get('robots') or '').lower()
    person = next(item['mainEntity'] for item in html.structured if item.get('@type')=='ProfilePage')
    assert person['@type'] == 'Person'
    assert person['name'] == sample['displayName'] and person['url'] == canonical
    assert not any(key in person for key in ('email','telephone','address'))
    return {'agent':bot,'serverRendered':True,'canonical':True,'personJsonLd':True}


with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    bot_checks = list(pool.map(crawler_read,BOTS))

social = Document(text(profile_path)).metadata
image, image_type = get(social['og:image'])
assert image[:8] == b'\x89PNG\r\n\x1a\n' and 'image/png' in image_type
dimensions = [int.from_bytes(image[16:20],'big'),int.from_bytes(image[20:24],'big')]
assert dimensions == [1200,630]

searches = {
  'semantic paraphrase': ({'q':'Who investigated whether shade from trees keeps city streets cooler?'},'anika-mehta'),
  'exact skill': ({'q':'Archival research'},'kiara-malik'),
  'skill filter': ({'skill':'Python'},'asha-rao'),
  'no-match filter': ({'skill':'Water sampling'},None),
  'subject and grade': ({'subject':'Geography','grade':'11'},'anika-mehta'),
  'project filter': ({'project':'Keyboard-first library catalogue'},'riya-desai'),
}
search_results = {}
for name,(query,expected) in searches.items():
    hits = directory(**query)
    search_results[name] = [hit['displayName'] for hit in hits]
    assert any(hit['slug'].startswith(expected) for hit in hits) if expected else not hits
print(json.dumps({
  'sampleCount':len(samples),'profile':canonical,'crawlers':bot_checks,'allProfilesInSitemap':True,
  'allProfilesInLlmsTxt':True,'allCardsInInitialHtml':True,'robotsBlocksPrivateApi':True,'gptBotTrainingOptOut':True,
  'shareImageSize':dimensions,'searches':search_results,
},indent=2))
