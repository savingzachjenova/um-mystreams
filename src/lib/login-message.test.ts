import assert from "node:assert/strict";
import test from "node:test";
import { classifyLoginPage } from "./login-message.ts";

const idleForm = `
  Log In to UnitedMasters
  Don't have a UnitedMasters account? Sign Up
  EMAIL ADDRESS
  PASSWORD
  NEXT
  Need to reset your password?
`;

test("the idle login form is not an error", () => {
  assert.equal(classifyLoginPage(idleForm), null);
});

test("a rejected password is a 401", () => {
  const failure = classifyLoginPage(
    "The email or password is invalid. Click here to reset your password.",
  );
  assert.equal(failure?.status, 401);
  assert.match(failure?.message ?? "", /wasn't accepted/);
});

test("a verification step is called out on its own", () => {
  const failure = classifyLoginPage("Enter the 6-digit code sent.");
  assert.equal(failure?.status, 401);
  assert.match(failure?.message ?? "", /verification code/);
});

test("rate limiting is a 429", () => {
  const failure = classifyLoginPage(
    "Temporarily disabled due to too many requests. Please come back later and try again.",
  );
  assert.equal(failure?.status, 429);
});
