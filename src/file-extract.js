// Only a live, explicitly selected file can be read. Keep handles out of previews.
const zFileHandles=new WeakMap();
function zFileAccess(ai,path){
  if(ai.closed||ai.owner.ai!==ai||ai.config.enabled!==true||ai.config.allowVault!==true||ai.index.closed||ai.index.paused)throw Error('请先开启小知和笔记检索，并恢复索引。');
  if(!ai.index.allowed(path))throw Error('此附件在排除或受保护范围内。');
}
function zFileInfo(ai,file){
  const path=file?.path;zFileAccess(ai,path);
  const vault=ai.owner.app.vault;
  if(file.children||vault.getAbstractFileByPath(path)!==file)throw Error('附件已变化，请重新选择。');
  const ext=path.split('/').pop().split('.').pop().toLowerCase();
  const kind=ext==='pdf'?'pdf':['jpg','jpeg','png','webp'].includes(ext)?'image':['md','txt','csv','tsv','json'].includes(ext)?'text':'';
  if(!kind||!path.toLowerCase().endsWith('.'+ext))throw Error('请选择 PDF、PNG、JPG、WebP、TXT、MD、CSV、TSV 或 JSON 文件。');
  const {mtime,size}=file.stat||{},mb={pdf:20,image:10,text:1}[kind];
  if(!Number.isFinite(mtime)||!Number.isSafeInteger(size)||size<=0||size>mb*1048576)throw Error(`附件不能为空，大小不能超过 ${mb} MiB。`);
  const info=Object.freeze({path,mtime,size,kind});
  zFileHandles.set(info,{ai,vault,file,config:ai.config,ext});return info;
}
function zLocalFileInfo(ai,file){
  if(ai.closed||ai.owner.ai!==ai||ai.config.enabled!==true)throw Error('请先开启小知。');
  const path=file?.name;
  if(typeof path!=='string'||path.includes('/')||path.includes('\\'))throw Error('本机文件名无效。');
  const ext=path.split('.').pop().toLowerCase();
  const kind=ext==='pdf'?'pdf':['jpg','jpeg','png','webp'].includes(ext)?'image':['md','txt','csv','tsv','json'].includes(ext)?'text':'';
  if(!kind)throw Error('请选择 PDF、PNG、JPG、WebP、TXT、MD、CSV、TSV 或 JSON 文件。');
  const mb={pdf:20,image:10,text:1}[kind];
  if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>mb*1048576)throw Error(`附件不能为空，大小不能超过 ${mb} MiB。`);
  const info=Object.freeze({path,mtime:0,size:file.size,kind});
  zFileHandles.set(info,{ai,file,config:ai.config,ext,local:true});return info;
}
function zFileCheck(ai,info){
  const h=zFileHandles.get(info);
  if(!h||h.ai!==ai||h.config!==ai.config)throw Error('授权已变化，请重新选择附件。');
  if(h.local){
    if(ai.closed||ai.owner.ai!==ai||ai.config.enabled!==true||h.file.name!==info.path||h.file.size!==info.size)throw Error('附件或本机状态已变化，请重新选择。');
    return true;
  }
  if(h.vault!==ai.owner.app.vault)throw Error('授权已变化，请重新选择附件。');
  zFileAccess(ai,info.path);
  if(h.vault.getAbstractFileByPath(info.path)!==h.file||h.file.path!==info.path||h.file.stat?.mtime!==info.mtime||h.file.stat?.size!==info.size)throw Error('附件已变化，请重新选择。');
  return true;
}
function zFilePages(value,total){
  if(!Number.isSafeInteger(total)||total<1)throw Error('PDF 页数无效。');
  const raw=String(value??'').trim()||`1-${Math.min(5,total)}`,pages=new Set();
  if(raw.length>120)throw Error('页码过长。');
  for(const token of raw.split(/[,，]/)){
    const m=/^\s*([1-9]\d*)(?:\s*[-–]\s*([1-9]\d*))?\s*$/.exec(token),a=Number(m?.[1]),b=Number(m?.[2]||a);
    if(!m||a>b||b>total)throw Error(`请输入 1–${total} 内的页码，例如 1,3-5。`);
    for(let i=a;i<=b;i++){pages.add(i);if(pages.size>10)throw Error('每次最多提取 10 页。')}
  }
  return [...pages];
}
function zFilePixels(w,h){
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||w>16384||h>16384||w*h>24000000)throw Error('图片尺寸无效或超过 2400 万像素、单边 16384 像素。');
}
// Check dimensions before allocating the decoded bitmap. Reject disguised SVGs.
function zFileImageHeader(bytes,ext){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length),tag=i=>String.fromCharCode(...bytes.subarray(i,i+4));
  if(bytes.length>=24&&ext==='png'&&v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&tag(12)==='IHDR')return zFilePixels(v.getUint32(16),v.getUint32(20));
  if(bytes.length>=30&&ext==='webp'&&tag(0)==='RIFF'&&tag(8)==='WEBP'){
    if(tag(12)==='VP8X')return zFilePixels(1+(v.getUint32(24,true)&0xffffff),1+(v.getUint32(26,true)>>>8));
    if(tag(12)==='VP8L')return zFilePixels(1+(v.getUint32(21,true)&16383),1+((v.getUint32(21,true)>>>14)&16383));
    if(tag(12)==='VP8 ')return zFilePixels(v.getUint16(26,true)&16383,v.getUint16(28,true)&16383);
  }
  if(['jpg','jpeg'].includes(ext)&&bytes[0]===255&&bytes[1]===216){
    for(let i=2;i+8<bytes.length&&bytes[i]===255;){
      if(bytes[i+1]===255){i++;continue}
      const marker=bytes[i+1],length=v.getUint16(i+2);
      if(length<2||i+2+length>bytes.length)break;
      if([192,193,194].includes(marker)&&length>=8)return zFilePixels(v.getUint16(i+7),v.getUint16(i+5));
      i+=length+2;
    }
  }
  throw Error('图片格式不匹配或无法读取。');
}
async function zFileCanvas(w,h,draw,check){
  const canvas=document.createElement('canvas');
  try{
    canvas.width=Math.max(1,Math.floor(w));canvas.height=Math.max(1,Math.floor(h));
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('设备不支持图片画布。');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    await draw(ctx);check();
    const image=canvas.toDataURL('image/jpeg',0.84);
    if(!image.startsWith('data:image/jpeg;base64,')||image.length>4000000)throw Error('图片编码失败或过大，请裁剪后重试。');
    return image;
  }finally{canvas.width=canvas.height=0}
}
async function zFileBitmap(bytes,ext,check){
  zFileImageHeader(bytes,ext);
  let bitmap;
  try{bitmap=await createImageBitmap(new Blob([bytes],{type:'image/'+(ext==='jpg'?'jpeg':ext)}))}
  catch(error){throw Error('图片解码失败，请改用 PNG 或 JPG。')}
  try{
    check();const {width,height}=bitmap;zFilePixels(width,height);
    const scale=Math.min(1,1600/Math.max(width,height));
    return await zFileCanvas(width*scale,height*scale,ctx=>ctx.drawImage(bitmap,0,0,ctx.canvas.width,ctx.canvas.height),check);
  }finally{bitmap.close()}
}
const zFilePdfLoader=async()=>require('obsidian').loadPdfJs();
async function zFilePdf(bytes,out,{pages,imagePage,signal},check,load=zFilePdfLoader){
  let pdfjs;
  try{pdfjs=await load()}catch(error){throw Error('本机 PDF 阅读器不可用，请更新 Obsidian。')}
  check();
  const task=pdfjs.getDocument({data:bytes,isEvalSupported:false,useWorkerFetch:false,enableXfa:false,maxImageSize:24000000,disableAutoFetch:true,disableStream:true});
  let render,cleanup;
  const destroy=()=>cleanup??=Promise.resolve().then(()=>task.destroy()).catch(error=>{ /* An aborted worker may already be gone. */ });
  const cancel=()=>{render?.cancel();destroy()};
  signal?.addEventListener('abort',cancel,{once:true});
  try{
    const pdf=await task.promise;check();out.numPages=pdf.numPages;
    if(imagePage&&(!Number.isSafeInteger(imagePage)||imagePage<1))throw Error('请选择单个扫描页。');
    out.pages=zFilePages(imagePage||pages,pdf.numPages);
    for(const n of out.pages){
      const page=await pdf.getPage(n);
      try{
        check();const content=await page.getTextContent();check();
        let text='';
        for(const item of content.items){
          if(typeof item.str!=='string'||!item.str.trim())continue;
          text+=item.str.slice(0,12001)+(item.hasEOL?'\n':' ');
          if(text.length>12000){out.truncated=true;break}
        }
        if(text){
          if(imagePage)throw Error('本页有文本层，请使用文字提取。');
          const next=out.text+(out.text?'\n\n':'')+`第 ${n} 页\n`+text.trim();
          if(next.length>12000)out.truncated=true;
          out.text=next.slice(0,12000);continue;
        }
        out.scanPages.push(n);
        if(!imagePage)continue;
        const base=page.getViewport({scale:1}),side=Math.max(base.width,base.height);
        if(!Number.isFinite(side)||Math.min(base.width,base.height)<=0)throw Error('PDF 页面尺寸无效。');
        const viewport=page.getViewport({scale:Math.min(2,1600/side)});
        out.image=await zFileCanvas(viewport.width,viewport.height,async canvasContext=>{
          render=page.render({canvasContext,viewport});await render.promise;render=null;
        },check);
      }finally{page.cleanup()}
    }
  }catch(error){
    check();
    if(/^(请输入|页码过长|每次最多|请选择单个|本页有文本层|图片编码)/.test(error.message))throw error;
    throw Error('无法读取 PDF，请检查文件是否损坏或有密码保护。');
  }finally{signal?.removeEventListener('abort',cancel);await destroy()}
}
async function zFileExtract(ai,info,options={}){
  const check=()=>{if(options.signal?.aborted)throw new DOMException('已取消附件提取。','AbortError');zFileCheck(ai,info)};
  check();const handle=zFileHandles.get(info),{file,vault,ext}=handle;
  const out={...info,text:'',image:'',numPages:0,pages:[],scanPages:[],truncated:false};
  let data;
  try{data=handle.local?await file.arrayBuffer():await vault.readBinary(file)}catch(error){check();throw Error(handle.local?'无法读取本机附件。':'无法读取附件，请确认文件已下载到本机。')}
  check();if(data.byteLength!==info.size)throw Error('附件大小已变化，请重新选择。');
  const bytes=new Uint8Array(data);
  if(info.kind==='pdf')await zFilePdf(bytes,out,options,check);
  else if(info.kind==='image')out.image=await zFileBitmap(bytes,ext,check);
  else{
    let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).trim()}catch(error){throw Error('请先将文本另存为 UTF-8。')}
    if(!text||text.includes('\0'))throw Error('附件没有可用的纯文本。');
    out.text=text.slice(0,12000);out.truncated=text.length>12000;
  }
  check();Object.freeze(out.pages);Object.freeze(out.scanPages);zFileHandles.set(out,handle);return Object.freeze(out);
}
