// Stand-ins for the phone and the store. Open the page with ?native=ios (or
// android) to run the app as if it were inside the phone app.
const platform = new URLSearchParams(location.search).get('native') || 'web';
const log = (window.__native = { scheduled: [], shared: [], opened: [], buzz: 0, permission: 'prompt', bought: null, owns: false, cancel: false });
export const Capacitor = { isNativePlatform: () => platform !== 'web', getPlatform: () => platform };
export const App = { addListener() {}, minimizeApp() {} };
export const Browser = { open: async ({ url }) => { log.opened.push(url); } };
export const Directory = { Cache: 'CACHE' };
export const Filesystem = { writeFile: async ({ path, data }) => { log.pdfBytes = data.length; return { uri: `file:///${path}` }; }, deleteFile: async () => {} };
export const ImpactStyle = {}; export const NotificationType = {};
export const Haptics = { impact: async () => { log.buzz++; }, notification: async () => { log.buzz++; } };
export const LocalNotifications = {
  checkPermissions: async () => ({ display: log.permission }),
  requestPermissions: async () => { log.permission = 'granted'; return { display: 'granted' }; },
  createChannel: async () => {}, getPending: async () => ({ notifications: log.scheduled }),
  cancel: async () => { log.scheduled = []; }, schedule: async ({ notifications }) => { log.scheduled = notifications; }
};
export const Share = { share: async (o) => { log.shared.push(o.files); } };
export const SplashScreen = { hide: async () => {} };
export const PushNotifications = {
  checkPermissions: async () => ({ receive: log.pushPermission || 'prompt' }),
  requestPermissions: async () => { log.pushAsked = (log.pushAsked || 0) + 1; log.pushPermission = log.pushAnswer || 'granted'; return { receive: log.pushPermission }; },
  addListener: (name, fn) => { (log.pushListeners = log.pushListeners || {})[name] = fn; },
  register: async () => { setTimeout(() => log.pushListeners.registration({ value: 'test-token-' + platform }), 0); }
};
export const TextToSpeech = { speak: async ({ text }) => { (log.spoken = log.spoken || []).push(text); }, stop: async () => {} };
const info = () => ({ entitlements: { active: log.owns ? { premium: {} } : {} }, managementURL: null });
const pack = (identifier, priceString, pricePerMonthString) => ({ product: { identifier, priceString, pricePerMonthString, introPrice: { price: 0, periodUnit: 'DAY', periodNumberOfUnits: 7, cycles: 1 }, defaultOption: { freePhase: { billingPeriod: { unit: 'DAY', value: 7 } } } } });
export const Purchases = {
  configure: async (c) => { log.customer = c.appUserID; }, logIn: async () => {}, addCustomerInfoUpdateListener: async () => {},
  getCustomerInfo: async () => ({ customerInfo: info() }),
  getOfferings: async () => ({ current: { annual: pack('annual', '$79.99', '$6.67'), monthly: pack('monthly', '$12.99', '$12.99') } }),
  checkTrialOrIntroductoryPriceEligibility: async () => ({}),
  purchasePackage: async ({ aPackage }) => {
    if (log.cancel) throw Object.assign(new Error('x'), { userCancelled: true });
    log.bought = aPackage.product.identifier; log.owns = true; return { customerInfo: info() };
  },
  restorePurchases: async () => ({ customerInfo: info() })
};
