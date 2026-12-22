import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { AlertDelivery, UserPrefs, WatchlistCity } from '../types/weather';
import { DEFAULT_DIGEST_TEMPLATE } from '../utils/templates';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned && SAFE_ID_REGEX.test(cleaned) ? cleaned : `id-${Date.now()}`;
}

function clamp(num: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function safeHhmm(val: string | undefined, fallback: string): string {
  if (val && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(val)) return val;
  return fallback;
}

export function buildDefaultPrefs(chatId: string): UserPrefs {
  return {
    chatId,
    locationName: 'Kileleshwa, Nairobi, Kenya',
    latitude: -1.2814,
    longitude: 36.7833,
    timezone: 'Africa/Nairobi',
    units: 'metric',
    alertEnabled: true,
    alertTime: '07:00',
    morningEnabled: true,
    morningTime: '07:00',
    eveningEnabled: false,
    eveningTime: '19:00',
    quietHoursEnabled: true,
    quietStart: '22:00',
    quietEnd: '06:30',
    rainAlertEnabled: true,
    rainThresholdPct: 60,
    stormAlertEnabled: true,
    heatAlertEnabled: true,
    heatThresholdC: 32,
    aqiAlertEnabled: true,
    aqiThreshold: 100,
    digestTemplate: DEFAULT_DIGEST_TEMPLATE,
  };
}

export async function loadUserSettings(uid: string): Promise<UserPrefs | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      chatId: uid,
      locationName: String(d.locationName ?? 'Kileleshwa, Nairobi, Kenya'),
      latitude: Number(d.latitude ?? -1.2814),
      longitude: Number(d.longitude ?? 36.7833),
      timezone: String(d.timezone ?? 'Africa/Nairobi'),
      units: d.units === 'imperial' ? 'imperial' : 'metric',
      alertEnabled: Boolean(d.morningEnabled),
      alertTime: String(d.morningTime ?? '07:00'),
      morningEnabled: Boolean(d.morningEnabled),
      morningTime: String(d.morningTime ?? '07:00'),
      eveningEnabled: Boolean(d.eveningEnabled),
      eveningTime: String(d.eveningTime ?? '19:00'),
      quietHoursEnabled: Boolean(d.quietHoursEnabled),
      quietStart: String(d.quietStart ?? '22:00'),
      quietEnd: String(d.quietEnd ?? '06:30'),
      rainAlertEnabled: Boolean(d.rainAlertEnabled),
      rainThresholdPct: Number(d.rainThresholdPct ?? 60),
      stormAlertEnabled: Boolean(d.stormAlertEnabled),
      heatAlertEnabled: Boolean(d.heatAlertEnabled),
      heatThresholdC: Number(d.heatThresholdC ?? 32),
      aqiAlertEnabled: Boolean(d.aqiAlertEnabled),
      aqiThreshold: Number(d.aqiThreshold ?? 100),
      digestTemplate: String(d.digestTemplate ?? DEFAULT_DIGEST_TEMPLATE),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserSettings(uid: string, prefs: UserPrefs): Promise<void> {
  const path = `users/${uid}`;
  const payload = {
    ownerId: uid,
    locationName: prefs.locationName.slice(0, 160) || 'Kileleshwa, Nairobi, Kenya',
    latitude: clamp(prefs.latitude, -90, 90, -1.2814),
    longitude: clamp(prefs.longitude, -180, 180, 36.7833),
    timezone: prefs.timezone.slice(0, 80) || 'Africa/Nairobi',
    units: prefs.units === 'imperial' ? 'imperial' : 'metric',
    morningEnabled: Boolean(prefs.morningEnabled),
    morningTime: safeHhmm(prefs.morningTime, '07:00'),
    eveningEnabled: Boolean(prefs.eveningEnabled),
    eveningTime: safeHhmm(prefs.eveningTime, '19:00'),
    quietHoursEnabled: Boolean(prefs.quietHoursEnabled),
    quietStart: safeHhmm(prefs.quietStart, '22:00'),
    quietEnd: safeHhmm(prefs.quietEnd, '06:30'),
    rainAlertEnabled: Boolean(prefs.rainAlertEnabled),
    rainThresholdPct: clamp(prefs.rainThresholdPct, 0, 100, 60),
    stormAlertEnabled: Boolean(prefs.stormAlertEnabled),
    heatAlertEnabled: Boolean(prefs.heatAlertEnabled),
    heatThresholdC: clamp(prefs.heatThresholdC, 0, 60, 32),
    aqiAlertEnabled: Boolean(prefs.aqiAlertEnabled),
    aqiThreshold: clamp(prefs.aqiThreshold, 0, 500, 100),
    digestTemplate: (prefs.digestTemplate || DEFAULT_DIGEST_TEMPLATE).slice(0, 1500),
  };

  try {
    const ref = doc(db, 'users', uid);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        locationName: payload.locationName,
        latitude: payload.latitude,
        longitude: payload.longitude,
        timezone: payload.timezone,
        units: payload.units,
        morningEnabled: payload.morningEnabled,
        morningTime: payload.morningTime,
        eveningEnabled: payload.eveningEnabled,
        eveningTime: payload.eveningTime,
        quietHoursEnabled: payload.quietHoursEnabled,
        quietStart: payload.quietStart,
        quietEnd: payload.quietEnd,
        rainAlertEnabled: payload.rainAlertEnabled,
        rainThresholdPct: payload.rainThresholdPct,
        stormAlertEnabled: payload.stormAlertEnabled,
        heatAlertEnabled: payload.heatAlertEnabled,
        heatThresholdC: payload.heatThresholdC,
        aqiAlertEnabled: payload.aqiAlertEnabled,
        aqiThreshold: payload.aqiThreshold,
        digestTemplate: payload.digestTemplate,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadSavedCities(uid: string): Promise<WatchlistCity[]> {
  const path = `users/${uid}/cities`;
  try {
    const q = query(
      collection(db, 'users', uid, 'cities'),
      where('ownerId', '==', uid),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: String(data.name ?? ''),
        displayName: String(data.displayName ?? data.name ?? ''),
        latitude: Number(data.latitude ?? 0),
        longitude: Number(data.longitude ?? 0),
        timezone: String(data.timezone ?? 'UTC'),
        alertEnabled: Boolean(data.alertEnabled),
        morningTime: String(data.morningTime ?? '07:00'),
        eveningTime: String(data.eveningTime ?? '19:00'),
        rainThresholdPct: Number(data.rainThresholdPct ?? 60),
        aqiThreshold: Number(data.aqiThreshold ?? 100),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertSavedCity(uid: string, city: WatchlistCity): Promise<WatchlistCity> {
  const cityId = sanitizeId(city.id);
  const path = `users/${uid}/cities/${cityId}`;
  const clean: WatchlistCity = {
    id: cityId,
    name: city.name.slice(0, 80) || 'City',
    displayName: city.displayName.slice(0, 160) || city.name.slice(0, 80) || 'City',
    latitude: clamp(city.latitude, -90, 90, 0),
    longitude: clamp(city.longitude, -180, 180, 0),
    timezone: city.timezone.slice(0, 80) || 'UTC',
    alertEnabled: Boolean(city.alertEnabled),
    morningTime: safeHhmm(city.morningTime, '07:00'),
    eveningTime: safeHhmm(city.eveningTime, '19:00'),
    rainThresholdPct: clamp(city.rainThresholdPct, 0, 100, 60),
    aqiThreshold: clamp(city.aqiThreshold, 0, 500, 100),
  };

  try {
    const ref = doc(db, 'users', uid, 'cities', cityId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: clean.name,
        displayName: clean.displayName,
        latitude: clean.latitude,
        longitude: clean.longitude,
        timezone: clean.timezone,
        alertEnabled: clean.alertEnabled,
        morningTime: clean.morningTime,
        eveningTime: clean.eveningTime,
        rainThresholdPct: clean.rainThresholdPct,
        aqiThreshold: clean.aqiThreshold,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        name: clean.name,
        displayName: clean.displayName,
        latitude: clean.latitude,
        longitude: clean.longitude,
        timezone: clean.timezone,
        alertEnabled: clean.alertEnabled,
        morningTime: clean.morningTime,
        eveningTime: clean.eveningTime,
        rainThresholdPct: clean.rainThresholdPct,
        aqiThreshold: clean.aqiThreshold,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeSavedCity(uid: string, cityId: string): Promise<void> {
  const safeId = sanitizeId(cityId);
  const path = `users/${uid}/cities/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'cities', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadDeliveries(uid: string): Promise<AlertDelivery[]> {
  const path = `users/${uid}/deliveries`;
  try {
    const q = query(
      collection(db, 'users', uid, 'deliveries'),
      where('ownerId', '==', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          chatId: uid,
          locationName: String(data.locationName ?? ''),
          kind: (data.kind as AlertDelivery['kind']) || 'test',
          channel: (data.channel as AlertDelivery['channel']) || 'web',
          summary: String(data.summary ?? ''),
          messagePreview: String(data.messagePreview ?? ''),
          triggeredRule: String(data.triggeredRule ?? ''),
          temperature: Number(data.temperature ?? 0),
          units: (data.units === 'imperial' ? 'imperial' : 'metric') as AlertDelivery['units'],
          weatherCode: Number(data.weatherCode ?? 0),
          sentAt: String(data.sentAt ?? new Date().toISOString()),
        };
      })
      .sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addDeliveryRecord(uid: string, delivery: AlertDelivery): Promise<void> {
  const deliveryId = sanitizeId(delivery.id);
  const path = `users/${uid}/deliveries/${deliveryId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'deliveries', deliveryId), {
      ownerId: uid,
      locationName: delivery.locationName.slice(0, 160) || 'Unknown',
      kind: delivery.kind,
      channel: delivery.channel,
      summary: delivery.summary.slice(0, 400),
      messagePreview: delivery.messagePreview.slice(0, 2000),
      triggeredRule: delivery.triggeredRule.slice(0, 120),
      temperature: clamp(delivery.temperature, -100, 160, 0),
      units: delivery.units === 'imperial' ? 'imperial' : 'metric',
      weatherCode: clamp(delivery.weatherCode, -1, 200, 0),
      sentAt: delivery.sentAt.slice(0, 40),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteDeliveryRecord(uid: string, deliveryId: string): Promise<void> {
  const safeId = sanitizeId(deliveryId);
  const path = `users/${uid}/deliveries/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'deliveries', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
