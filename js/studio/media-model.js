(function () {
  'use strict';
  const defaults = {sfw:'public',nsfw:'paid','nsfw-extreme':'paid'};
  function label(item,value) {
    if (!Object.hasOwn(defaults,value)) throw new Error('Choose a content label.');
    const nextAudience = defaults[value];
    if (nextAudience !== 'paid') {
      return {...item,content_label:value,studio_audience:nextAudience,required_tier_id:null,has_custom_tier:false};
    }
    return {...item,content_label:value,studio_audience:nextAudience};
  }
  function setAudience(item,value) {
    if (!['public','registered','paid'].includes(value) || (value==='public' && item.content_label!=='sfw') ||
        (item.content_label==='nsfw-extreme' && value!=='paid')) throw new Error('That audience is not available for the selected labels.');
    if (value !== 'paid') {
      return {...item,studio_audience:value,required_tier_id:null,has_custom_tier:false};
    }
    return {...item,studio_audience:value};
  }
  function tierRank(tiers,tierId) {
    if (!tierId || !Array.isArray(tiers)) return null;
    const found = tiers.find(t=>t && t.id===tierId);
    return found && Number.isFinite(Number(found.tier_rank)) ? Number(found.tier_rank) : null;
  }
  function inferBaseTierId(items,tiers,postTierId) {
    if (postTierId && Array.isArray(tiers) && tiers.some(t=>t && t.id===postTierId)) return postTierId;
    if (!Array.isArray(items) || !Array.isArray(tiers)) return '';
    let lowest = null;
    for (const it of items) {
      if (!it || it.studio_audience !== 'paid' || !it.required_tier_id) continue;
      const tier = tiers.find(t=>t && t.id===it.required_tier_id);
      if (!tier) continue;
      const rank = Number(tier.tier_rank);
      if (!Number.isFinite(rank)) continue;
      if (!lowest || rank < lowest.rank) lowest = {id:tier.id,rank};
    }
    return lowest ? lowest.id : '';
  }
  function resolveItemTier(item,baseTierId,tiers) {
    if (!item || item.studio_audience !== 'paid') return null;
    const baseRank = tierRank(tiers,baseTierId);
    const itemId = item.required_tier_id || '';
    const itemRank = tierRank(tiers,itemId);
    if (itemId && itemRank !== null && (baseRank === null || itemRank >= baseRank)) {
      return itemId;
    }
    return baseTierId || null;
  }
  function setItemTier(item,tierId,baseTierId,tiers) {
    if (tierId === '__default__' || (baseTierId && tierId === baseTierId)) {
      return {...item,studio_audience:'paid',required_tier_id:baseTierId||null,has_custom_tier:false};
    }
    const nextRank = tierRank(tiers,tierId);
    if (nextRank === null) throw new Error('Choose a valid gating tier.');
    const baseRank = tierRank(tiers,baseTierId);
    if (baseRank !== null && nextRank < baseRank) {
      throw new Error('Individual tier cannot be lower than the post minimum tier.');
    }
    return {...item,studio_audience:'paid',required_tier_id:tierId,has_custom_tier:Boolean(baseTierId && tierId !== baseTierId)};
  }
  function applyBaseTierChange(items,prevBaseTierId,nextBaseTierId,tiers) {
    const nextRank = tierRank(tiers,nextBaseTierId);
    return (Array.isArray(items) ? items : []).map(it=>{
      if (!it || it.studio_audience !== 'paid') return it;
      const curId = it.required_tier_id || '';
      if (!it.has_custom_tier || !curId || curId === prevBaseTierId) {
        return {...it,required_tier_id:nextBaseTierId||null,has_custom_tier:false};
      }
      const curRank = tierRank(tiers,curId);
      if (nextRank !== null && curRank !== null && curRank < nextRank) {
        return {...it,required_tier_id:nextBaseTierId||null,has_custom_tier:false};
      }
      return {...it,required_tier_id:curId,has_custom_tier:Boolean(nextBaseTierId && curId !== nextBaseTierId)};
    });
  }
  function appearance(item,viewer,itemTierRank,viewerRank) {
    if (viewer==='author' || item.studio_audience==='public') return 'original';
    if (item.studio_audience==='registered' && ['registered','key','paid'].includes(viewer)) return 'original';
    if (item.studio_audience==='paid') {
      if (viewer==='paid' && (viewerRank===undefined || viewerRank===null)) return 'original';
      if (viewer==='key' || (viewerRank!==undefined && viewerRank!==null)) {
        if (itemTierRank!=null && viewerRank!=null && Number(viewerRank)>=Number(itemTierRank)) return 'original';
        return item.content_label==='nsfw' ? 'teaser' : 'blocker';
      }
    }
    return item.content_label==='nsfw' ? 'teaser' : 'blocker';
  }
  function select(order,selected,anchor,id,mode) {
    if (!order.includes(id)) return {ids:selected,anchor};
    if (mode==='range' && order.includes(anchor)) {
      const [a,b]=[order.indexOf(anchor),order.indexOf(id)].sort((x,y)=>x-y);
      return {ids:order.slice(a,b+1),anchor};
    }
    const set=new Set(mode==='toggle'?selected:[]);
    if (set.has(id)) set.delete(id); else set.add(id);
    return {ids:order.filter(key=>set.has(key)),anchor:id};
  }
  window.StudioMedia={label,setAudience,tierRank,inferBaseTierId,resolveItemTier,setItemTier,applyBaseTierChange,appearance,select};
}());
