import { useRouter, type Href } from 'expo-router';

import { useKeyboardForNewChat } from '@/features/ai-agent/new-chat-keyboard';

/**
 * Opens a page under "Verwalten". Each lives in its own tab that the tab bar does not show, so
 * no tab is highlighted and "Zurück" returns to the page it was opened from (AC-054).
 */
export function useOpenManageEntry(): (href: Href) => void {
  const router = useRouter();
  const keyboardForNewChat = useKeyboardForNewChat();
  return (href) => {
    if (typeof href === 'string') keyboardForNewChat(href);
    router.navigate(href);
  };
}
