'use strict';
const $ = id => document.getElementById(id);
const sections = ['Nepal','Japan','World','Business'];
const langNames = {ne:'नेपाली',en:'English',ja:'日本語'};
const storageKey = 'yomira-saved-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch {}
let data = {articles:[],sources:[],calendar:null,updatedAt:null};
let section = 'Today', onlySaved = false, displayLimit = 30, busy = false;
const repo = String(window.YOMIRA_REPOSITORY || '');
const remote = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) && repo !== 'OWNER/REPO'
  ? 'https://raw.githubusercontent.com/' + repo + '/yomira-data/news.json' : null;
function node(tag, cls, value) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (value !== undefined) el.textContent = value;
  return el;
}
function safeURL(value) {
  try { const u = new URL(value); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null; } catch { return null; }
}
function articleLink(a, label, cls) {
  const link = node('a', cls, label); const url = safeURL(a.url);
  if (url) { link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  return link;
}
function timeIn(zone, options, date = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {timeZone:zone,...options}).format(date);
}
function localDay(zone, date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
function clocks() {
  for (const [prefix,zone] of [['tokyo','Asia/Tokyo'],['kathmandu','Asia/Kathmandu']]) {
    $(prefix+'-time').textContent = timeIn(zone,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    $(prefix+'-date').textContent = timeIn(zone,{weekday:'short',day:'numeric',month:'short'});
  }
  $('edition-date').textContent = timeIn('Asia/Tokyo',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const cal = data.calendar;
  $('nepali-date').textContent = cal?.nepalDay === localDay('Asia/Kathmandu') && cal.bs ? cal.bs : 'नेपाली पात्रो —';
  const valid = cal?.calculatedAt && Date.now() - Date.parse(cal.calculatedAt) < 3600000;
  $('tithi').textContent = valid && cal.tithi ? 'तिथि: ' + cal.tithi + ' · अनुमानित' : 'तिथि —';
}




function fmtPublished(a) {
  if (!a.publishedAt) return 'Date unavailable';

  const d = new Date(a.publishedAt);
  if (isNaN(d)) return 'Date unavailable';

  const minutes = Math.max(
    0, Math.floor((Date.now() - d.getTime()) / 60000)
  );

  let ago;

  if (minutes < 1) {
    ago = 'Just now';
  } else if (minutes < 60) {
    ago = minutes + (minutes === 1 ? ' minute ago' : ' minutes ago');
  } else if (minutes < 1440) {
    const hours = Math.floor(minutes / 60);
    ago = hours + (hours === 1 ? ' hour ago' : ' hours ago');
  } else {
    const days = Math.floor(minutes / 1440);
    ago = days + (days === 1 ? ' day ago' : ' days ago');
  }

  const exactTime = timeIn('Asia/Tokyo', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }, d);

  return exactTime + ' JST · ' + ago;
}


function saveButton(a) {
  const button = node('button','save',saved[a.id] ? '♥' : '♡');
  button.type='button';
  button.setAttribute('aria-label',saved[a.id]?'Remove saved article':'Save article');
  button.setAttribute('aria-pressed',String(!!saved[a.id]));
  button.addEventListener('click',()=>{
    if (saved[a.id]) delete saved[a.id]; else saved[a.id]=a;
    try {localStorage.setItem(storageKey,JSON.stringify(saved));} catch {}
    render();
  });
  return button;
}
function categoryLine(a,lead) {
  const div = node('div',lead?'lead-top':'story-top');
  div.append(node('span','category',a.section),saveButton(a));return div;
}
function metadata(a) {
  const div=node('div','meta');
  div.append(node('span',null,a.source),node('span',null,'·'),node('span',null,fmtPublished(a)),node('span',null,'·'),node('span',null,langNames[a.language]||a.language));return div;
}
function imageFor(a,cls) {
  const url=safeURL(a.image);
  if (!url) return null;
  const img=node('img',cls); img.src=url;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
  img.addEventListener('error',()=>img.remove(),{once:true});return img;
}
function story(a,lead=false) {
  const article=node('article',lead?'lead':'story');
  const inner=lead?article:node('div','story-text');
  const picture=imageFor(a,lead?'lead-image':null);
  if(lead&&picture) article.append(picture);
  inner.append(categoryLine(a,lead));
  const heading=node('h3'); heading.append(articleLink(a,a.title));inner.append(heading,metadata(a));
  if(lead) inner.append(articleLink(a,'Read original story ↗','read'));
  else {article.append(inner);if(picture) article.append(picture);}
  return article;
}
function sortArticles(items) {return [...items].sort((a,b)=>(Date.parse(b.publishedAt||'')||0)-(Date.parse(a.publishedAt||'')||0));}
function filtered() {
  const q=$('search').value.trim().toLocaleLowerCase();
  const lang=$('language').value;
  let items=onlySaved?Object.values(saved):data.articles;
  return sortArticles(items.filter(a=>(section==='Today'||onlySaved||a.section===section)&&(lang==='all'||a.language===lang)&&(!q||[a.title,a.source,a.section].join(' ').toLocaleLowerCase().includes(q))));
}
function selectSection(value) {
  section=value;onlySaved=false;displayLimit=30;render();
}
function emptyState(title,copy) {
  const outer=node('div','empty'); const cover=node('img');cover.src='logo.png';cover.alt='';
  const content=node('div');content.append(node('h3',null,title),node('p',null,copy));outer.append(cover,content);return outer;
}
function render() {
  $('saved-count').textContent=Object.keys(saved).length?String(Object.keys(saved).length):'';
  $('saved-button').setAttribute('aria-pressed',String(onlySaved));
  document.querySelectorAll('[data-section]').forEach(b=>b.setAttribute('aria-pressed',String(!onlySaved&&b.dataset.section===section)));
  $('section-title').textContent=onlySaved?'Saved stories':section==='Today'?"Today's briefing":section+' news';
  const root=$('news');root.replaceChildren();
  const items=filtered();
  if(!items.length) {
    root.append(emptyState(onlySaved?'Your reading list is empty':data.articles.length?'No matching stories':'A fresh edition is on its way.',
      onlySaved?'Tap the heart beside an article to save it on this device.':data.articles.length?'Try a different language or search term.':'News will appear here after the first successful GitHub feed update.'));
    return;
  }
  if(section==='Today'&&!onlySaved&&!$('search').value.trim()&&$('language').value==='all') {
    const lead=items.find(a=>a.section==='Nepal')||items[0];
    const otherSections=['Japan','World','Business'];
    const right=otherSections.map(s=>items.find(a=>a.section===s&&a.id!==lead.id)).filter(Boolean);
    if(right.length<3) for(const a of items) if(a.id!==lead.id&&!right.some(b=>b.id===a.id)&&right.length<3) right.push(a);
    const grid=node('div','briefing');grid.append(story(lead,true));
    const side=node('div','side');right.forEach(a=>side.append(story(a)));grid.append(side);root.append(grid);
    const used=new Set([lead.id,...right.map(a=>a.id)]);
    const cols=node('div','columns');
    sections.forEach(s=>{
      const matches=items.filter(a=>a.section===s&&!used.has(a.id));if(!matches.length)return;
      const col=node('section','column');col.append(node('h2',null,s));matches.slice(0,5).forEach(a=>col.append(story(a)));
      const more=node('button','section-link','More '+s+' news ↗');more.onclick=()=>selectSection(s);col.append(more);cols.append(col);
    });root.append(cols);
  } else {
    const grid=node('div','list-grid');items.slice(0,displayLimit).forEach(a=>grid.append(story(a)));root.append(grid);
    if(items.length>displayLimit){const more=node('button','load-more','Load more');more.onclick=()=>{displayLimit+=30;render();};root.append(more);}
  }
}
function updateSources() {
  const panel=$('sources');panel.replaceChildren();
  if(!data.sources.length){panel.append(node('p',null,'Feed status will appear after the first sync.'));return;}
  data.sources.forEach(s=>{
    const row=node('div','source-line');row.append(node('strong',null,s.name+' · '+s.section),node('span',null,s.status==='ok'?s.count+' articles':s.status));panel.append(row);
  });
}
function setNotice(message) { $('feed-notice').textContent=message||'';$('feed-notice').hidden=!message; }
async function load(manual=false) {
  if(busy)return;
  busy=true;$('refresh').disabled=true;
  try {
    const url=remote || './news.json';
    const response=await fetch(url+(manual?'?refresh='+Date.now():''),{cache:'no-cache'});
    if(!response.ok)throw Error('HTTP '+response.status);
    const result=await response.json();
    if(!Array.isArray(result.articles))throw Error('Invalid news data');
    data=result;updateSources();clocks();render();
    if(!remote)setNotice('Setup: edit news/config.js with your GitHub owner/repository, then run the Yomira workflow.');
    else if(!data.updatedAt)setNotice('No feed update has succeeded yet.');
    else if(Date.now()-Date.parse(data.updatedAt)>3600000)setNotice('The latest feed snapshot is over an hour old. It may be delayed.');
    else if(data.sources.some(s=>s.status!=='ok'))setNotice('Some sources could not be refreshed. Available stories are still shown.');
    else setNotice('');
    $('updated').textContent=data.updatedAt?'Updated '+timeIn('Asia/Tokyo',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'},new Date(data.updatedAt))+' JST':'Awaiting first update';
  } catch(err) {
    setNotice(data.articles.length?'Refresh failed. Showing the last available edition.':'News data is unavailable. Check the workflow and repository name, then refresh.');
    $('updated').textContent=data.updatedAt?'Last available edition':'Not connected';
    render();
  } finally {busy=false;$('refresh').disabled=false;}
}
document.querySelectorAll('[data-section]').forEach(b=>b.onclick=()=>selectSection(b.dataset.section));
$('saved-button').onclick=()=>{onlySaved=!onlySaved;displayLimit=30;render();};
$('language').onchange=()=>{displayLimit=30;render();};
$('search').oninput=()=>{displayLimit=30;render();};
$('refresh').onclick=()=>load(true);
$('sources-button').onclick=()=>{const open=$('sources').hidden;$('sources').hidden=!open;$('sources-button').setAttribute('aria-expanded',String(open));};
clocks();setInterval(clocks,1000);load();setInterval(load,5*60*1000);
