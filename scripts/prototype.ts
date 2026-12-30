import {build} from 'vite';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const bundle=await build({configFile:false,build:{
  lib:{entry:'tests/prototype-entry.ts',name:'Prototype',formats:['iife']},write:false,
  cssTarget:['chrome123','firefox120','safari17.5']
}});
if(!Array.isArray(bundle))throw Error('プロトタイプの生成に失敗しました');
const assets=bundle.flatMap(b=>b.output);
const js=assets.map(o=>o.type==='chunk'?o.code:'').join('\n').replace(/<\/script/gi,'<\\/script');
const css=assets.map(o=>o.type==='asset'&&o.fileName.endsWith('.css')?o.source:'').join('\n');
if(!js.trim()||!css.trim())throw Error('JSまたはCSSがありません');
const notices=readFileSync('THIRD_PARTY_NOTICES.md','utf8').replaceAll('&','&amp;').replaceAll('<','&lt;');
mkdirSync('.cache',{recursive:true});
writeFileSync('.cache/prototype.html',`<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>試用版</title>
<style>${css}
#demo{background:#403584;color:white;text-align:center;font-size:12px;padding:5px}#demo a,#demo button{background:none;color:inherit;text-decoration:underline}
#rights{margin:16px;font-size:12px;overflow-wrap:anywhere;white-space:pre-wrap}
</style><body><aside id="demo">試用版　架空データ・専用保存領域　<button>初期値に戻す</button>　<a href="?blank#exchange">自分のJSONを試す</a></aside>
<div id="app"></div><details id="rights"><summary>権利表示</summary>${notices}</details>
<script>${js}</script></body></html>`);
