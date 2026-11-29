import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { upstreamError, normalizeKey } from '../api/trades.js';
import { readFileSync } from 'node:fs';
const response = () => ({ headers:{}, setHeader(k,v){this.headers[k]=v;}, status(n){this.statusCode=n;return this;}, json(v){this.body=v;return this;}, send(v){this.body=v;return this;} });
const req = { method:'POST', body:{code:'47290',month:'202610',pageNo:1} };
test('gateway error 04 is detected rather than reported as no trades', () => {
 assert.equal(upstreamError('<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>HTTP_ERROR</errMsg><returnReasonCode>04</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>').code, '04');
 assert.equal(upstreamError('<response><header><resultCode>000</resultCode></header><body><items/></body></response>'),null);
 assert.equal(normalizeKey('abc%2Bdef%3D'), 'abc+def=');
});
test('handler separates missing key, validation, upstream error and successful empty data', async () => {
 const priorKey=process.env.PUBLIC_DATA_SERVICE_KEY, priorFetch=globalThis.fetch;
 try {
  delete process.env.PUBLIC_DATA_SERVICE_KEY;
  let r=response(); await handler(req,r); assert.equal(r.statusCode,503);
  r=response(); await handler({...req,body:{code:'bad',month:'202613'}},r); assert.equal(r.statusCode,400);
  process.env.PUBLIC_DATA_SERVICE_KEY='unit%2Bsecret';
  globalThis.fetch=async url=>{ assert.equal(new URL(url).searchParams.get('serviceKey'),'unit+secret'); return new Response('<OpenAPI_ServiceResponse><returnReasonCode>04</returnReasonCode></OpenAPI_ServiceResponse>'); };
  r=response(); await handler(req,r); assert.equal(r.statusCode,502); assert.equal(r.body.upstreamCode,'04'); assert.ok(!JSON.stringify(r.body).includes('unit'));
  globalThis.fetch=async()=>new Response('<response><header><resultCode>000</resultCode></header><body><items/><totalCount>0</totalCount></body></response>');
  r=response(); await handler(req,r); assert.equal(r.statusCode,200);
  globalThis.fetch=async()=>new Response('<html>bad gateway</html>');
  r=response(); await handler(req,r); assert.equal(r.statusCode,502);
  globalThis.fetch=async()=>{throw new DOMException('request secret URL','TimeoutError')};
  r=response(); await handler(req,r); assert.equal(r.statusCode,502); assert.ok(!JSON.stringify(r.body).includes('secret'));
 } finally { globalThis.fetch=priorFetch; if(priorKey===undefined)delete process.env.PUBLIC_DATA_SERVICE_KEY;else process.env.PUBLIC_DATA_SERVICE_KEY=priorKey; }
});
test('browser scripts compile and recognize gateway error fields',()=>{
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(m[1]);
 assert.ok(html.includes("val(doc,'returnReasonCode')"));
 assert.ok(!html.includes('serviceKey='));
});
