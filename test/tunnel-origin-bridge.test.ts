import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startTunnelOriginBridge } from '../scripts/tunnel-origin-bridge.mjs';

test('authenticated tunnel adapts only the exact origin and preserves host confirmation', async t => {
  const received: http.IncomingHttpHeaders[] = [];
  const host = http.createServer((req, res) => { received.push(req.headers); res.end('ok'); });
  await new Promise<void>(resolve => host.listen(0, '127.0.0.1', resolve));
  t.after(() => {host.closeAllConnections();host.close();});
  const target = `http://127.0.0.1:${(host.address() as any).port}`;
  const bridge = await startTunnelOriginBridge({target,publicOrigin:'https://delivery.example.test',basic:Buffer.from('user:password').toString('base64'),bearer:'test-token'});
  t.after(() => bridge.close());
  const auth = {Authorization:'Bearer test-token'};
  const headers = {...auth, Origin:'https://delivery.example.test','Sec-Fetch-Site':'same-origin','Content-Type':'application/json','X-Delivery-Confirmed':'yes','X-Forwarded-Host':'evil.test'};
  const r = await fetch(bridge.target+'/api/custom-plugins/demo/call',{method:'POST',headers,body:'{}'});
  assert.equal(r.status,200); await r.text();
  assert.equal(received[0].host,new URL(target).host);
  assert.equal(received[0].origin,target);
  assert.equal(received[0]['x-delivery-confirmed'],'yes');
  assert.equal(received[0].authorization,undefined);
  assert.equal(received[0]['x-forwarded-host'],undefined);
  for (const override of [{Origin:'https://evil.test'}, {Origin:'null'}, {'Sec-Fetch-Site':'cross-site'}, {'Sec-Fetch-Site':'same-site'}, {Authorization:'Bearer wrong'}]) {
    const r=await fetch(bridge.target+'/api/custom-plugins',{method:'POST',headers:{...headers,...override},body:'{}'});
    assert.ok([401,403].includes(r.status)); await r.text();
  }
  const absent=await fetch(bridge.target+'/api/custom-plugins',{method:'POST',headers:auth,body:'{}'});
  assert.equal(absent.status,403);await absent.text();
  const unauth=await fetch(bridge.target+'/api/custom-plugins');assert.equal(unauth.status,401);await unauth.text();
  assert.equal(received.length,1);
  const basic=await fetch(bridge.target+'/api/custom-plugins/protocol',{headers:{Authorization:'Basic '+Buffer.from('user:password').toString('base64')}});
  assert.equal(basic.status,200);await basic.text();
  const noConfirmation=await fetch(bridge.target+'/api/test',{method:'POST',headers:{...auth,Origin:'https://delivery.example.test'},body:'{}'});
  await noConfirmation.text();assert.equal(received.at(-1)?.['x-delivery-confirmed'],undefined);
});

test('bridge rejects nonlocal targets, ambiguous origins and missing authentication', async () => {
  const valid={target:'http://127.0.0.1:5199',publicOrigin:'https://delivery.example.test',bearer:'test'};
  for(const override of [{target:'https://evil.test'}, {publicOrigin:'http://delivery.example.test'}, {publicOrigin:'https://delivery.example.test/path'}, {bearer:''}]) await assert.rejects(startTunnelOriginBridge({...valid,...override}));
});
