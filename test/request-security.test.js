import assert from "node:assert/strict";
import test from "node:test";
import { validateApiRequest } from "../lib/request-security.js";

const validHeaders = {
  host: "127.0.0.1:4178",
  origin: "http://127.0.0.1:4178",
  "sec-fetch-site": "same-origin",
  "content-type": "application/json; charset=utf-8",
  "x-workbench-request": "1",
};

test("same-origin JSON API mutations are accepted", () => {
  assert.equal(validateApiRequest({ method: "POST", pathname: "/api/projects", headers: validHeaders }), null);
});

test("cross-origin browser API mutations are rejected", () => {
  const result = validateApiRequest({
    method: "POST",
    pathname: "/api/projects",
    headers: { ...validHeaders, origin: "https://attacker.example", "sec-fetch-site": "cross-site" },
  });
  assert.equal(result?.status, 403);
});

test("API mutations require the workbench request marker", () => {
  const headers = { ...validHeaders };
  delete headers["x-workbench-request"];
  assert.equal(validateApiRequest({ method: "DELETE", pathname: "/api/notes/1", headers })?.status, 403);
});

test("API mutations require JSON content", () => {
  const result = validateApiRequest({
    method: "PATCH",
    pathname: "/api/resources/1",
    headers: { ...validHeaders, "content-type": "text/plain" },
  });
  assert.equal(result?.status, 415);
});

test("read-only and non-API requests are unaffected", () => {
  assert.equal(validateApiRequest({ method: "GET", pathname: "/api/state", headers: {} }), null);
  assert.equal(validateApiRequest({ method: "POST", pathname: "/preview", headers: {} }), null);
});
