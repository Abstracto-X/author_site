const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { webcrypto, createHash } = require('node:crypto');
const vm = require('node:vm');

function section(file, start, end) {
    const source = readFileSync(file, 'utf8');
    const a = source.indexOf(start);
    const b = source.indexOf(end, a);
    assert.ok(a >= 0 && b > a);
    return source.slice(a, b);
}

test('Writer generates one random lifetime code and sends only its normalized hash and prefix', async () => {
    const source = section('writer.html', 'const AccessPanel =', 'const Dashboard =');
    const fields = {
        'access-uses': { reportValidity: () => true, valueAsNumber: 10000 },
        'access-code': { value: '' }, 'access-output': {hidden:true},
        'writer-access': {querySelectorAll: () => []}, 'access-status': {}
    };
    const inserts = [];
    const panel = vm.runInNewContext(source + 'AccessPanel', {
        crypto:webcrypto, TextEncoder, DB:{adminId:'admin'},
        MockDB:{tiers:[{slug:'webnovel-pass', tier_rank:5, is_active:true, id:'pass'}]},
        rankOf:t => t.tier_rank, document:{getElementById:id => fields[id]},
        supabaseClient:{from:table => ({insert:record => inserts.push({table,record})})},
        runWriterMutation:async () => ({error:null})
    });
    panel.keys = async () => {};
    for (let i = 0; i < 200; i++) assert.match(panel.wordCode(), /^[A-Z][a-z]{2,4}[A-Z][a-z]{2,4}$/);
    await panel.generate();
    await panel.generate();
    const code = fields['access-code'].value;
    assert.match(code, /^[A-Z][a-z]{2,4}[A-Z][a-z]{2,4}$/);
    assert.equal(inserts.length, 1);
    const {table,record} = inserts[0];
    assert.equal(table, 'access_keys');
    assert.equal(record.key_hash, createHash('sha256').update(code.toUpperCase()).digest('hex'));
    assert.equal(record.key_prefix, code.slice(0,4).toUpperCase());
    assert.equal(record.tier_id, 'pass');
    assert.equal(record.entitlement_duration_days, null);
    assert.equal(record.max_uses, 10000);
    assert.ok(!JSON.stringify(record).includes(code));
});

test('Admin shortcuts leave stored word count alone and full edits recalculate it', async () => {
    const source = section('admin.html', 'saveChapter: async (id, record', 'deleteChapter: async');
    const query = {update:r => {query.row=r; return query;}, eq:()=>query, select:()=>query, single:()=>({data:query.row})};
    const save = vm.runInNewContext('({' + source + '}).saveChapter', {
        Utils:{htmlToPlainText:s => s}, supabaseClient:{from:()=>query}
    });
    for (const record of [{is_nsfw:true},{required_tier_id:null}])
        assert.ok(!Object.hasOwn(await save('chapter',record), 'word_count'));
    assert.equal((await save('chapter',{content:'two words'})).word_count, 2);
});

test('reader ignores stale mature previews and resumes guest redemption once after store change', () => {
    const state = vm.runInNewContext(section('js/subscription/backend.js', 'function backendStateToAether', 'function mergeConsecutiveSystemBlocks') + 'backendStateToAether');
    assert.equal(state({is_nsfw:true,access_state:'locked_mature_code',preview_text:'secret'}), 'locked');
    assert.equal(state({access_state:'locked_tier',preview_text:'teaser'}), 'preview');
    const file = 'js/subscription/events.js';
    const values = new Map();
    let opened = 0;
    const ctx = vm.createContext({
        CONFIG:{siteKey:'site'}, store:{}, authState:{}, saveStore(){}, toast(){}, openMembershipJourney(){},
        sessionStorage:{setItem:(k,v)=>values.set(k,v), getItem:k=>values.get(k), removeItem:k=>values.delete(k)},
        accessKeysEnabled:()=>true, byId:id=>id==='chapter', sheetRedeem(){}, openSheet(){ opened++; }
    });
    vm.runInContext(section(file,'function rememberReturn','let chapterAccessAttempt') +
        section(file,'function resumeChapterRedemption','async function redeemKey') +
        'function click(el){switch("redeem-access-code"){' + section(file,'case "redeem-access-code"', 'case "membership-email-mode"') + '}}', ctx);
    ctx.click({dataset:{chapterId:'chapter'}});
    ctx.store = {};
    ctx.authState.user = {id:'reader'};
    ctx.resumeChapterRedemption();
    ctx.resumeChapterRedemption();
    assert.equal(ctx.store.pendingReturn, 'chapter');
    assert.equal(opened, 1);
});
