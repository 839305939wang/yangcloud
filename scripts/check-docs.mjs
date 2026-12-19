import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const docs = path.join(root, 'docs');
const errors = [];
const fail = (message) => errors.push(message);
const rel = (p) => path.relative(root, p).split(path.sep).join('/');
function walk(dir) { let out=[]; for (const ent of fs.readdirSync(dir,{withFileTypes:true})) { if(['node_modules','.git','data','.research','dist'].includes(ent.name)) continue; const p=path.join(dir,ent.name); if(ent.isDirectory()) out=out.concat(walk(p)); else out.push(p); } return out; }
const files = walk(root);
const mdFiles = [path.join(root,'README.md'), ...files.filter(p=>p.startsWith(docs+path.sep)&&p.endsWith('.md'))].filter(fs.existsSync);
const docMd = files.filter(p=>p.startsWith(docs+path.sep)&&p.endsWith('.md'));
const add = new Set(['docs/README.md','docs/guide/quickstart.md','docs/guide/user-guide.md','docs/guide/concepts.md','docs/architecture/system-overview.md','docs/reference/api.md','docs/operations/deployment-and-upgrade.md','docs/operations/runbook.md','docs/verification/acceptance-report.md','docs/history/timeline.md','docs/AUTHORING.md']);
for (const f of add) if(!fs.existsSync(path.join(root,f))) fail('缺少必读入口 '+f);

const graph = new Map();
let linkCount=0, fenceErrors=0, secretErrors=0;
function stripFenced(text){ const lines=text.split('\n'); let on=false, mark=''; let out=[]; for(const line of lines){ const m=line.match(/^\s*(\u0060{3,}|~{3,})/); if(m){ if(!on){on=true;mark=m[1][0];out.push('');} else if(m[1][0]===mark){on=false;mark='';out.push('');} continue;} out.push(on?'':line); } if(on) fenceErrors++; return out.join('\n'); }
const secretRes=[/sk-[A-Za-z0-9_-]{20,}/g,/yc_live_[a-f0-9]{24,}/g,/whsec_[A-Za-z0-9+/]{20,}/g,/AKIA[0-9A-Z]{16}/g,/-----BEGIN [A-Z ]*PRIVATE KEY-----/g];
for(const f of mdFiles){
  const relf=rel(f); const raw=fs.readFileSync(f,'utf8'); const text=stripFenced(raw);
  const fences=raw.split('\n').filter(l=>/^\s*(\u0060{3,}|~{3,})/.test(l)).length; if(fences%2) fenceErrors++;
  for(const re of secretRes){ const hits=text.match(re); if(hits) secretErrors+=hits.length; }
  if(relf.startsWith('docs/archive/') && !relf.endsWith('/README.md')){ const head=raw.slice(0,2000); if(!/(历史快照|历史归档|历史计划|归档)/.test(head)) fail('归档页缺历史标记 '+relf); }
  const refs=[]; const re=/\[[^\]\n]*\]\(([^\n)]+)\)/g; let m; while((m=re.exec(text))){ let u=m[1].trim(); if(u.startsWith('<')) u=u.slice(1,u.indexOf('>')); u=u.split(/\s+/)[0]; if(!u||/^(https?:|mailto:|tel:|#|data:)/i.test(u)) continue; const target=u.split('#')[0].split('?')[0]; if(!target) continue; let abs=target.startsWith('/')?path.join(root,target.slice(1)):path.resolve(path.dirname(f),target); try{abs=decodeURIComponent(abs);}catch{} refs.push(abs); linkCount++; if(!fs.existsSync(abs)) fail('链接不存在 '+relf+' -> '+u); }
  graph.set(relf,new Set(refs.filter(a=>a.endsWith('.md')&&fs.existsSync(a)).map(rel)));
}
const seen=new Set(); const q=['README.md']; while(q.length){const cur=q.pop(); if(seen.has(cur))continue; seen.add(cur); for(const n of graph.get(cur)||[]) if(!seen.has(n))q.push(n);}
for(const f of docMd.map(rel)) if(!seen.has(f)) fail('文档孤儿（无法从根README到达） '+f);

const mf=path.join(docs,'diagrams/manifest.json'); let manifest;
try{ manifest=JSON.parse(fs.readFileSync(mf,'utf8')); }catch(e){ fail('manifest 读取失败 '+e.message); }
if(manifest){ if(!Array.isArray(manifest.diagrams)||manifest.diagrams.length!==13) fail('manifest 应有13张图'); let prev=0; for(const d of manifest.diagrams||[]){ if(d.order!==prev+1) fail('manifest order 不连续 '+d.id); prev=d.order; if(!d.id||!d.title||!d.summary||!d.svg||!d.png||!d.width||!d.height) fail('manifest 缺字段 '+d.id); for(const k of ['svg','png']){ const p=path.join(docs,'diagrams',d[k]||''); if(!fs.existsSync(p)) fail('manifest 缺文件 '+rel(p)); }
  const svgp=path.join(docs,'diagrams',d.svg||''); if(fs.existsSync(svgp)){ const s=fs.readFileSync(svgp,'utf8'); if(!/<title[ >]/.test(s)||!/<desc[ >]/.test(s)||!s.includes('viewBox="0 0 1600 ')) fail('SVG 元数据不足 '+d.svg); }
  const pngp=path.join(docs,'diagrams',d.png||''); if(fs.existsSync(pngp)){ const b=fs.readFileSync(pngp); if(b.length<24||b.toString('hex',0,8)!=='89504e470d0a1a0a') fail('PNG 签名错误 '+d.png); else { const w=b.readUInt32BE(16), h=b.readUInt32BE(20); if(w!==d.width||h!==d.height) fail('PNG 尺寸与manifest不符 '+d.png+' '+w+'x'+h+' ≠ '+d.width+'x'+d.height); } }
 } }
for(const f of ['docs/diagrams/README.md','docs/evidence/README.md','docs/archive/README.md']) if(!fs.existsSync(path.join(root,f))) fail('缺少目录说明 '+f);

const plain = mdFiles.map(rel);
const facts={markdown_files:mdFiles.length, docs_markdown:docMd.length, relative_links:linkCount, reachable_docs:docMd.filter(f=>seen.has(rel(f))).length, diagrams:manifest?.diagrams?.length||0, png_files:files.filter(p=>p.startsWith(docs+path.sep)&&p.endsWith('.png')).length, fence_errors:fenceErrors, secret_hits:secretErrors, errors:errors.length};
console.log(JSON.stringify(facts));
if(errors.length){ console.error('docs:check FAILED ('+errors.length+')'); for(const e of errors.slice(0,120)) console.error(' - '+e); process.exit(1); }
console.log('docs:check passed: links, reachability, required entries, manifest, PNG dimensions, SVG metadata, fences, secrets, archive banners');
