// שרת למשחק המתחזה המצייר. בלי תלויות: node server.js
const http=require('http'),fs=require('fs'),path=require('path');
const PORT=process.env.PORT||3000;
const docs=new Map(),clients=new Map();
const parent=p=>p.split('/').slice(0,-1).join('/');
const snap=s=>s.kind==='doc'
  ?{exists:docs.has(s.path),data:docs.get(s.path)||null}
  :{docs:[...docs].filter(([k])=>parent(k)===s.path).map(([k,v])=>({id:k.split('/').pop(),data:v}))};
const send=(c,sid,s)=>c.res.write('data: '+JSON.stringify({sid,snap:snap(s)})+'\n\n');
function changed(p){
  for(const c of clients.values())for(const[sid,s]of c.subs)
    if((s.kind==='doc'&&s.path===p)||(s.kind==='col'&&s.path===parent(p)))send(c,sid,s);
}
const actions={
  get:b=>({exists:docs.has(b.path),data:docs.get(b.path)||null}),
  set:b=>{docs.set(b.path,b.data);changed(b.path);return{}},
  update:b=>{docs.set(b.path,{...(docs.get(b.path)||{}),...b.data});changed(b.path);return{}},
  delete:b=>{docs.delete(b.path);changed(b.path);return{}},
  sub:b=>{const c=clients.get(b.cid);if(c){const s={path:b.path,kind:b.kind};c.subs.set(b.sid,s);send(c,b.sid,s)}return{}},
  unsub:b=>{const c=clients.get(b.cid);if(c)c.subs.delete(b.sid);return{}}
};
http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');
  if(req.method==='GET'&&u.pathname==='/api/stream'){
    const cid=u.searchParams.get('cid');
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});
    res.write('retry: 1500\n\n');
    const c={res,subs:new Map()};clients.set(cid,c);
    const ka=setInterval(()=>res.write(': ka\n\n'),20000);
    req.on('close',()=>{clearInterval(ka);if(clients.get(cid)===c)clients.delete(cid)});
    return;
  }
  if(req.method==='POST'&&u.pathname.startsWith('/api/')){
    let body='';
    req.on('data',d=>{body+=d;if(body.length>3e6)req.destroy()});
    req.on('end',()=>{
      try{
        const f=actions[u.pathname.slice(5)];
        const out=f?f(JSON.parse(body||'{}')):{};
        res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(out));
      }catch(e){res.writeHead(400);res.end('{}')}
    });
    return;
  }
  fs.readFile(path.join(__dirname,'public','index.html'),(e,d)=>{
    if(e){res.writeHead(500);return res.end('missing public/index.html')}
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(d);
  });
}).listen(PORT,()=>console.log('המשחק רץ על http://localhost:'+PORT));
// ניקוי חדרים ישנים (יותר מ-12 שעות)
setInterval(()=>{
  for(const[k,v]of[...docs]){
    if(k.split('/').length===2&&k.startsWith('rooms/')&&Date.now()-(v.created||0)>12*3600e3)
      for(const d of[...docs.keys()])if(d===k||d.startsWith(k+'/'))docs.delete(d);
  }
},1800e3);
