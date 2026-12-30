// The seam between the web app and the phone. Every function here is safe to
// call in a plain browser, where the native parts quietly do nothing.
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { Purchases } from '@revenuecat/purchases-capacitor';
import { CONFIG } from './config.js';
import { planReminders } from './reminders.js';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform(); // 'ios' | 'android' | 'web'
const quiet = (p) => Promise.resolve(p).catch(() => {});

// --- Touch feedback. iPhones ignore navigator.vibrate, so go native there.
export function buzz(pattern) {
  if (!isNative) {
    if (navigator.vibrate) navigator.vibrate(pattern);
    return;
  }
  if (Array.isArray(pattern)) quiet(Haptics.notification({ type: NotificationType.Success }));
  else quiet(Haptics.impact({ style: pattern > 25 ? ImpactStyle.Medium : ImpactStyle.Light }));
}

// --- Notifications to a parent's phone. This only gets the phone's address
// for them; what is sent, and how rarely, is decided on the server.
// ask=false never shows the permission question: it only refreshes the
// address on a phone that has already said yes.
export const parentPushAvailable = isNative && !!CONFIG.parentPush;
export async function parentPushAllowed() {
  if (!parentPushAvailable) return false;
  return (await PushNotifications.checkPermissions().catch(() => ({}))).receive === 'granted';
}
export async function registerParentPush(ask) {
  if (!parentPushAvailable) return null;
  try {
    let allowed = (await PushNotifications.checkPermissions()).receive === 'granted';
    if (!allowed && ask) allowed = (await PushNotifications.requestPermissions()).receive === 'granted';
    if (!allowed) return null;
    return await new Promise((resolve) => {
      let settled = false;
      const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
      PushNotifications.addListener('registration', (t) => finish({ token: t.value, platform }));
      PushNotifications.addListener('registrationError', () => finish(null));
      PushNotifications.register().catch(() => finish(null));
      setTimeout(() => finish(null), 10000);
    });
  } catch (e) { return null; }
}

// --- Read aloud, for the kid's tour. The words are spoken by the device's
// own voice. In a browser only voices that live on the device are used, so
// nothing a kid sees is ever sent anywhere to be turned into speech.
function webVoice() {
  if (typeof speechSynthesis === 'undefined') return null;
  const voices = speechSynthesis.getVoices().filter((v) => v.localService && /^en/i.test(v.lang));
  return voices.find((v) => /^en[-_]AU/i.test(v.lang)) || voices.find((v) => v.default) || voices[0] || null;
}
if (!isNative && typeof speechSynthesis !== 'undefined') speechSynthesis.getVoices(); // some browsers load the list on first ask
export function canSpeak() { return isNative || !!webVoice(); }
export function stopSpeaking() {
  if (isNative) { quiet(TextToSpeech.stop()); return; }
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}
export function speak(text) {
  stopSpeaking();
  if (isNative) {
    const say = (lang) => TextToSpeech.speak({ text, lang, rate: 0.9 });
    quiet(say('en-AU').catch(() => say('en-US')));
    return;
  }
  const voice = webVoice();
  if (!voice) return;
  const line = new SpeechSynthesisUtterance(text);
  line.voice = voice;
  line.lang = voice.lang;
  line.rate = 0.9;
  speechSynthesis.speak(line);
}

// --- Mission reminders. These fire with the app closed and need no server.
const CHANNEL = 'missions';
export async function remindersAllowed() {
  if (!isNative) return !!window.Notification && Notification.permission === 'granted';
  return (await LocalNotifications.checkPermissions()).display === 'granted';
}
// 'granted' | 'denied' | 'unsupported'
export async function askForReminders() {
  if (!isNative) {
    if (!window.Notification) return 'unsupported';
    return (await Notification.requestPermission()) === 'granted' ? 'granted' : 'denied';
  }
  return (await LocalNotifications.requestPermissions()).display === 'granted' ? 'granted' : 'denied';
}
let lastPlan = '';
export async function syncReminders(options) {
  if (!isNative || !(await remindersAllowed())) return;
  const plan = planReminders(options);
  const signature = JSON.stringify(plan);
  if (signature === lastPlan) return;
  lastPlan = signature;
  if (platform === 'android') {
    await quiet(LocalNotifications.createChannel({ id: CHANNEL, name: 'Mission reminders', importance: 4 }));
  }
  await clearPending();
  if (plan.length) {
    await quiet(LocalNotifications.schedule({
      notifications: plan.map((r) => ({
        id: r.id, title: r.title, body: r.body, channelId: CHANNEL,
        schedule: { at: new Date(r.at), allowWhileIdle: true }
      }))
    }));
  }
}
async function clearPending() {
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await quiet(LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) }));
}
export async function clearReminders() {
  lastPlan = '';
  if (isNative) await quiet(clearPending());
}
export function notifyNow(text) {
  if (isNative) return; // the scheduled reminder already covers this
  if (window.Notification && Notification.permission === 'granted') {
    try { new Notification('PowerUp Kids', { body: text }); } catch { /* not supported here */ }
  }
}

// --- Links and files
export function openLink(path) {
  const url = /^https?:/.test(path) ? path : `${CONFIG.siteUrl}/${path}`;
  if (isNative) quiet(Browser.open({ url }));
  else window.open(path, '_blank', 'noopener');
}
export async function savePdf(pdf, filename) {
  if (!isNative) { pdf.save(filename); return; }
  const data = pdf.output('datauristring').split(',').pop();
  const { uri } = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
  try {
    await Share.share({ title: 'Progress report', files: [uri] });
  } catch { /* closed the share sheet */ }
  quiet(Filesystem.deleteFile({ path: filename, directory: Directory.Cache }));
}
export async function makePdf() {
  const { jsPDF } = await import('jspdf');
  return new jsPDF();
}

// --- App shell
export function onBackButton(handler) {
  if (platform !== 'android') return;
  App.addListener('backButton', () => { if (!handler()) App.minimizeApp(); });
}
export function onResume(handler) {
  if (isNative) App.addListener('resume', handler);
  else document.addEventListener('visibilitychange', () => { if (!document.hidden) handler(); });
}
export function hideSplash() { if (isNative) quiet(SplashScreen.hide()); }

// --- Subscriptions, through RevenueCat on top of Apple and Google billing.
const active = (info) => !!info?.entitlements?.active?.[CONFIG.entitlement];
let configuredFor = null;
export const billing = {
  get available() { return isNative && !!CONFIG.revenueCat[platform]; },

  // The parent's account id is the customer id, so a purchase on one phone
  // unlocks the whole family. No name or email is sent.
  async start(parentId, onChange) {
    if (!this.available || configuredFor === parentId) return;
    if (configuredFor) await Purchases.logIn({ appUserID: parentId });
    else {
      await Purchases.configure({ apiKey: CONFIG.revenueCat[platform], appUserID: parentId });
      await Purchases.addCustomerInfoUpdateListener((info) => onChange(active(info)));
    }
    configuredFor = parentId;
    const { customerInfo } = await Purchases.getCustomerInfo();
    onChange(active(customerInfo));
  },

  async plans() {
    const { current } = await Purchases.getOfferings();
    const found = [current?.annual, current?.monthly].filter(Boolean);
    let eligible = {};
    if (platform === 'ios' && found.length) {
      eligible = await Purchases.checkTrialOrIntroductoryPriceEligibility({
        productIdentifiers: found.map((p) => p.product.identifier)
      }).catch(() => ({}));
    }
    return found.map((pkg) => ({
      id: pkg === current.annual ? 'annual' : 'monthly',
      price: pkg.product.priceString,
      perMonth: pkg.product.pricePerMonthString,
      trialDays: trialDays(pkg.product, eligible[pkg.product.identifier]),
      pkg
    }));
  },

  // 'active' | 'cancelled' | 'pending'
  async buy(plan) {
    try {
      const { customerInfo } = await Purchases.purchasePackage({ aPackage: plan.pkg });
      return active(customerInfo) ? 'active' : 'pending';
    } catch (e) {
      if (e?.userCancelled || String(e?.code) === '1') return 'cancelled';
      if (String(e?.code) === '20') return 'pending'; // Ask to Buy, or a slow payment
      throw e;
    }
  },
  async restore() {
    const { customerInfo } = await Purchases.restorePurchases();
    return active(customerInfo);
  },
  async manage() {
    const { customerInfo } = await Purchases.getCustomerInfo();
    const fallback = platform === 'ios'
      ? 'https://apps.apple.com/account/subscriptions'
      : 'https://play.google.com/store/account/subscriptions';
    openLink(customerInfo.managementURL || fallback);
  }
};

const UNIT_DAYS = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };
function trialDays(product, eligibility) {
  if (platform === 'ios') {
    const intro = product.introPrice;
    // Status 1 means this person has already used a trial.
    if (!intro || intro.price !== 0 || eligibility?.status === 1) return 0;
    return (UNIT_DAYS[intro.periodUnit] || 0) * intro.periodNumberOfUnits * (intro.cycles || 1);
  }
  const free = product.defaultOption?.freePhase?.billingPeriod;
  return free ? (UNIT_DAYS[free.unit] || 0) * free.value : 0;
}
