import assert from "node:assert/strict";
import test from "node:test";
import {assertStudioConfiguration, authorizeStudioRequest} from "../lib/services/local-request.ts";

test("production and hosted startup fail closed without a handler", async () => {
  for (const [name,value] of [["NODE_ENV","production"],["STUDIO_HOSTED","1"]]) {
    const original = process.env[name];
    try {
      process.env[name] = value;
      assert.throws(assertStudioConfiguration, /authorization handler/);
      assert.equal((await authorizeStudioRequest(new Request("http://localhost"), "x")).status,503);
    } finally {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    }
  }
});

test("both local routes share one bounded rolling window", async t => {
  t.mock.timers.enable({apis:["Date"],now:1000});
  const request = new Request("http://localhost", {headers:{
    origin:"http://localhost","x-studyforge-video":"1","x-studyforge-image":"1"
  }});
  for (let i=0;i<30;i++) assert.equal(await authorizeStudioRequest(request,"x-studyforge-video"),null);
  const limited = await authorizeStudioRequest(request,"x-studyforge-image");
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get("Retry-After"),"60");
  t.mock.timers.tick(60000);
  assert.equal(await authorizeStudioRequest(request,"x-studyforge-image"),null);
});
