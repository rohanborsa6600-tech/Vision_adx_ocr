const normalize=s=>Array.from(s.normalize('NFC').trim().replace(/\s+/gu,' '));
function distance(a,b){
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(const x of a){
  let prev=row[0]++;
  for(let j=1;j<=b.length;j++){
   let old=row[j];
   row[j]=Math.min(old+1,row[j-1]+1,prev+Number(x!==b[j-1]));
   prev=old;
  }
 }
 return row[b.length];
}
const btn=document.querySelector('button'), out=document.querySelector('pre'), msg=document.querySelector('#status');
btn.onclick=async()=>{
 btn.disabled=true;out.textContent='';
 try{
  const cases=await (await fetch('corpus/cases.json')).json();
  let n=0,errors=0;
  for(const c of cases){
   msg.textContent=c.name;
   const blob=await (await fetch('corpus/'+c.name+'.png')).blob();
   const r=await LocalOCREngine.recognizePage(blob,s=>msg.textContent=c.name+' '+s);
   const a=normalize(c.text),b=normalize(r.text),e=distance(a,b);
   if(a.length){errors+=e;n+=a.length}
   out.textContent+=c.name+' • '+(a.length?'CER '+(100*e/a.length).toFixed(2)+'%':'अतिरिक्त अक्षरे '+e)+'\n'+r.text+'\n\n';
  }
  msg.textContent='रिकामे पान वगळून एकूण CER '+(100*errors/n).toFixed(2)+'%';
 }catch(e){msg.textContent='चाचणी अपूर्ण • '+e.message}
 finally{await LocalOCREngine.terminate();btn.disabled=false}
}
