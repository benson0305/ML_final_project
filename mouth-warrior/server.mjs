// No npm install required. Local files only; no external service.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.glb':'model/gltf-binary','.fbx':'application/octet-stream','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg'};
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');const file=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}const data=await readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'}).end(data)}catch{res.writeHead(404).end('File not found')}});
const args=process.argv.slice(2);
const port=Number(args[args.indexOf('--port')+1])||Number(process.env.PORT)||5173;
const host=args.includes('--host')?args[args.indexOf('--host')+1]:'127.0.0.1';
server.on('error',err=>{console.error('Server error:',err.message);process.exit(1)});
server.listen(port,host,()=>console.log('Mouth Warrior: http://localhost:'+server.address().port));
