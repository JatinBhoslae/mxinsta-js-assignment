import { useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { isNativePlatform, isOnboardingCompleted } from './capacitor';
import { OnboardingCarousel } from './OnboardingCarousel';

export const NativeShell = ({ children }: { children: React.ReactNode }) => {
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [bootstrapped, setBootstrapped] = useState(false);

  useEffect(() => {
    if (!isNativePlatform()) {
      setBootstrapped(true);
      return;
    }
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    StatusBar.setBackgroundColor({ color: '#0F1111' }).catch(() => {});
    if (!isOnboardingCompleted()) {
      setShowOnboarding(true);
    }
    setBootstrapped(true);

    let backHandler: { remove: () => void } | null = null;
    CapApp.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) {
        window.history.back();
      } else {
        CapApp.exitApp();
      }
    }).then((h) => { backHandler = h; });

    return () => {
      backHandler?.remove();
    };
  }, []);

  if (!bootstrapped) {
    return <div className="min-h-screen bg-black" />;
  }

  if (showOnboarding) {
    return <OnboardingCarousel onComplete={() => setShowOnboarding(false)} />;
  }

  return <>{children}</>;
};

export default NativeShell;