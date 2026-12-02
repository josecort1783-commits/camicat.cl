const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {PGlite} = require('@electric-sql/pglite');

test('validation creation recovers without releasing open or paid attempts', async () => {
  const db = new PGlite();
  try {
    await db.exec('create schema camicat_private; create role anon; create role authenticated;');
    for (const file of ['20261201210000_validation_purchase.sql', '20261201233000_recover_validation_creation.sql', '20261201234500_expire_validation_sessions.sql', '20261201235500_restart_interrupted_validation.sql','20261202014000_validation_receipts.sql']) {
      await db.exec(readFileSync('../supabase/migrations/' + file, 'utf8'));
    }
    await db.exec("insert into camicat_private.validation_access values(true,encode(sha256(convert_to('test-secret','UTF8')),'hex'));");
    const call = async (operation, reference, token = null) =>
      (await db.query('select camicat_validation_order($1,$2,$3,$4) as result', ['test-secret', operation, reference, token])).rows[0].result;
    await assert.rejects(db.query("select camicat_validation_order('wrong','start','foreign')"));
    await db.exec("insert into camicat_private.validation_purchases(buy_order,session_id,created_at) values('stale',gen_random_uuid(),now()-interval '6 minutes');");
    assert.equal((await call('start', 'first')).state, 'creating');
    assert.equal((await db.query("select state from camicat_private.validation_purchases where buy_order='stale'")).rows[0].state, 'failed');
    assert.equal((await call('start', 'second')).buy_order, 'first');
    assert.equal((await call('release', 'second')).state, null);
    assert.equal((await call('release', 'first')).state, 'failed');
    assert.equal((await call('start', 'second')).buy_order, 'second');
    await call('attach', 'second', 'gateway-token');
    assert.equal((await call('release', 'second')).state, null);
    assert.equal((await call('start', 'third')).state, 'open');
    assert.equal((await call('expire','second','gateway-token')).state,'open');
    await db.exec("update camicat_private.validation_purchases set created_at=now()-interval '7 minutes' where buy_order='second';");
    assert.equal((await call('expire','second','gateway-token')).state,'failed');
    assert.equal((await call('claim','second','gateway-token')).commit_claimed,false);
    assert.equal((await call('start','third')).state,'creating');
    await call('attach','third','next-token');
    await db.exec("update camicat_private.validation_purchases set created_at=now()-interval '7 minutes' where buy_order='third';");
    assert.equal((await call('claim','third','next-token')).commit_claimed,true);
    assert.equal((await call('claim','third','next-token')).commit_claimed,false);
    assert.equal((await call('expire','third','next-token')).state,'open');
    await call('paid', 'third', 'next-token');
    assert.equal((await call('release', 'third')).state, null);
    assert.equal((await call('start', 'fourth')).state, 'paid');
    assert.equal((await call('receipt','third')).state,'paid');
    assert.equal((await call('latest',null)).buy_order,'third');
    await db.exec("set role anon;");
    await assert.rejects(db.query('select * from camicat_private.validation_purchases'));
  } finally { await db.close(); }
});

test('restart and commit claims are mutually exclusive for the same attempt', async () => {
  const db=new PGlite();
  try {
    await db.exec('create schema camicat_private; create role anon; create role authenticated;');
    for(const file of ['20261201210000_validation_purchase.sql','20261201233000_recover_validation_creation.sql','20261201234500_expire_validation_sessions.sql','20261201235500_restart_interrupted_validation.sql','20261202014000_validation_receipts.sql']) {
      await db.exec(readFileSync('../supabase/migrations/'+file,'utf8'));
    }
    await db.exec("insert into camicat_private.validation_access values(true,encode(sha256(convert_to('test-secret','UTF8')),'hex'));");
    const call=async(operation,reference,token=null)=>
      (await db.query('select camicat_validation_order($1,$2,$3,$4) as result',['test-secret',operation,reference,token])).rows[0].result;
    await call('start','first');await call('attach','first','first-token');
    assert.equal((await call('restart','first','first-token')).state,'failed');
    assert.equal((await call('claim','first','first-token')).commit_claimed,false);
    await call('start','second');await call('attach','second','second-token');
    assert.equal((await call('claim','second','second-token')).commit_claimed,true);
    assert.equal((await call('restart','second','second-token')).state,'open');
    await call('paid','second','second-token');
    assert.equal((await call('restart','second','second-token')).state,'paid');
    assert.equal((await call('start','third')).state,'paid');
  } finally {await db.close();}
});
