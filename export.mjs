import {PDFDocument,PDFName,PDFHexString,PDFDict} from 'pdf-lib'

export const palette={yellow:[1,.8,.1],green:[.24,.86,.42],blue:[.25,.68,1],pink:[1,.4,.63],none:[.5,.5,.5]}
const name=PDFName.of
const hex=PDFHexString.fromText

// PDF user space, unrotated. Preserve existing annotation arrays and appearance streams.
export async function annotatedCopy(bytes,marks,signal){
 const pdf=await PDFDocument.load(bytes,{updateMetadata:false})
 const context=pdf.context
 for(const [,obj] of context.enumerateIndirectObjects()){
  if(obj instanceof PDFDict && (obj.has(name('ByteRange'))||obj.get(name('FT'))===name('Sig')))throw Error('原文件含签名或签名域，未导出。')
 }
 const pages=pdf.getPages(),counts=pages.map(p=>p.node.Annots()?.size()??0)
 for(const mark of marks){
  signal?.throwIfAborted()
  const page=pages[mark.page-1];if(!page)throw Error('标记页码与原件不符')
  const {rects,color,note,id}=mark, rgb=palette[color]
  const x=Math.min(...rects.map(r=>r[0])),y=Math.min(...rects.map(r=>r[1]))
  const w=Math.max(...rects.map(r=>r[2]))-x,h=Math.max(...rects.map(r=>r[3]))-y
  const type=color==='none'?'Text':mark.kind==='area'?'Square':'Highlight'
  const dict={Type:'Annot',Subtype:type,Rect:[x,y,x+w,y+h],C:rgb,F:4,P:page.ref,NM:hex(id),Contents:hex(note||''),T:hex('一起阅读')}
  if(type==='Text'){dict.Rect=[x,y+h-16,x+16,y+h];dict.Name='Comment'}
  else {
   if(type==='Highlight')dict.QuadPoints=rects.flatMap(([a,b,c,d])=>[a,d,c,d,a,b,c,b])
   else {dict.IC=rgb;dict.BS={W:0}}
   const shapes=rects.map(([a,b,c,d])=>[a-x,b-y,c-a,d-b].map(v=>v.toFixed(4)).join(' ')+' re f').join(' ')
   const stream=context.flateStream('q /GS gs '+rgb.join(' ')+' rg '+shapes+' Q',{
    Type:'XObject',Subtype:'Form',BBox:[0,0,w,h],Resources:{ExtGState:{GS:{Type:'ExtGState',ca:.36,BM:'Multiply'}}}})
   dict.AP={N:context.register(stream)};dict.CA=.36
  }
  page.node.addAnnot(context.register(context.obj(dict)));counts[mark.page-1]++
 }
 const output=await pdf.save({useObjectStreams:false,updateFieldAppearances:false,addDefaultPage:false})
 const check=await PDFDocument.load(output,{updateMetadata:false})
 if(check.getPageCount()!==pages.length||check.getPages().some((p,i)=>(p.node.Annots()?.size()??0)!==counts[i]||JSON.stringify(p.getCropBox())!==JSON.stringify(pages[i].getCropBox())))throw Error('副本校验失败，未写入。')
 return output
}
