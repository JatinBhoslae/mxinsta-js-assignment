// Capacitor runtime helpers. Safe to import in web — does nothing outside the APK.
import { Capacitor } from '@capacitor/core';

export const isNativePlatform = (): boolean => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

export const getPlatform = (): 'ios' | 'android' | 'web' => {
  try {
    return (Capacitor.getPlatform() as 'ios' | 'android' | 'web') ?? 'web';
  } catch {
    return 'web';
  }
};

const STORAGE_KEY = 'mxi.onboarding.completed.v1';

export const isOnboardingCompleted = (): boolean => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return true;
  }
};

export const markOnboardingCompleted = (): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    /* noop */
  }
};

export const resetOnboarding = (): void => {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* noop */
  }
};