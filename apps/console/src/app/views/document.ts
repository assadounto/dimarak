// Render with browser fonts so multilingual project descriptions survive export.
type DocumentInfo={kind:string;number:string;recipient:string;project:string;date:string;due:string;amount:string;body:string;ref:string;status:string;paid:string};
export function exportDocument(doc:DocumentInfo){
  const pages:Uint8Array[]=[];
  const canvas=document.createElement("canvas");
  canvas.width=1240;canvas.height=1754;
  const ctx=canvas.getContext("2d")!;
  let y=0;
  function text(value:string,x:number,row:number,size:number,bold=false,color="#162642"){
    ctx.fillStyle=color;ctx.font=(bold?"600 ":"400 ")+size+"px system-ui, sans-serif";ctx.fillText(value,x,row);
  }
  function start(){
    ctx.fillStyle="white";ctx.fillRect(0,0,1240,1754);
    ctx.fillStyle="#155cd1";ctx.fillRect(0,0,1240,15);
    text("Dimarak",90,125,48,true,"#155cd1");
    text("Software & Electronics",91,167,23);
    text(doc.kind,780,123,43,true);text("#"+doc.number,782,166,25);
    ctx.fillStyle="#dee5ee";ctx.fillRect(90,210,1060,2);y=282;
  }
  function finish(){
    ctx.fillStyle="#dee5ee";ctx.fillRect(90,1600,1060,2);
    text("Dimarak Limited Company   ·   dimarak.com   ·   hello@dimarak.com",90,1660,22);
    text(String(pages.length+1),1120,1660,22);
    pages.push(Uint8Array.from(atob(canvas.toDataURL("image/jpeg",.96).split(",")[1]),c=>c.charCodeAt(0)));
  }
  function paragraph(value:string,size=26,bold=false){
    for(const part of value.split(/\r?\n/)){
      let line="";
      const flush=()=>{if(y>1530){finish();start()}text(line,90,y,size,bold);y+=size+15;line=""};
      ctx.font=(bold?"600 ":"400 ")+size+"px system-ui, sans-serif";
      for(const token of part.split(/(\s+)/)){
        if(ctx.measureText(line+token).width>1050&&line)flush();
        for(const c of token){
          if(ctx.measureText(line+c).width>1050)flush();
          line+=c;
        }
      }
      flush();
    }
  }
  start();
  text("PREPARED FOR",90,y,20,true,"#556681");y+=55;paragraph(doc.recipient,32,true);
  paragraph(doc.project);y+=28;
  paragraph("Issued "+doc.date+(doc.due?"    ·    "+doc.due:""));
  if(doc.paid)paragraph("Paid "+doc.paid);
  if(doc.ref)paragraph("Payment reference   "+doc.ref);
  if(y>1270){finish();start()}
  y+=12;ctx.fillStyle="#edf4ff";ctx.fillRect(90,y,1060,130);
  text(doc.amount,126,y+82,44,true);text(doc.status,795,y+77,26,true,"#155cd1");
  y+=204;paragraph("Description",28,true);paragraph(doc.body);
  finish();
  // Each A4 page embeds one JPEG. Offsets are byte positions in the final PDF.
  const chunks:BlobPart[]=[],offsets:number[]=[0];
  let length=0;
  const write=(s:string|Uint8Array)=>{const bytes=typeof s==="string"?new TextEncoder().encode(s):s;chunks.push(bytes.slice().buffer);length+=bytes.length};
  const obj=(id:number,body:string)=>{offsets[id]=length;write(id+" 0 obj\n"+body+"\nendobj\n")};
  write("%PDF-1.4\n");obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
  obj(2,"<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
  pages.forEach((bytes,i)=>{
    const n=3+i*3,draw="q 595 0 0 842 0 0 cm /Image Do Q\n";
    obj(n,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Image "+(n+2)+" 0 R >> >> /Contents "+(n+1)+" 0 R >>");
    obj(n+1,"<< /Length "+draw.length+" >>\nstream\n"+draw+"endstream");
    offsets[n+2]=length;
    write((n+2)+" 0 obj\n<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+bytes.length+" >>\nstream\n");
    write(bytes);write("\nendstream\nendobj\n");
  });
  const xref=length;
  write("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
  for(const n of offsets.slice(1))write(String(n).padStart(10,"0")+" 00000 n \n");
  write("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob(chunks,{type:"application/pdf"}));link.download="Dimarak-"+doc.kind+"-"+doc.number+".pdf";link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
