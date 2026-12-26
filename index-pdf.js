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

async function fetchSerifs(){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),5500);
  try{
    return await Promise.all(['Regular','Bold'].map(async style=>{
      const response=await fetch('https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/tinos/Tinos-'+style+'.ttf',{signal:controller.signal});
      if(!response.ok) throw Error('Font unavailable');
      return readSerif(new Uint8Array(await response.arrayBuffer()),'Tinos-'+style);
    }));
  }catch{
    return offlineSerifs.map((data,i)=>readSerif(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),i?'LiberationSerif-Bold':'LiberationSerif'));
  }finally{clearTimeout(timeout);}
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
    const page=reserve();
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
    paint(sheet,line,text);
    const content=stream(encoder.encode(commands));
    objects[page-1]=[`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F0 ${fonts[0].id} 0 R /F1 ${fonts[1].id} 0 R >> >> /Contents ${content} 0 R >>`];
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
    objects[desc-1]=[`<< /Type /FontDescriptor /FontName /${name} /Flags 34 /FontBBox [${bbox.join(' ')}] /ItalicAngle 0 /Ascent ${ascent} /Descent ${descent} /CapHeight 660 /StemV 90 /FontFile2 ${file} 0 R >>`];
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
