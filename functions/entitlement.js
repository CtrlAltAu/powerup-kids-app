// Turns a RevenueCat webhook event into "is this family paid up, until when".
// Kept free of Firebase so it can be tested on its own.
export const ENTITLEMENT = 'premium';

// Returns [{ familyId, data }] to write, or [] to ignore the event.
// `current` is what we already hold for each family id, by id.
export function applyEvent(event, current = {}) {
  if (!event || !event.type || event.type === 'TEST') return [];
  const at = Number(event.event_timestamp_ms) || 0;

  // A purchase moved from one parent account to another (Restore on a new login).
  if (event.type === 'TRANSFER') {
    const from = (event.transferred_from || []).filter(isFamilyId);
    const to = (event.transferred_to || []).filter(isFamilyId);
    const held = from.map((id) => current[id]).find((d) => d && d.active);
    return [
      ...from.map((familyId) => ({ familyId, data: { active: false, expiresAt: 0, updatedAt: at } })),
      ...(held ? to.map((familyId) => ({ familyId, data: { ...held, updatedAt: at } })) : [])
    ];
  }

  const familyId = customerIds(event).find(isFamilyId);
  if (!isFamilyId(familyId)) return [];
  if (!(event.entitlement_ids || []).includes(ENTITLEMENT)) return [];
  // Webhooks can arrive late or twice. Never let an older one win.
  if (current[familyId] && current[familyId].updatedAt > at) return [];

  const expiresAt = Math.max(Number(event.expiration_at_ms) || 0, Number(event.grace_period_expiration_at_ms) || 0);
  // CANCELLATION only means "won't renew": they keep what they paid for.
  const active = event.type !== 'EXPIRATION' && expiresAt > at;
  return [{ familyId, data: {
    active, expiresAt,
    productId: event.product_id || null,
    store: event.store || null,
    trial: event.period_type === 'TRIAL',
    environment: event.environment || null,
    updatedAt: at
  } }];
}

// The parent's account id is usually app_user_id, but RevenueCat can send
// one of its own ids there and ours under aliases.
export function customerIds(event) {
  return [event?.app_user_id, event?.original_app_user_id, ...(event?.aliases || [])].filter((id) => typeof id === 'string');
}

// RevenueCat makes up ids starting "$RCAnonymousID" before a parent logs in.
function isFamilyId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9]{10,128}$/.test(id);
}
