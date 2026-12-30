// Sends one notification to a parent's phones. Android goes through
// Firebase Cloud Messaging. iPhones go straight to Apple, so the iPhone
// app carries no extra messaging SDK.
//
// Apple needs three secrets (see docs/LAUNCH.md):
//   APNS_KEY      the contents of the .p8 key file
//   APNS_KEY_ID   its 10-character key ID
//   APNS_TEAM_ID  your Apple team ID
import { createSign } from 'node:crypto';
import http2 from 'node:http2';
import { getMessaging } from 'firebase-admin/messaging';

const BUNDLE_ID = 'au.com.ctrlalt.powerupkids';
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

let cached = null; // Apple asks that a token is reused for up to an hour
export function appleToken({ key, keyId, teamId }, now = Date.now()) {
  if (cached && cached.keyId === keyId && now - cached.at < 40 * 60000) return cached.jwt;
  const head = `${b64({ alg: 'ES256', kid: keyId })}.${b64({ iss: teamId, iat: Math.floor(now / 1000) })}`;
  const signature = createSign('SHA256').update(head).sign({ key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  cached = { keyId, at: now, jwt: `${head}.${signature}` };
  return cached.jwt;
}

function sendApple(token, message, apple) {
  return new Promise((resolve) => {
    const client = http2.connect('https://api.push.apple.com');
    const fail = () => { client.close(); resolve({ ok: false, gone: false }); };
    client.on('error', fail);
    const req = client.request({
      ':method': 'POST', ':path': `/3/device/${token}`,
      authorization: `bearer ${appleToken(apple)}`,
      'apns-topic': BUNDLE_ID, 'apns-push-type': 'alert', 'apns-priority': '5',
      'apns-collapse-id': message.type // a newer message of the same kind replaces the old one on screen
    });
    let status = 0, body = '';
    req.on('response', (h) => { status = h[':status']; });
    req.on('data', (c) => { body += c; });
    req.on('end', () => { client.close(); resolve({ ok: status === 200, gone: status === 410 || /BadDeviceToken|Unregistered/.test(body) }); });
    req.on('error', fail);
    req.setTimeout(8000, fail);
    req.end(JSON.stringify({ aps: { alert: { title: message.title, body: message.body }, sound: 'default', 'thread-id': 'powerup-kids' } }));
  });
}

async function sendAndroid(token, message) {
  try {
    await getMessaging().send({ token, notification: { title: message.title, body: message.body }, android: { collapseKey: message.type, priority: 'normal' } });
    return { ok: true, gone: false };
  } catch (e) {
    return { ok: false, gone: /registration-token-not-registered|invalid-argument/.test(String(e && e.code)) };
  }
}

// devices: [{ ref, token, platform }]. Dead tokens are cleaned up.
export async function sendToDevices(devices, message, apple) {
  let sent = 0;
  for (const d of devices) {
    if (!d.token) continue;
    if (d.platform === 'ios' && !(apple && apple.key && apple.keyId && apple.teamId)) continue;
    const result = d.platform === 'ios' ? await sendApple(d.token, message, apple) : await sendAndroid(d.token, message);
    if (result.ok) sent++;
    else if (result.gone && d.ref) await d.ref.delete().catch(() => {});
  }
  return sent;
}
