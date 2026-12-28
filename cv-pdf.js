// TrueType metrics for static Tinos and the offline serif pair.
// Use glyph IDs as PDF character codes and include the Unicode mapping for copy/search.
function readSerif(bytes, name) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = p => view.getUint16(p);
  const tables = {};
  for (let i=0; i<u16(4); i++) {
    const p=12+i*16;
    tables[String.fromCharCode(...bytes.slice(p,p+4))]=view.getUint32(p+8);
  }
  const {head,hhea,hmtx,cmap}=tables;
  if (!head || !hhea || !hmtx || !cmap || !tables.glyf) throw Error('Expected TrueType');
  const units=u16(head+18);
  const flags=tables['OS/2']?u16(tables['OS/2']+8):0;
  if(flags&0x202)throw Error('Embedding is restricted for this font.');
  if(!name){
    const nt=tables.name;
    for(let i=0;i<u16(nt+2);i++){
      const p=nt+6+i*12;
      if(u16(p)===3 && u16(p+6)===6){
        const pos=nt+u16(nt+4)+u16(p+10);
        name=new TextDecoder('utf-16be').decode(bytes.slice(pos,pos+u16(p+8)));
        break;
      }
    }
    if(!/^TimesNewRomanPS(-Bold|-Italic)?MT$/.test(name))throw Error('Choose the regular, bold and optional italic Times New Roman TTF files.');
  }
  const metric=p=>Math.round(view.getInt16(p)*1000/units);
  const last=u16(hhea+34)-1;
  const widths=new Map();
  // BMP format 4 covers Latin, Greek, Cyrillic and engineering symbols in these fonts.
  let sub;
  for(let i=0;i<u16(cmap+2);i++){
    const p=cmap+4+i*8, offset=cmap+view.getUint32(p+4);
    if((u16(p)===0 || u16(p)===3) && u16(offset)===4){sub=offset;break;}
  }
  if(!sub) throw Error('Missing Unicode cmap');
  const n=u16(sub+6)/2, end=sub+14, start=end+2*n+2;
  for(let i=0;i<n;i++){
    const first=u16(start+2*i),limit=u16(end+2*i);
    const delta=u16(start+2*n+2*i), pos=start+4*n+2*i, range=u16(pos);
    for(let c=first;c<=limit && c<65535;c++){
      const raw=range?u16(pos+range+2*(c-first)):c;
      const gid=raw?(raw+delta)&65535:0;
      if(gid) widths.set(String.fromCharCode(c),{gid,width:Math.round(1000*u16(hmtx+4*Math.min(gid,last))/units)});
    }
  }
  return {name,bytes,widths,bbox:[36,38,40,42].map(p=>metric(head+p)),ascent:metric(hhea+4),descent:metric(hhea+6)};
}

function makePDF(sheets){
  const encoder=new TextEncoder(), objects=[];
  const hex=num=>num.toString(16).padStart(4,'0');
  const number=num=>+num.toFixed(3);
  function reserve(){objects.push(null);return objects.length;}
  function stream(bytes,attrs=''){
    const id=reserve();
    objects[id-1]=['<< /Length '+bytes.length+' '+attrs+' >>\nstream\n',bytes,'\nendstream'];
    return id;
  }
  const root=reserve(), tree=reserve();
  const fonts=serifs.map(font=>({...font,id:reserve(),used:new Map()}));
  const pageIds=sheets.map(sheet=>{
    const page=reserve(), links=[];
    let commands='0.55 w\n';
    function line(x,y,x2,y2){
      commands+=`${x} ${number(H-y)} m ${x2} ${number(H-y2)} l S\n`;
    }
    function text(value,x,y,size,bold,left,maxWidth){
      if(!value)return;
      const font=fonts[+bold];
      let encoded='',advance=0;
      for(const char of value){
        const glyph=font.widths.get(char);
        if(!glyph)throw Error('The PDF font does not support “'+char+'”. Please replace this character.');
        font.used.set(glyph.gid,{char,width:glyph.width});
        encoded+=hex(glyph.gid);
        advance+=glyph.width*size/1000;
      }
      const scale=Math.min(1,maxWidth/advance);
      const origin=left?x:x-advance*scale/2;
      commands+=`BT /F${+bold} ${size} Tf ${number(scale*100)} Tz 1 0 0 1 ${number(origin)} ${number(H-y)} Tm <${encoded}> Tj ET\n`;
    }
    for(const op of sheet){
      if(op.rule){line(op.x,op.y,W-M,op.y);continue;}
      const {value,x,y,size,font,url}=op;
      commands+=url?'0.08 0.28 0.46 rg\n':'0 g\n';
      text(value,x,y,size,font,true,W-M-x);
      for(const {uri,start,length} of (url?[{uri:url,start:0,length:widthOf(value,size,font)}]:op.contacts||[])){
        const id=reserve();
        links.push(id+' 0 R');
        const target=Array.from(encoder.encode(uri),b=>b.toString(16).padStart(2,'0')).join('');
        const rect=[x+start,H-y-3,x+start+length,H-y+size].map(number).join(' ');
        objects[id-1]=[`<< /Type /Annot /Subtype /Link /Rect [${rect}] /Border [0 0 0] /A << /S /URI /URI <${target}> >> >>`];
      }
    }
    const content=stream(encoder.encode(commands));
    objects[page-1]=[`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << ${fonts.map((f,i)=>'/F'+i+' '+f.id+' 0 R').join(' ')} >> >> /Annots [${links.join(' ')}] /Contents ${content} 0 R >>`];
    return page;
  });
  for(const font of fonts){
    const {name,bytes,id,bbox,ascent,descent}=font;
    const file=stream(bytes,'/Length1 '+bytes.length);
    const desc=reserve(),cid=reserve();
    const glyphs=[...font.used].sort((a,b)=>a[0]-b[0]);
    const widths=glyphs.map(([gid,g])=>gid+' ['+g.width+']').join(' ');
    let mapping='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
    for(let i=0;i<glyphs.length;i+=100){
      const block=glyphs.slice(i,i+100);
      mapping+=block.length+' beginbfchar\n';
      for(const [gid,g] of block)mapping+='<'+hex(gid)+'> <'+hex(g.char.charCodeAt(0))+'>\n';
      mapping+='endbfchar\n';
    }
    const unicode=stream(encoder.encode(mapping+'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend'));
    objects[desc-1]=[`<< /Type /FontDescriptor /FontName /${name} /Flags 34 /FontBBox [${bbox.join(' ')}] /ItalicAngle ${name.includes('Italic')?-15:0} /Ascent ${ascent} /Descent ${descent} /CapHeight 660 /StemV 90 /FontFile2 ${file} 0 R >>`];
    objects[cid-1]=[`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /W [${widths}] >>`];
    objects[id-1]=[`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${unicode} 0 R >>`];
  }
  objects[root-1]=[`<< /Type /Catalog /Pages ${tree} 0 R >>`];
  objects[tree-1]=[`<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map(id=>id+' 0 R').join(' ')}] >>`];
  const chunks=[], offsets=[];
  let size=0;
  function write(data){
    const bytes=typeof data==='string'?encoder.encode(data):data;
    chunks.push(bytes);size+=bytes.length;
  }
  write('%PDF-1.7\n%âãÏÓ\n');
  objects.forEach((parts,i)=>{
    offsets.push(size);
    write((i+1)+' 0 obj\n');parts.forEach(write);write('\nendobj\n');
  });
  const start=size;
  write('xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n');
  for(const offset of offsets)write(String(offset).padStart(10,'0')+' 00000 n \n');
  write(`trailer\n<< /Size ${objects.length+1} /Root ${root} 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(chunks,{type:'application/pdf'});
}

// Page coordinates in points. Preview and export use identical line positions.
const W=595.276,H=841.89,M=48,usable=W-2*M;
let serifs=[],faceFamily='CVSerif',fontVersion=0;
function widthOf(s,size=11,font=0){
  let sum=0;
  for(const c of s)sum+=serifs[font].widths.get(c)?.width??1000;
  return size*sum/1000;
}
function splitText(s,width,size,font){
  const result=[];
  let line='';
  for(const word of s.trim().split(/\s+/)){
    const candidate=line?line+' '+word:word;
    if(widthOf(candidate,size,font)<=width){line=candidate;continue;}
    if(line)result.push(line);
    line='';
    let used=0;
    for(const ch of word){
      const w=widthOf(ch,size,font);
      if(used+w>width){result.push(line);line='';used=0;}
      used+=w;line+=ch;
    }
  }
  if(line)result.push(line);
  return result;
}
function compose(groups){
 const pages=[[]];
 let y=M;
 function next(){if(pages.at(-1).length)pages.push([]);y=M;}
 for(const group of groups){
   const lines=[];
   for(const t of group){
     if(!t.value)continue;
     const {size=11,font=0,bullet=false,title=false,url='',date=''}=t;
     const indent=bullet?14:0;
     const paired=date && widthOf(t.value,size,font)+widthOf(date)+14<=usable;
     const parts=splitText(t.value,usable-indent,size,font);
     parts.forEach((value,j)=>{
       const ops=[{value,x:M+indent,size,font,url}];
       if(t.email||t.phone){
         ops[0].contacts=[];
         for(const [label,uri] of [[t.email,'mailto:'+t.email],[t.phone,'tel:'+(t.phone||'').replace(/[^+0-9]/g,'')]]){
           if(label&&value.includes(label))ops[0].contacts.push({uri,start:widthOf(value.slice(0,value.indexOf(label)),size,font),length:widthOf(label,size,font)});
         }
       }
       if(!j && bullet)ops.unshift({value:'•',x:M+2,size:11,font:0});
       if(paired && !j)ops.push({value:date,x:W-M-widthOf(date),size:11,font:0});
       lines.push({ops,title,height:size+3+(title?6:j===parts.length-1?3:0),size});
     });
     if(date&&!paired)for(const value of splitText(date,usable,11,0))
        lines.push({ops:[{value,x:M,size:11,font:0}],height:16,size:11});
   }
   const sum=ls=>ls.reduce((a,l)=>a+l.height,0);
   const gap=lines[0]?.title?8:2;
   const full=sum(lines);
   if(y+gap+(full<=H-2*M?full:sum(lines.slice(0,4)))>H-M)next();
   if(y>M)y+=gap;
   for(const l of lines){
     if(y+l.height>H-M)next();
     for(const op of l.ops)pages.at(-1).push({...op,y:y+l.size});
     if(l.title)pages.at(-1).push({rule:true,x:M,y:y+l.size+4});
     y+=l.height;
   }
 }
 return pages;
}
function pageSVG(sheet){
 function svg(tag,attrs){
   const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
   return el;
 }
 const root=svg('svg',{viewBox:'0 0 '+W+' '+H,'font-family':faceFamily+', serif','font-kerning':'none',fill:'#111'});
 for(const op of sheet){
   if(op.rule){root.append(svg('line',{x1:M,y1:op.y,x2:W-M,y2:op.y,stroke:'black','stroke-width':.55}));continue;}
   const txt=svg('text',{x:op.x,y:op.y,'font-size':op.size,'font-weight':op.font===1?700:400,'font-style':op.font===2?'italic':'normal',textLength:widthOf(op.value,op.size,op.font),lengthAdjust:'spacingAndGlyphs'});
   txt.textContent=op.value;
   if(op.url){
     const a=svg('a',{href:op.url,target:'_blank',rel:'noopener noreferrer',fill:'#144d76'});
     a.append(txt);root.append(a);
   }else root.append(txt);
 }
 return root;
}
async function installPair(fonts,label){
 const version=++fontVersion, family='CVSerif'+version;
 const loaded=await Promise.all(fonts.map((font,i)=>new FontFace(family,font.bytes,{weight:i===1?'700':'400',style:i===2?'italic':'normal'}).load()));
 if(version!==fontVersion)return;
 loaded.forEach(face=>document.fonts.add(face));
 serifs=fonts;faceFamily=family;
 document.getElementById('fontStatus').textContent=label;
 render();
}
async function useTimes(bytes){
 const list=bytes.map(b=>readSerif(new Uint8Array(b)));
 const regular=list.find(x=>x.name==='TimesNewRomanPSMT'),bold=list.find(x=>x.name.includes('Bold')),italic=list.find(x=>x.name.includes('Italic'));
 if(!regular||!bold)throw Error('Select both regular and bold Times New Roman files.');
 await installPair(italic?[regular,bold,italic]:[regular,bold],'Times New Roman');
}
function installedTimes(){
 return window.queryLocalFonts({postscriptNames:['TimesNewRomanPSMT','TimesNewRomanPS-BoldMT','TimesNewRomanPS-ItalicMT']});
}
async function loadCVFonts(){
 const fallback=offlineSerifs.map((data,i)=>readSerif(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),i?'LiberationSerif-Bold':'LiberationSerif'));
 await installPair(fallback,'Liberation Serif · compatible fallback');
 const initial=fontVersion;
 // Automatically reuse local access only after the user has granted it.
 if(window.queryLocalFonts && navigator.permissions){
   try{
     const permission=await navigator.permissions.query({name:'local-fonts'});
     if(permission.state==='granted'){
       const found=await installedTimes();
       const bytes=await Promise.all(found.map(async f=>(await f.blob()).arrayBuffer()));
       if(initial===fontVersion)await useTimes(bytes);
       return;
     }
   }catch{}
 }
 // A site owner may configure licensed web fonts here. No personal data is fetched or sent.
 const hosted=[];
 if(hosted.length){
   try{
     const files=await Promise.all(hosted.map(async url=>(await fetch(url)).arrayBuffer()));
     if(initial===fontVersion)await useTimes(files);
     return;
   }catch{}
 }
 try{
   const fonts=await Promise.all(['Regular','Bold','Italic'].map(async style=>{
     const res=await fetch('https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/tinos/Tinos-'+style+'.ttf',{credentials:'omit',referrerPolicy:'no-referrer'});
     if(!res.ok)throw Error();
     return readSerif(new Uint8Array(await res.arrayBuffer()),'Tinos-'+style);
   }));
   if(initial===fontVersion)await installPair(fonts,'Tinos · Times-compatible');
 }catch{ /* The bundled pair keeps offline export available. */ }
}
