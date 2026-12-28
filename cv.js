'use strict';
const $=id=>document.getElementById(id);
function el(tag,text,cls){
 const node=document.createElement(tag);
 if(text!==undefined)node.textContent=text;
 if(cls)node.className=cls;
 return node;
}
function button(label,fn,cls='',title=''){
 const b=el('button',label,cls);
 b.onclick=fn;
 if(title){b.title=title;b.setAttribute('aria-label',title);}
 return b;
}
function dialog(title,...nodes){
 $('modalTitle').textContent=title;
 $('body').replaceChildren(...nodes);
 if(!$('modal').open)$('modal').showModal();
}
const closeModal=()=>$('modal').close();
$('close').onclick=closeModal;
let timer;
function message(s){
 clearTimeout(timer);$('toast').hidden=false;$('toast').textContent=s;
 timer=setTimeout(()=>$('toast').hidden=true,5200);
}
const personal='Full name|Professional headline|City|Country|Email|Phone|LinkedIn|Portfolio|GitHub|Google Scholar|ORCID';
const dates='Start date|End date';
const project='Title|Role|Organization or lab|Supervisor|Team size|'+dates+'|Tools|Methods|Personal contribution|Results|Project URL|Repository URL';
const activity='Position|Organization|Membership type|Location|'+dates+'|Activities and outcomes';
const award='Title|Issuer|Issue date|Expiry date|Credential ID|Verification URL|Duration|Rank|Award criteria|Description';
const spec={
 summary:['Professional Summary','Summary','Use two or three sentences. Name your field, a demonstrated skill and the role you want.'],
 education:['Education','Degree or examination|Subject or group|Institution|Board|Location|Start date|End date|Expected graduation|GPA or CGPA|Scale|Distinction|Thesis|Supervisor|Relevant courses','Start with your latest qualification. Enter an expected graduation date if you are still studying.'],
 skills:['Technical Skills','Category|Skills','Group skills by topic. Use the names of tools you can demonstrate.'],
 work:['Work Experience','Job title|Employer|Employment type|Location|Work mode|'+dates+'|Responsibilities|Achievements|URL','Include internships here. Start each bullet with an action, then give the result.'],
 projects:['Projects',project,'Describe your own contribution and how you tested the result.'],
 research:['Research Experience',project,'Name your methods and include test conditions for quantitative results.'],
 publications:['Publications and Presentations','Authors|Title|Publication type|Journal or conference|Location|Date|Volume|Issue|Pages|DOI or URL|Presentation type|Status','Keep authors in order. Distinguish a presentation from a published paper.'],
 leadership:['Leadership',activity,'Describe the event, your role and the outcome.'],
 volunteer:['Volunteering',activity,'Explain who benefited and what you contributed.'],
 membership:['Professional Memberships',activity,'Include relevant societies and your membership level.'],
 certificates:['Certifications and Training',award,'Include relevant credentials and a public verification link if available.'],
 awards:['Honors and Awards',award,'If known, give the selection criteria or your ranking.'],
 languages:['Languages','Language|Proficiency','Use a level you can demonstrate in an interview.'],
 references:['References','Name|Title|Organization|Relationship|Email|Phone','Include only when requested and with permission. Enable this section to print it.'],
 custom:['Additional Information','Entry title|'+dates+'|Text|Bullets|URL','Add relevant material that does not fit another section.']
};
const section=k=>({k,title:spec[k][0],hidden:k==='references',entries:[{}]});
const blank=()=>({person:{},links:[],target:{},sections:Object.keys(spec).filter(k=>k!=='custom').map(section)});
let data=blank(),active='',dirty=false,sheets=[],badLinks=[],badChars=[],missing='';
const opened=new Set();
const choices={'Experience level':['Student','Recent graduate','Experienced professional'],'Page preference':['Automatic (1–2 pages)','Aim for one page','Allow two pages'],'Work mode':['On-site','Hybrid','Remote'],'Status':['In preparation','Submitted','Accepted','In press','Published','Presented'],'Summary heading':['Professional Summary','Career Objective']};
const multiline=['Job description','Summary','Responsibilities','Achievements','Personal contribution','Results','Activities and outcomes','Description','Text','Bullets','Skills','Methods','Relevant courses'];
const hints={'Full name':'Your full name','Professional headline':'Mechanical Engineering Student','Phone':'+880…','Email':'name@example.com','Start date':'Jan 2025','End date':'Dec 2026 or Present','Expected graduation':'Dec 2028','GPA or CGPA':'3.65','Scale':'4.00','Skills':'SOLIDWORKS, AutoCAD, MATLAB','Category':'CAD and simulation','Degree or examination':'BSc, Diploma, HSC or SSC','Summary':'What have you done, and how does it fit the role?','Job description':'Paste the posting to compare relevant terms locally.','Achievements':'Reduced setup time by redesigning a fixture…','Title':'Enter title','Proficiency':'Native, professional working, B2…'};
const bulletFields=['Responsibilities','Achievements','Personal contribution','Results','Activities and outcomes','Bullets'];
function fields(obj,keys){
 const grid=el('div',undefined,'grid');
 for(const key of keys.split('|')){
   const multi=multiline.includes(key);
   const label=el('label',key+(bulletFields.includes(key)?' · one bullet per line':''),multi||key==='Professional headline'||key==='Full name'||keys===key?'wide':'');
   const input=el(choices[key]?'select':multi?'textarea':'input');
   if(choices[key]){
     input.add(new Option('Choose…',''));
     for(const choice of choices[key])input.add(new Option(choice,choice));
   }else{
     input.placeholder=hints[key]||(key.includes('URL')?'https://…':'');
     input.autocomplete='off';
     if(key==='Email')input.type='email';
     if(key==='Phone')input.type='tel';
     input.spellcheck=false;
   }
   input.value=obj[key]||'';
   input.oninput=()=>{
     obj[key]=input.value;
     if(obj===data.person&&['Full name','Email','Phone'].includes(key))matchProfiles(input.value,label);
     if(key==='Summary heading'){
       const sec=data.sections.find(s=>s.k==='summary');sec.title=input.value||spec.summary[0];
       label.closest('details').querySelector('summary span').textContent=sec.title;
     }
     if(key==='Section heading')label.closest('details').querySelector('summary span').textContent=input.value||'Additional Information';
     changed();
   };
   label.append(input);grid.append(label);
 }
 return grid;
}
function panel(parent,title,open=true){
 const d=el('details'),summary=el('summary'),inner=el('div',undefined,'inner');
 summary.append(el('span',title));d.append(summary,inner);d.open=open;parent.append(d);return inner;
}
function reorder(array,i,refresh,what){
 const controls=el('div',undefined,'actions');
 for(const offset of [-1,1]){
   const b=button(offset===1?'↓':'↑',()=>{
     [array[i],array[i+offset]]=[array[i+offset],array[i]];
     refresh(i+offset);
   },'','Move '+what+(offset===1?' down':' up'));
   b.disabled=!array[i+offset];controls.append(b);
 }
 return controls;
}
function populated(obj){return Object.values(obj).some(v=>typeof v==='string'&&v.trim());}
function contactUI(){
 $('contact').replaceChildren();$('private').replaceChildren();
 const inner=panel($('contact'),'Contact information');
 const matches=el('div');matches.id='matches';
 const grid=fields(data.person,personal);
 matches.className='wide';grid.children[0].after(matches);
 inner.append(el('p','Full name and either email or phone are required for download.'),grid);
 const extra=el('div');
 function links(){
   extra.replaceChildren();
   data.links.forEach((obj,i)=>{
     extra.append(fields(obj,'Link label|URL'),button('Remove link',()=>{data.links.splice(i,1);links();changed();},'danger'));
   });
 }
 links();inner.append(extra,button('+ Add another link',()=>{data.links.push({});links();extra.querySelectorAll('input')[data.links.length*2-2].focus();}));
 const box=panel($('private'),'Application details · private',false);
 box.append(el('p','These details guide the suggestions and stay off the PDF.'),fields(data.target,'Target role|Target employer|Experience level|Page preference|Job description'));
}
function sectionsUI(focus=-1){
 $('sections').replaceChildren();
 data.sections.forEach((sec,i)=>{
   const box=panel($('sections'),sec['Section heading']||sec.title,opened.has(sec));
   const details=box.parentNode;
   details.ontoggle=()=>{if(details.isConnected)details.open?opened.add(sec):opened.delete(sec);};
   const tag=el('small',sec.hidden?'Hidden':'');details.querySelector('summary').append(tag);
   const repaint=(j=i)=>{opened.add(sec);sectionsUI(j);changed();};
   const row=el('div',undefined,'bar');
   const visible=el('input');visible.type='checkbox';visible.checked=!sec.hidden;
   const label=el('label','Include in CV');label.prepend(visible);
   visible.onchange=()=>{sec.hidden=!visible.checked;tag.textContent=sec.hidden?'Hidden':'';changed();};
   row.append(label,reorder(data.sections,i,repaint,'section'));
   box.append(row,el('p',spec[sec.k][2],'hint'));
   if(sec.k==='custom'){
     box.append(fields(sec,'Section heading'),button('Delete section',()=>{
       if(!confirm('Delete this custom section and all its entries?'))return;
       opened.delete(sec);data.sections.splice(i,1);sectionsUI();changed();
     },'danger'));
   }
   if(sec.k==='summary')box.append(fields(sec.entries[0],'Summary heading'));
   const entries=el('div');
   function showEntries(){
     entries.replaceChildren();
     sec.entries.forEach((obj,j)=>{
       const article=el('div',undefined,'entry');
       if(sec.k!=='summary'){
         const actions=reorder(sec.entries,j,()=>{showEntries();changed();},'entry');
         actions.append(button('Remove',()=>{
           if(populated(obj)&&!confirm('Remove this entry?'))return;
           sec.entries.splice(j,1);if(!sec.entries.length)sec.entries.push({});
           showEntries();changed();
         },'danger'));
         const bar=el('div',undefined,'bar');bar.append(el('strong','Entry '+(j+1)),actions);article.append(bar);
       }
       article.append(fields(obj,spec[sec.k][1]));entries.append(article);
     });
   }
   showEntries();box.append(entries);
   if(sec.k!=='summary')box.append(button('+ Add entry',()=>{sec.entries.push({});showEntries();entries.lastChild.querySelector('input,textarea').focus();changed();}));
 });
 if(focus>=0)$('sections').children[focus].scrollIntoView({block:'nearest'});
}
$('newSection').onclick=()=>{
 const sec=section('custom');data.sections.push(sec);opened.add(sec);
 sectionsUI(data.sections.length-1);$('sections').lastChild.querySelector('.grid input').focus();changed();
};
const clean=s=>(s||'').trim().normalize('NFC');
const join=(arr,sep='  |  ')=>arr.map(clean).filter(Boolean).join(sep);
function build(){
 badLinks=[];
 const groups=[];
 let group=[];
 const add=(s,props={})=>{if(clean(s))group.push({value:clean(s),...props});};
 function link(raw,label=''){
   const v=clean(raw);
   if(!v)return;
   let dest=v;
   if(/^10\.\d{4,9}\//.test(v))dest='https://doi.org/'+v;
   else if(!/^https?:\/\//i.test(v))dest='https://'+v;
   try{
     const u=new URL(dest);
     if(!/^https?:$/i.test(u.protocol)||!u.hostname.includes('.')||u.username||u.password||/\s/.test(v)||/^(?!https?:)[a-z]+:/i.test(v))throw Error();
     add((label?label+': ':'')+v,{url:u.href});
   }catch{badLinks.push(v);add(v);}
 }
 const p=data.person;
 add(p['Full name'],{size:24,font:1});add(p['Professional headline'],{size:12,font:1});
 add(join([join([p.City,p.Country],', '),p.Phone,p.Email]),{email:clean(p.Email),phone:clean(p.Phone)});
 for(const label of ['LinkedIn','Portfolio','GitHub','Google Scholar','ORCID'])link(label==='ORCID'&&/^\d{4}-/.test(p[label])?'https://orcid.org/'+p[label]:p[label],label);
 data.links.forEach(l=>link(l.URL,l['Link label']));
 if(group.length)groups.push(group);
 for(const sec of data.sections){
   if(sec.hidden)continue;
   let first=true;
   for(const obj of sec.entries){
     group=[];
     const v=k=>clean(obj[k]);
     const list=(keys,sep)=>join(keys.split('|').map(v),sep);
     const prefix=(key,label=key)=>v(key)?label+': '+v(key):'';
     const date=list('Start date|End date',' – ');
     const heading=(value,d=date)=>add(value||d,{date:value?d:'',font:1,size:11.5});
     const sub=value=>add(value,{font:serifs[2]?2:0});
     function bullets(...keys){
       for(const k of keys)for(const line of v(k).split('\n'))add(line.replace(/^\s*[-•*]\s+/,''),{bullet:true});
     }
     switch(sec.k){
       case 'summary':add(v('Summary'));break;
       case 'education':
         heading(list('Degree or examination|Subject or group',', '),v('Expected graduation')?join([v('Start date'),'Expected '+v('Expected graduation')],' – '):date);
         add(list('Institution|Board|Location',', '));
         add(join([v('GPA or CGPA')?(+v('Scale')===4?'CGPA ':'GPA ')+list('GPA or CGPA|Scale','/'):'',v('Distinction'),prefix('Relevant courses')]));
         add(join([prefix('Thesis'),prefix('Supervisor')]));break;
       case 'skills':add(list('Category|Skills',': '));break;
       case 'work':
         heading(v('Job title'));sub(list('Employer|Employment type|Location|Work mode'));bullets('Responsibilities','Achievements');link(v('URL'));break;
       case 'research':case 'projects':
         heading(v('Title'));sub(join([list('Role|Organization or lab'),prefix('Team size'),prefix('Supervisor'),v('Tools')]));
         add(prefix('Methods'));bullets('Personal contribution','Results');link(v('Project URL'));link(v('Repository URL'));break;
       case 'publications':
         add(join([v('Authors'),v('Title'),list('Publication type|Journal or conference|Location|Date',', '),join([prefix('Volume'),prefix('Issue'),prefix('Pages')],', '),list('Presentation type|Status')],'. '));
         link(v('DOI or URL'));break;
       case 'volunteer':case 'membership':case 'leadership':
         heading(list('Position|Organization'));sub(list('Membership type|Location'));bullets('Activities and outcomes');break;
       case 'certificates':case 'awards':
         heading(v('Title'),join([v('Issue date'),prefix('Expiry date','Expires')]));
         add(join([v('Issuer'),v('Duration'),prefix('Credential ID'),prefix('Rank')]));
         add(list('Award criteria|Description','. '));link(v('Verification URL'));break;
       case 'languages':add(list('Language|Proficiency',' – '));break;
       case 'references':add(list('Name|Title|Organization|Relationship|Email|Phone'));break;
       case 'custom':heading(v('Entry title'));add(v('Text'));bullets('Bullets');link(v('URL'));break;
     }
     if(group.length){
       if(first)group.unshift({value:(clean(sec['Section heading'])||sec.title).toUpperCase(),font:1,size:12,title:true});
       groups.push(group);first=false;
     }
   }
 }
 return groups;
}
function suggest(groups){
 const target=data.target;
 const text=groups.flat().map(t=>t.value).join(' ').toLowerCase();
 const tips=[];
 if(!clean(data.person['Professional headline'])&&clean(target['Target role']))tips.push('Consider a headline tailored to '+target['Target role']+'.');
 const bullets=groups.flat().filter(t=>t.bullet);
 if(bullets.some(t=>t.value.length>200))tips.push('Shorten long bullets to one action and one result.');
 else if(bullets.some(t=>/^(worked on|helped|responsible for|assisted)/i.test(t.value)))tips.push('Replace vague openings with your contribution. Try “Designed [part] using [tool] to achieve [result]”.');
 else if(bullets.length&&!bullets.some(t=>/\d/.test(t.value)))tips.push('If verified, include a measurement, time saved or team size in a bullet.');
 const stop=new Set('about after being candidate should would using required skills experience strong their working position description ability looking responsibilities applicants company other including candidates years knowledge excellent under through within'.split(' '));
 const words=(target['Job description']||'').toLowerCase().match(/[a-z][a-z+#.-]{4,}/g)||[];
 const terms=[...new Set(words.filter(w=>!stop.has(w)&&!text.includes(w)))].slice(0,3);
 if(terms.length)tips.push('Terms from the posting to consider only if accurate: '+terms.join(', ')+'.');
 if(!tips.length)tips.push(target['Experience level']==='Experienced professional'?'Put your most relevant work experience near the top.':'For a first CV, start with education, skills and a project you can explain.');
 $('advice').textContent=tips.slice(0,2).join(' ');
}
function render(){
 if(!serifs.length)return;
 const groups=build();
 [...$('sections').children].forEach((d,i)=>{
   const sec=data.sections[i];
   const count=sec.entries.filter(entry=>Object.keys(entry).some(k=>k!=='Summary heading'&&clean(entry[k]))).length;
   d.querySelector('summary small').textContent=sec.hidden?'Hidden':count?'Included · '+count:'';
 });
 sheets=compose(groups);
 const p=data.person,email=clean(p.Email),phone=clean(p.Phone);
 badChars=[...new Set(groups.flat().flatMap(t=>Array.from(t.value).filter(c=>!/\s/.test(c)&&!serifs[t.font||0].widths.has(c))))];
 missing=!clean(p['Full name'])?'Enter your full name.':!email&&!phone?'Add an email or phone number.':email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?'Check the email address.':phone&&phone.replace(/\D/g,'').length<6?'Check the phone number.':'';
 const warning=sheets.length>2?'Over two pages. Hide older entries or shorten bullets before downloading.':badChars.length?'Unsupported characters in this font: '+badChars.slice(0,8).join(' '):badLinks.length?'Check this link: '+badLinks[0]:sheets.length===2&&data.target['Page preference']==='Aim for one page'?'For one page, shorten the summary or remove less relevant entries.':'';
 $('warning').textContent=warning;
 $('count').textContent='A4 · '+sheets.length+(sheets.length===1?' page':' pages');
 if(groups.length)$('pages').replaceChildren(...sheets.map(pageSVG));
 else{
   const empty=el('div',undefined,'empty');
   empty.append(el('strong','Your CV starts here'),el('p','Enter your details to preview the page. Blank fields and unused sections stay out of the PDF.'));
   $('pages').replaceChildren(empty);
 }
 $('download').disabled=false;
 suggest(groups);
}
$('download').onclick=()=>{
 render();
 if(missing)return message(missing);
 if(sheets.length>2||badLinks.length||badChars.length)return message($('warning').textContent);
 try{
   const a=el('a');a.href=URL.createObjectURL(makePDF(sheets));
   a.download=(clean(data.person['Full name']).replace(/[^a-z0-9]+/gi,'-')||'My')+'-CV.pdf';
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 }catch(e){message(e.message);}
};
const storageKey='ruet.formkit.cv.v1';
function saved(){
 const profiles=JSON.parse(localStorage.getItem(storageKey)||'[]');
 return profiles.filter(p=>p.id&&p.data?.person&&Array.isArray(p.data.sections));
}
function persist(){
 if(!$('remember').checked)return;
 if(!active&&!['Full name','Email','Phone'].some(k=>clean(data.person[k]))){
   $('saveStatus').textContent='Enter your name or contact information to start saving.';return;
 }
 try{
   const list=saved();
   if(!active&&$('matches').childElementCount){
     $('saveStatus').textContent='A profile matches. Select it to restore, or finish typing and choose Save as new.';
     $('saveStatus').append(' ',button('Save as new',()=>{$('matches').replaceChildren();persist();}));
     return;
   }
   if(!active)active=Date.now()+'-'+Math.random().toString(36).slice(2);
   localStorage.setItem(storageKey,JSON.stringify([{id:active,data},...list.filter(p=>p.id!==active)]));
   dirty=false;$('saveStatus').textContent='Saved in this browser. Changes save automatically.';
 }catch{
   $('remember').checked=false;$('saveStatus').textContent='Storage unavailable or full. Changes are only in this tab.';
 }
}
function changed(){dirty=true;persist();render();}
$('remember').onchange=()=>{
 if($('remember').checked)persist();
 else $('saveStatus').textContent='Saving paused. Existing drafts remain under Saved profiles.';
};
function reset(profile){
 active=profile?.id||'';data=profile?.data||blank();dirty=false;
 $('remember').checked=!!profile;
 $('saveStatus').textContent=profile?'Restored. Changes save automatically in this browser.':'Saving is off. Closing this tab will discard unsaved changes.';
 opened.clear();contactUI();sectionsUI();render();$('pages').scrollTop=0;
 closeModal();setTab(false);window.scrollTo(0,0);
}
function restore(p){
 if(dirty&&!confirm('Replace the current form with this saved CV?'))return;
 reset(p);
}
function profileLabel(p){
 const d=p.data.person;
 return join([d['Full name'],d.Email||d.Phone,p.data.target['Target role']])||'Untitled CV';
}
function matchProfiles(q,anchor){
 const box=$('matches');box.replaceChildren();anchor.after(box);
 const key=clean(q).toLowerCase();if(!key||active)return;
 try{
   const matches=saved().filter(p=>['Full name','Email','Phone'].some(k=>clean(p.data.person[k]).toLowerCase().startsWith(key)));
   for(const p of matches.slice(0,4))box.append(button('Restore '+profileLabel(p),()=>restore(p)));
 }catch{}
}
function removeSaved(id){
 const list=saved().filter(p=>p.id!==id);
 if(list.length)localStorage.setItem(storageKey,JSON.stringify(list));else localStorage.removeItem(storageKey);
}
$('profiles').onclick=()=>{
 try{
   const list=saved();
   dialog('Saved profiles',el('p',list.length?'Select a profile to restore every section, including hidden entries.':'No profiles saved here. Turn on Remember this CV to save a draft.'));
   for(const p of list){
     const row=el('div',undefined,'bar');
     row.append(button(profileLabel(p),()=>restore(p)),button('Delete',()=>{
       if(!confirm('Delete this saved profile from this browser?'))return;
       try{removeSaved(p.id);}catch{return message('Could not remove the profile.');}
       if(p.id===active){active='';$('remember').checked=false;$('saveStatus').textContent='Saved profile deleted. The current form is still open.';dirty=true;}
       $('matches').replaceChildren();$('profiles').click();
     },'danger'));
     $('body').append(row);
   }
 }catch{message('Saved profiles are unavailable in this browser.');}
};
$('clear').onclick=()=>{
 const label=el('label',' Also delete this saved profile from this browser');
 const check=el('input');check.type='checkbox';label.prepend(check);
 dialog('Clear all fields?',el('p','This resets every section, including hidden entries. Other saved profiles will be kept.'),...(active?[label]:[]),
 button('Cancel',closeModal),button('Clear All',()=>{
   if(check.checked)try{removeSaved(active);}catch{return alert('Unable to delete this saved profile.');}
   reset();
 },'danger'));
};
$('info').onclick=()=>dialog('How to build your CV',...[
 '1. Enter a name and email or phone. All other fields are optional. Use Application details for private writing suggestions.',
 '2. Open a section to add entries. Use the arrows to move sections or entries. Uncheck Include in CV to hide a section without deleting it. References start hidden.',
 '3. Write one achievement per line. For example, “Designed a drill guide in SOLIDWORKS and checked alignment in 10 trials.” Use only facts you can verify.',
 '4. Review the live A4 pages. If you exceed two pages, remove less relevant material. Download PDF exports searchable text and clickable web links.',
 '5. Remember this CV saves all fields locally, including private details. On your next visit type your name, email or phone, then select a match. Clear All lets you remove the active saved profile too.',
 '6. The preview shows the current typeface. Choose Font options for Times New Roman. English text is recommended. A warning identifies unsupported characters.',
 'A simple layout helps automated readers. Hiring systems vary, so check the application preview before submitting.'
].map(s=>el('p',s)));
$('fontOptions').onclick=()=>{
 const input=el('input');input.type='file';input.accept='.ttf';input.multiple=true;
 const status=el('p');
 async function apply(files){
   try{await useTimes(await Promise.all(files.map(f=>f.arrayBuffer())));closeModal();message('Times New Roman applied.');}
   catch(e){status.textContent=e.message;}
 }
 input.onchange=()=>apply([...input.files]);
 dialog('CV typeface',el('p','Select Times New Roman regular and bold together (times.ttf and timesbd.ttf). Include timesi.ttf for italic text. Use fonts you have permission to embed. They stay in this tab.'),input,status);
 if(window.queryLocalFonts)$('body').prepend(button('Use installed Times New Roman',async()=>{
   try{
     const list=await installedTimes();
     await apply(await Promise.all(list.map(f=>f.blob())));
   }catch{status.textContent='Installed fonts unavailable. Select the files below.';}
 },'primary'));
};
function setTab(preview){
 $('workspace').classList.toggle('show',preview);
 $('editTab').setAttribute('aria-pressed',!preview);$('previewTab').setAttribute('aria-pressed',preview);
}
$('editTab').onclick=()=>{setTab(false);window.scrollTo(0,0);};
$('previewTab').onclick=()=>{setTab(true);window.scrollTo(0,0);};
$('back').onclick=()=>window.scrollTo(0,0);
contactUI();sectionsUI();
loadCVFonts().catch(()=>message('Could not load document fonts. Check index-offline.js or use Font options.'));
