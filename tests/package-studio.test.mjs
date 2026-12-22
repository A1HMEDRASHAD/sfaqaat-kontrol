import test from "node:test"; import assert from "node:assert/strict"; import {readFileSync} from "node:fs";
import {resolveDeviceLimit} from "../js/core/catalog.js";
test("package studio dynamic limits",()=>{
 assert.equal(resolveDeviceLimit({maxDevices:5},{maxDevices:1},{}),5); // كما الجسر: حد الاشتراك قبل الباقة
 assert.equal(resolveDeviceLimit({maxDevicesOverride:3},{maxDevices:1},{}),3);
 const s=readFileSync(new URL("../js/modules/subscriptions-packages.js",import.meta.url),"utf8");
 for(const x of ["pk-profiles","pk-desc","pk-preview","maxProfiles"]) assert.ok(s.includes(x),x);
});
