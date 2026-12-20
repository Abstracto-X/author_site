const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
function load(path){const ctx=vm.createContext({window:{}});vm.runInContext(fs.readFileSync(path,'utf8'),ctx);return ctx.window;}
test('labels and audiences resolve independently',()=>{
 const m=load('js/studio/media-model.js').StudioMedia;
 assert.equal(m.appearance(m.label({},'sfw'),'guest'),'original');
 const safe=m.setAudience(m.label({},'nsfw'),'registered');
 assert.equal(m.appearance(safe,'guest'),'teaser');
 assert.equal(m.appearance(safe,'registered'),'original');
 const extreme=m.label(safe,'nsfw-extreme');
 assert.equal(m.appearance(extreme,'guest'),'blocker');
 assert.throws(()=>m.setAudience(extreme,'public'));
});
test('range selection follows attachment order and toggles preserve others',()=>{
 const m=load('js/studio/media-model.js').StudioMedia;
 assert.deepEqual(Array.from(m.select(['a','b','c','d'],[],'d','b','range').ids),['b','c','d']);
 assert.deepEqual(Array.from(m.select(['a','b','c','d'],['b','c','d'],'d','c','toggle').ids),['b','d']);
});
test('shared geometry uses reader widths and card recipes',()=>{
 const m=load('js/shared/media-layout.js').MediaLayout;
 assert.equal(m.solveOrganicMasonry([{ratio:1}],0,new Map(),600,10).rects.get(0).w,397);
 assert.equal(m.compactMosaic(6,1).visibleCount,5);
});
test('signed feed fails closed if a protected original cannot be resolved',async()=>{
 const m=load('js/shared/media-storage.js').MediaStorage;
 const client={storage:{from:()=>({createSignedUrls:async()=>({data:[{path:'test',signedUrl:'https://example.test/teaser'}]})})}};
 const [p]=await m.signFeed(client,[{items:[{studio_private:true,media_url:'no',blur_thumb_url:'test'},{media_url:'legacy'}]}]);
 assert.equal(p.items[0].media_url,null);assert.equal(p.items[0].locked,true);
 assert.equal(p.items[0].blur_thumb_url,'https://example.test/teaser');assert.equal(p.items[1].media_url,'legacy');
});

test('protected rows never ask Storage to sign a denied original or poster',async()=>{
 const m=load('js/shared/media-storage.js').MediaStorage;
 const client={storage:{from:()=>({createSignedUrls:async paths=>{assert.deepEqual(Array.from(paths),['preview']);return {data:[]};}})}};
 const [p]=await m.signFeed(client,[{items:[{studio_private:true,locked:true,media_url:'original',poster_url:'poster',blur_thumb_url:'preview'}]}]);
 assert.equal(p.items[0].locked,true);assert.equal(p.items[0].media_url,null);assert.equal(p.items[0].poster_url,null);
});
test('Studio modules only address IDs present in the entrypoint and load after shared dependencies',()=>{
 const html=fs.readFileSync('studio.html','utf8');
 const ids=new Set([...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]));
 const code=['shell','media'].map(name=>fs.readFileSync('js/studio/'+name+'.js','utf8')).join(' ');
 for(const m of code.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.has(m[1]),m[1]);
 const scripts=[...html.matchAll(/<script src="([^?"]+)/g)].map(m=>m[1]).filter(f=>!/^https?:\/\//.test(f));
 for(const f of scripts)assert.ok(fs.existsSync(f),f);
 assert.ok(scripts.indexOf('js/shared/media-layout.js')<scripts.indexOf('js/studio/media.js'));
 assert.ok(scripts.indexOf('js/studio/shell.js')<scripts.indexOf('js/studio/media.js'));
});

test('Studio styles do not import the unrelated reader cascade',()=>{
 const html=fs.readFileSync('studio.html','utf8');
 const local=[...html.matchAll(/href="([^"]+\.css)(?:\?[^"]*)?"/g)].map(m=>m[1]).filter(f=>!/^https?:\/\//.test(f));
 assert.deepEqual(local,['styles/studio.css','styles/studio-writer.css','styles/studio-admin.css']);
 const css=fs.readFileSync('styles/studio.css','utf8');
 assert.match(css,/\.mp-mosaic\.layout-lead-2/);
 assert.match(css,/:focus-visible/);
});

test('minimum post tier, higher per-item overrides, floor-clamping, and Access Key preview behave accurately',()=>{
 const m=load('js/studio/media-model.js').StudioMedia;
 const tiers=[
  {id:'t-key',slug:'webnovel-pass',name:'Mature Access Pass',tier_rank:5,is_active:true},
  {id:'t-licker',slug:'resident-licker',name:'Resident Licker',tier_rank:10,is_active:true},
  {id:'t-tyrant',slug:'resident-tyrant',name:'Resident Tyrant',tier_rank:20,is_active:true},
  {id:'t-nemesis',slug:'resident-nemesis',name:'Resident Nemesis',tier_rank:30,is_active:true},
 ];
 const items=[
  {id:'a',content_label:'sfw',studio_audience:'public',required_tier_id:null},
  {id:'b',content_label:'nsfw',studio_audience:'paid',required_tier_id:'t-key',has_custom_tier:false},
  {id:'c',content_label:'nsfw',studio_audience:'paid',required_tier_id:'t-tyrant',has_custom_tier:true},
  {id:'d',content_label:'nsfw-extreme',studio_audience:'paid',required_tier_id:'t-nemesis',has_custom_tier:true},
 ];
 const base=m.inferBaseTierId(items,tiers);
 assert.equal(base,'t-key');

 const promoted=m.setItemTier(items[0],'t-tyrant',base,tiers);
 assert.equal(promoted.studio_audience,'paid');
 assert.equal(promoted.required_tier_id,'t-tyrant');
 assert.equal(promoted.has_custom_tier,true);

 assert.throws(()=>m.setItemTier(items[1],'t-key','t-licker',tiers));

 const reset=m.setItemTier(items[2],'__default__',base,tiers);
 assert.equal(reset.required_tier_id,'t-key');
 assert.equal(reset.has_custom_tier,false);

 const resolved=items.map(it=>m.resolveItemTier(it,base,tiers));
 assert.deepEqual(resolved,[null,'t-key','t-tyrant','t-nemesis']);

 const lowOverride={id:'e',content_label:'nsfw',studio_audience:'paid',required_tier_id:'t-licker',has_custom_tier:true};
 const shifted=m.applyBaseTierChange([items[0],items[1],lowOverride,items[3]],'t-key','t-tyrant',tiers);
 assert.equal(shifted[0].required_tier_id,null);
 assert.equal(shifted[1].required_tier_id,'t-tyrant');
 assert.equal(shifted[1].has_custom_tier,false);
 assert.equal(shifted[2].required_tier_id,'t-tyrant');
 assert.equal(shifted[2].has_custom_tier,false);
 assert.equal(shifted[3].required_tier_id,'t-nemesis');
 assert.equal(shifted[3].has_custom_tier,true);

 const cleared=m.setAudience(items[1],'registered');
 assert.equal(cleared.required_tier_id,null);
 assert.equal(cleared.has_custom_tier,false);

 assert.equal(m.appearance(items[0],'key',null,5),'original');
 assert.equal(m.appearance(items[1],'key',5,5),'original');
 assert.equal(m.appearance(items[2],'key',20,5),'teaser');
 assert.equal(m.appearance(items[3],'key',30,5),'blocker');
 assert.equal(m.appearance(items[3],'paid',30,30),'original');
 assert.equal(m.appearance(items[3],'paid',30,20),'blocker');
 assert.equal(m.appearance(items[3],'paid',30,undefined),'original');
});
