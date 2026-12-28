import { useEffect, useState } from 'react';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';

// Web Push notification subscription
export const usePushNotifications = () => {
  const { user } = useAuth();
  const [isSupported, setIsSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>('default');

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return;
    }
    setIsSupported(true);
    setPermission(Notification.permission);

    // Check existing subscription
    navigator.serviceWorker.ready
      .then(reg => reg.pushManager.getSubscription())
      .then(sub => {
        if (sub) setIsSubscribed(true);
      })
      .catch(() => {});
  }, []);

  const subscribe = async () => {
    if (!isSupported || !user?.id) return;

    const permission = await Notification.requestPermission();
    setPermission(permission);
    if (permission !== 'granted') return;

    try {
      const reg = await navigator.serviceWorker.ready;

      // Use a placeholder VAPID key — in production this would come from the server
      const vapidKey = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3FgWRIszpQUpf3o9f8vB5I3qI3qI3qI3qI3qI3qI3qI3qI3qI3qI3q';

      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidKey,
      });

      // Store subscription in DB
      await api.from('push_subscriptions').upsert({
        user_id: user.id,
        endpoint: subscription.endpoint,
        keys: subscription.toJSON().keys as any,
      });

      setIsSubscribed(true);
    } catch (e) {
      console.error('Push subscription failed:', e);
    }
  };

  const unsubscribe = async () => {
    if (!isSupported || !user?.id) return;

    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await sub.unsubscribe();
        await api
          .from('push_subscriptions')
          .delete()
          .eq('user_id', user.id)
          .eq('endpoint', sub.endpoint);
      }
      setIsSubscribed(false);
    } catch (e) {
      console.error('Push unsubscription failed:', e);
    }
  };

  // Show a local notification (for in-app preview/testing)
  const showLocalNotification = (title: string, body: string) => {
    if (permission === 'granted' && isSupported) {
      new Notification(title, { body });
    }
  };

  return {
    isSupported,
    isSubscribed,
    permission,
    subscribe,
    unsubscribe,
    showLocalNotification,
  };
};
