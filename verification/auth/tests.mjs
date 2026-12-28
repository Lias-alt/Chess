import test from "node:test";
import assert from "node:assert/strict";

const origin = "http://127.0.0.1:8788";
let serial = 0;
const nextIp = () => `192.0.2.${++serial}`;
const email = (label) => `${label}-${Date.now()}@example.test`;

async function post(path, payload, { invite, cookie, ip, originHeader = origin } = {}) {
  const headers = { "content-type": "application/json", "cf-connecting-ip": ip ?? nextIp() };
  if (originHeader) headers.origin = originHeader;
  if (invite) headers["x-chess-invite"] = invite;
  if (cookie) headers.cookie = cookie;
  return fetch(`${origin}${path}`, { method: "POST", headers, body: JSON.stringify(payload ?? {}) });
}

async function get(path, cookie, ip = nextIp(), originHeader = origin) {
  const headers = { "cf-connecting-ip": ip };
  if (originHeader) headers.origin = originHeader;
  if (cookie) headers.cookie = cookie;
  return fetch(`${origin}${path}`, { headers });
}

async function createInvite(invitedEmail) {
  const response = await post("/_spike/invite", { email: invitedEmail });
  assert.equal(response.status, 201);
  return (await response.json()).token;
}

async function inviteUses(token) {
  return (await (await post("/_spike/invite-uses", { token })).json()).uses;
}

function cookiePair(response) {
  const value = response.headers.get("set-cookie");
  assert.ok(value, "response should set a session cookie");
  assert.match(value, /HttpOnly/i);
  assert.match(value, /SameSite=Lax/i);
  assert.match(value, /Secure/i);
  assert.match(value, /Path=\//i);
  return value.split(";", 1)[0];
}

test("versioned migrations include Better Auth tables and email-bound invite policy", async () => {
  const response = await get("/_spike/status");
  const status = await response.json();
  for (const table of ["user", "session", "account", "verification", "rateLimit", "invites"]) {
    assert.ok(status.tables.includes(table), `missing ${table}`);
  }
});

test("server notification inbox requires a session and read changes are session scoped", async () => {
  assert.equal((await get("/api/v1/notifications")).status, 401);
  assert.equal((await fetch(`${origin}/api/v1/notifications/00000000-0000-4000-8000-000000000001`, { method: "PATCH", headers: { "content-type": "application/json", origin }, body: JSON.stringify({ action: "read" }) })).status, 401);
});

test("private API requires a session and auth endpoints enforce trusted origins", async () => {
  assert.equal((await get("/api/v1/me")).status, 401);
  const noOrigin = await post("/api/auth/sign-in/email", { email: email("csrf-no-origin"), password: "invalid" }, { originHeader: "" });
  assert.equal(noOrigin.status, 403);
  const foreignOrigin = await post("/api/auth/sign-in/email", { email: email("csrf-foreign"), password: "invalid" }, { originHeader: "https://untrusted.invalid" });
  assert.equal(foreignOrigin.status, 403);
});

test("production auth fails closed when Cloudflare request metadata is absent", async () => {
  const response = await get("/_spike/production-auth-check");
  assert.equal(response.status, 503);
});

test("failed signup leaves an invitation unused and concurrent use creates only one account", async () => {
  const failedEmail = email("retry-invite");
  const retryToken = await createInvite(failedEmail);
  const weak = await post("/api/auth/sign-up/email", { name: "Retry", email: failedEmail, password: "short" }, { invite: retryToken });
  assert.ok(weak.status >= 400);
  const retry = await post("/api/auth/sign-up/email", { name: "Retry", email: failedEmail, password: "Test-only-Password-93!" }, { invite: retryToken });
  assert.equal(retry.status, 200, await retry.clone().text());
  assert.equal(await inviteUses(retryToken), 1);

  const targetEmail = email("race-invite");
  const token = await createInvite(targetEmail);
  const missing = await post("/api/auth/sign-up/email", { name: "No Invite", email: email("no-invite"), password: "Test-only-Password-93!" });
  assert.ok(missing.status >= 400);
  const wrongEmail = await post("/api/auth/sign-up/email", { name: "Wrong Person", email: email("wrong-invite-email"), password: "Test-only-Password-93!" }, { invite: token });
  assert.ok(wrongEmail.status >= 400);

  const simultaneous = await Promise.all([
    post("/api/auth/sign-up/email", { name: "Test One", email: targetEmail, password: "Test-only-Password-93!" }, { invite: token }),
    post("/api/auth/sign-up/email", { name: "Test Two", email: targetEmail, password: "Test-only-Password-93!" }, { invite: token }),
  ]);
  assert.equal(simultaneous.filter((response) => response.ok).length, 1);
  assert.equal(simultaneous.filter((response) => response.status >= 400).length, 1);
  assert.equal(await inviteUses(token), 1);
  const accepted = simultaneous.find((response) => response.ok);
  const body = await accepted.json();
  assert.ok(body.user?.id);
  assert.equal("password" in body.user, false);
  const cookie = cookiePair(accepted);
  const meResponse = await get("/api/v1/me", cookie);
  assert.equal(meResponse.status, 200);
  const me = await meResponse.json();
  assert.equal(me.user.id, body.user.id);
  assert.equal("email" in me.user, false);
  assert.equal("password" in me.user, false);
});

test("login, session lookup, revocation, logout and account suspension work", async () => {
  const address = email("session");
  const token = await createInvite(address);
  const signup = await post("/api/auth/sign-up/email", { name: "Session Test", email: address, password: "Test-only-Password-93!" }, { invite: token });
  assert.equal(signup.status, 200, await signup.clone().text());
  const cookie = cookiePair(signup);

  const sessionResponse = await get("/api/auth/get-session", cookie);
  assert.equal(sessionResponse.status, 200);
  assert.match(sessionResponse.headers.get("cache-control") ?? "", /no-store/i);
  const sessionData = await sessionResponse.json();
  assert.ok(sessionData?.session?.token);
  assert.equal(sessionData.user.email, address);
  assert.equal("password" in sessionData.user, false);

  const badLogin = await post("/api/auth/sign-in/email", { email: address, password: "incorrect-password" });
  assert.equal(badLogin.status, 401);
  const revoked = await post("/api/auth/revoke-session", { token: sessionData.session.token }, { cookie });
  assert.equal(revoked.status, 200);
  assert.equal(await (await get("/api/auth/get-session", cookie)).json(), null);

  const login = await post("/api/auth/sign-in/email", { email: address, password: "Test-only-Password-93!" });
  assert.equal(login.status, 200, await login.clone().text());
  const loginCookie = cookiePair(login);
  assert.equal((await get("/api/v1/me", loginCookie)).status, 200);
  const current = await (await get("/api/auth/get-session", loginCookie)).json();
  const suspended = await post("/_spike/suspend", { authUserId: current.user.id });
  assert.equal((await suspended.json()).status, "disabled");
  assert.equal(await (await get("/api/auth/get-session", loginCookie)).json(), null);
  assert.equal((await get("/api/v1/me", loginCookie)).status, 401);
  const blockedLogin = await post("/api/auth/sign-in/email", { email: address, password: "Test-only-Password-93!" });
  assert.equal(blockedLogin.status, 403);
  assert.equal((await post("/api/auth/sign-out", {}, { cookie: loginCookie })).status, 200);
});

test("expired sessions are rejected by Better Auth and protected profile APIs", async () => {
  const address = email("expired-session");
  const token = await createInvite(address);
  const signup = await post("/api/auth/sign-up/email", { name: "Expiry Test", email: address, password: "Test-only-Password-93!" }, { invite: token });
  assert.equal(signup.status, 200);
  const cookie = cookiePair(signup);
  const session = await (await get("/api/auth/get-session", cookie)).json();
  const expired = await post("/_spike/expire-session", { token: session.session.token });
  assert.equal((await expired.json()).changed, 1);
  assert.equal(await (await get("/api/auth/get-session", cookie)).json(), null);
  assert.equal((await get("/api/v1/me", cookie)).status, 401);
});

test("password reset endpoints are disabled until a safe delivery channel exists", async () => {
  const request = await post("/api/auth/request-password-reset", { email: email("reset"), redirectTo: `${origin}/reset` });
  assert.equal(request.status, 404);
});

test("profile editing, one-time admin bootstrap, invitation management and account controls are role protected", async () => {
  const firstEmail = email("admin-bootstrap");
  assert.equal((await (await get("/api/v1/admin/first-invite-status", null)).json()).available, true);
  assert.equal((await post("/api/v1/admin/first-invite", { email: firstEmail, expiresInDays: 7, bootstrapToken: "wrong-token-value-which-is-long-enough-123" })).status, 403);
  const firstInviteResponse = await post("/api/v1/admin/first-invite", { email: firstEmail, expiresInDays: 7, bootstrapToken: "auth-spike-only-admin-bootstrap-token-32chars" });
  assert.equal(firstInviteResponse.status, 201, await firstInviteResponse.clone().text());
  const firstInvite = await firstInviteResponse.json();
  assert.equal((await post("/api/v1/admin/first-invite", { email: email("second-first-invite"), expiresInDays: 7, bootstrapToken: "auth-spike-only-admin-bootstrap-token-32chars" })).status, 409);
  const firstSignup = await post("/api/auth/sign-up/email", { name: "Private Admin", email: firstEmail, password: "Test-only-Password-93!" }, { invite: firstInvite.token });
  assert.equal(firstSignup.status, 200, await firstSignup.clone().text());
  const adminCookie = cookiePair(firstSignup);
  assert.equal((await get("/api/v1/admin/users", adminCookie)).status, 403);
  assert.equal((await (await get("/api/v1/admin/bootstrap-status", adminCookie)).json()).available, true);
  assert.equal((await post("/api/v1/admin/invites", { email: email("csrf-admin"), expiresInDays: 7 }, { cookie: adminCookie, originHeader: "https://untrusted.invalid" })).status, 403);
  assert.equal((await post("/api/v1/admin/bootstrap", { token: "wrong-token-value-which-is-long-enough-123" }, { cookie: adminCookie })).status, 403);
  const bootstrapped = await post("/api/v1/admin/bootstrap", { token: "auth-spike-only-admin-bootstrap-token-32chars" }, { cookie: adminCookie });
  assert.equal(bootstrapped.status, 200, await bootstrapped.clone().text());
  assert.equal((await (await get("/api/v1/me", adminCookie)).json()).user.role, "admin");
  assert.equal((await post("/api/v1/admin/bootstrap", { token: "auth-spike-only-admin-bootstrap-token-32chars" }, { cookie: adminCookie })).status, 409);

  const profile = await fetch(`${origin}/api/v1/me/profile`, { method: "PATCH", headers: { cookie: adminCookie, origin, "cf-connecting-ip": nextIp(), "content-type": "application/json" }, body: JSON.stringify({ displayName: "Karo Admin", bio: "Eigener Text", visibility: "hidden", showPresence: false }) });
  assert.equal(profile.status, 200, await profile.clone().text());
  assert.equal((await profile.json()).user.displayName, "Karo Admin");
  const invalidProfile = await fetch(`${origin}/api/v1/me/profile`, { method: "PATCH", headers: { cookie: adminCookie, origin, "cf-connecting-ip": nextIp(), "content-type": "application/json" }, body: JSON.stringify({ displayName: "", bio: "x", visibility: "public", showPresence: false }) });
  assert.equal(invalidProfile.status, 400);

  const memberEmail = email("admin-invitee");
  const matchingInvite = await post("/api/v1/admin/invites", { email: memberEmail, expiresInDays: 7 }, { cookie: adminCookie });
  assert.equal(matchingInvite.status, 201);
  const matchingInviteData = await matchingInvite.json();
  assert.equal(typeof matchingInviteData.token, "string");
  const inviteList = await (await get("/api/v1/admin/invites", adminCookie)).json();
  assert.ok(inviteList.invites.some((item) => item.id === matchingInviteData.id));
  assert.equal(JSON.stringify(inviteList).includes(matchingInviteData.token), false);
  const memberSignup = await post("/api/auth/sign-up/email", { name: "Private Member", email: memberEmail, password: "Test-only-Password-93!" }, { invite: matchingInviteData.token });
  assert.equal(memberSignup.status, 200, await memberSignup.clone().text());
  const memberCookie = cookiePair(memberSignup);
  assert.equal((await get("/api/v1/admin/invites", memberCookie)).status, 403);
  const member = (await (await get("/api/v1/me", memberCookie)).json()).user;

  const revokedEmail = email("revoked-invite");
  const revocable = await post("/api/v1/admin/invites", { email: revokedEmail, expiresInDays: 7 }, { cookie: adminCookie });
  const revocableData = await revocable.json();
  assert.equal((await post(`/api/v1/admin/invites/${revocableData.id}/revoke`, {}, { cookie: adminCookie })).status, 200);
  const rejected = await post("/api/auth/sign-up/email", { name: "Revoked", email: revokedEmail, password: "Test-only-Password-93!" }, { invite: revocableData.token });
  assert.ok(rejected.status >= 400);

  const suspended = await post(`/api/v1/admin/users/${member.id}/suspend`, {}, { cookie: adminCookie });
  assert.equal(suspended.status, 200, await suspended.clone().text());
  assert.equal(await (await get("/api/v1/me", memberCookie)).status, 401);
  const blockedLogin = await post("/api/auth/sign-in/email", { email: memberEmail, password: "Test-only-Password-93!" });
  assert.equal(blockedLogin.status, 403);
  assert.equal((await post(`/api/v1/admin/users/${member.id}/unsuspend`, {}, { cookie: adminCookie })).status, 200);
  const restoredLogin = await post("/api/auth/sign-in/email", { email: memberEmail, password: "Test-only-Password-93!" });
  assert.equal(restoredLogin.status, 200);
  const restoredCookie = cookiePair(restoredLogin);

  const ownSuspend = await post(`/api/v1/admin/users/${member.id}/suspend`, {}, { cookie: restoredCookie });
  assert.equal(ownSuspend.status, 403);
  const lastAdmin = await post(`/api/v1/admin/users/${(await (await get("/api/v1/me", adminCookie)).json()).user.id}/suspend`, {}, { cookie: adminCookie });
  assert.equal(lastAdmin.status, 409);
});

test("private social directory, friendship state transitions, blocking and profile visibility are server authorized", async () => {
  async function invited(label) {
    const address=email(label), token=await createInvite(address);
    const response=await post("/api/auth/sign-up/email",{name:label,email:address,password:"Test-only-Password-93!"},{invite:token});
    assert.equal(response.status,200,await response.clone().text());
    return {cookie:cookiePair(response),user:(await response.json()).user};
  }
  const alice=await invited("social-alice"), bob=await invited("social-bob"), cara=await invited("social-cara");
  const patchProfile=(person,body)=>fetch(`${origin}/api/v1/me/profile`,{method:"PATCH",headers:{cookie:person.cookie,origin,"cf-connecting-ip":nextIp(),"content-type":"application/json"},body:JSON.stringify(body)});
  for(const [person,displayName] of [[alice,"Alice Group"],[bob,"Bob Group"],[cara,"Cara Group"]]){
    const response=await patchProfile(person,{displayName,bio:"private group profile",avatarKey:"♞",preferredModes:["rapid","daily"],visibility:"group",showPresence:true});
    assert.equal(response.status,200);const saved=(await response.json()).user;assert.equal(saved.avatarKey,"♞");assert.deepEqual(saved.preferredModes,["rapid","daily"]);
  }
  const persistedAlice=await get("/api/v1/me",alice.cookie);assert.equal(persistedAlice.status,200);assert.equal((await persistedAlice.json()).user.displayName,"Alice Group");
  const bobOwn=await get("/api/v1/me",bob.cookie);assert.equal((await bobOwn.json()).user.displayName,"Bob Group");
  assert.equal((await patchProfile(alice,{displayName:"Alice",bio:"",avatarKey:"♞",preferredModes:["not-a-mode"],visibility:"group",showPresence:false})).status,400);
  assert.equal((await get("/api/v1/social")).status,401);
  assert.equal((await post("/api/v1/friend-requests",{userId:bob.user.id},{cookie:alice.cookie,originHeader:"https://foreign.invalid"})).status,403);
  const search=await get("/api/v1/users?query=Bob%20Group",alice.cookie);assert.equal(search.status,200);assert.equal((await search.json()).users[0].id,bob.user.id);
  const sent=await post("/api/v1/friend-requests",{userId:bob.user.id},{cookie:alice.cookie});assert.equal(sent.status,201);const requestId=(await sent.json()).request.id;
  const inbox=await get("/api/v1/notifications",bob.cookie);assert.equal(inbox.status,200);const inboxRows=(await inbox.json()).notifications;const friendNotice=inboxRows.find((row)=>row.type==="friend_request"&&row.entityId===requestId);assert.ok(friendNotice);assert.equal(friendNotice.readAt,null);
  const readNotice=await fetch(`${origin}/api/v1/notifications/${friendNotice.id}`,{method:"PATCH",headers:{cookie:bob.cookie,origin,"cf-connecting-ip":nextIp(),"content-type":"application/json"},body:JSON.stringify({action:"read"})});assert.equal(readNotice.status,200);
  const readBack=await get("/api/v1/notifications",bob.cookie);assert.ok((await readBack.json()).notifications.find((row)=>row.id===friendNotice.id)?.readAt);
  const otherOwner=await fetch(`${origin}/api/v1/notifications/${friendNotice.id}`,{method:"PATCH",headers:{cookie:alice.cookie,origin,"cf-connecting-ip":nextIp(),"content-type":"application/json"},body:JSON.stringify({action:"read"})});assert.equal(otherOwner.status,404);
  const noOrigin=await fetch(`${origin}/api/v1/notifications/${friendNotice.id}`,{method:"DELETE",headers:{cookie:bob.cookie,"cf-connecting-ip":nextIp()}});assert.equal(noOrigin.status,403);
  const aliceInbox=await get("/api/v1/notifications",alice.cookie);assert.deepEqual((await aliceInbox.json()).notifications,[]);
  assert.equal((await fetch(`${origin}/api/v1/notifications/read-all`,{method:"POST",headers:{origin,"content-type":"application/json"},body:"{}"})).status,401);
  assert.equal((await fetch(`${origin}/api/v1/notifications`,{method:"DELETE",headers:{origin}})).status,401);
  const markAll=await fetch(`${origin}/api/v1/notifications/read-all`,{method:"POST",headers:{cookie:bob.cookie,origin,"cf-connecting-ip":nextIp(),"content-type":"application/json"},body:"{}"});assert.equal(markAll.status,200);
  const deleteDenied=await fetch(`${origin}/api/v1/notifications/${friendNotice.id}`,{method:"DELETE",headers:{cookie:alice.cookie,origin,"cf-connecting-ip":nextIp()}});assert.equal(deleteDenied.status,404);
  const deleteOwned=await fetch(`${origin}/api/v1/notifications/${friendNotice.id}`,{method:"DELETE",headers:{cookie:bob.cookie,origin,"cf-connecting-ip":nextIp()}});assert.equal(deleteOwned.status,200);
  const emptyBulk=await fetch(`${origin}/api/v1/notifications`,{method:"DELETE",headers:{cookie:bob.cookie,origin,"cf-connecting-ip":nextIp()}});assert.equal(emptyBulk.status,200);assert.equal((await emptyBulk.json()).deleted,0);
  const duplicate=await post("/api/v1/friend-requests",{userId:bob.user.id},{cookie:alice.cookie});assert.equal(duplicate.status,200);
  assert.equal((await post("/api/v1/friend-requests",{userId:alice.user.id},{cookie:bob.cookie})).status,409);
  const incoming=await get("/api/v1/social",bob.cookie);assert.equal((await incoming.json()).incoming[0].id,requestId);
  const accepted=await fetch(`${origin}/api/v1/friend-requests/${requestId}`,{method:"PATCH",headers:{cookie:bob.cookie,origin,"cf-connecting-ip":nextIp(),"content-type":"application/json"},body:JSON.stringify({action:"accept"})});assert.equal(accepted.status,200);
  assert.equal((await (await get("/api/v1/social",alice.cookie)).json()).friends[0].id,bob.user.id);
  assert.equal((await (await get("/api/v1/social",bob.cookie)).json()).friends[0].id,alice.user.id);
  assert.equal((await fetch(`${origin}/api/v1/friends/${bob.user.id}`,{method:"DELETE",headers:{cookie:alice.cookie,origin,"cf-connecting-ip":nextIp()}})).status,200);
  const cancel=await post("/api/v1/friend-requests",{userId:cara.user.id},{cookie:alice.cookie});assert.equal(cancel.status,201);const cancelId=(await cancel.json()).request.id;
  const cancelled=await fetch(`${origin}/api/v1/friend-requests/${cancelId}`,{method:"PATCH",headers:{cookie:alice.cookie,origin,"cf-connecting-ip":nextIp(),"content-type":"application/json"},body:JSON.stringify({action:"cancel"})});assert.equal(cancelled.status,200);
  const decline=await post("/api/v1/friend-requests",{userId:alice.user.id},{cookie:cara.cookie});assert.equal(decline.status,201);const declineId=(await decline.json()).request.id;
  const declined=await fetch(`${origin}/api/v1/friend-requests/${declineId}`,{method:"PATCH",headers:{cookie:alice.cookie,origin,"cf-connecting-ip":nextIp(),"content-type":"application/json"},body:JSON.stringify({action:"decline"})});assert.equal(declined.status,200);
  const privateProfile=await patchProfile(bob,{displayName:"Bob Hidden",bio:"private",avatarKey:"♟",visibility:"hidden",showPresence:false});assert.equal(privateProfile.status,200);
  assert.equal((await get(`/api/v1/users/${bob.user.id}`,alice.cookie)).status,404);
  assert.equal((await get("/api/v1/users?query=Bob%20Hidden",alice.cookie)).status,200);
  assert.deepEqual((await (await get("/api/v1/users?query=Bob%20Hidden",alice.cookie)).json()).users,[]);
  await patchProfile(bob,{displayName:"Bob Group",bio:"private group profile",avatarKey:"♟",visibility:"group",showPresence:false});
  assert.equal((await fetch(`${origin}/api/v1/blocks/${bob.user.id}`,{method:"PUT",headers:{cookie:alice.cookie,origin,"cf-connecting-ip":nextIp()}})).status,200);
  assert.equal((await (await get("/api/v1/social",alice.cookie)).json()).friends.some((u)=>u.id===bob.user.id),false);
  assert.equal((await (await get("/api/v1/social",bob.cookie)).json()).friends.some((u)=>u.id===alice.user.id),false);
  assert.deepEqual((await (await get("/api/v1/users?query=Bob%20Group",alice.cookie)).json()).users,[]);
  assert.equal((await post("/api/v1/friend-requests",{userId:alice.user.id},{cookie:bob.cookie})).status,404);
  assert.equal((await get(`/api/v1/users/${bob.user.id}`,alice.cookie)).status,404);
  assert.equal((await fetch(`${origin}/api/v1/blocks/${bob.user.id}`,{method:"DELETE",headers:{cookie:alice.cookie,origin,"cf-connecting-ip":nextIp()}})).status,200);
  assert.equal((await get(`/api/v1/users/${bob.user.id}`,alice.cookie)).status,200);
});

test("database-backed rate limit uses the configured CF-Connecting-IP header", async () => {
  const ip = "198.51.100.77";
  const address = email("rate-limit");
  const responses = [];
  for (let attempt = 0; attempt < 12; attempt++) {
    responses.push(await post("/api/auth/sign-in/email", { email: address, password: "wrong" }, { ip }));
  }
  assert.ok(responses.some((response) => response.status === 429), `expected rate limit, got ${responses.map((r) => r.status).join(",")}`);
  const otherIp = await post("/api/auth/sign-in/email", { email: address, password: "wrong" }, { ip: "198.51.100.78" });
  assert.notEqual(otherIp.status, 429, "a different CF-Connecting-IP should use a different rate-limit bucket");
});
