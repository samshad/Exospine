import type { ChannelPort, LockHandle, LockPort } from '../save/ports';
import { CHANNEL_NAME, type TabMessage } from './tab-messages';

function request(name: string, options: LockOptions): Promise<LockHandle | null> {
  return new Promise((resolve, reject) => {
    const lostListeners: (() => void)[] = [];
    let released = false;
    const held = navigator.locks.request(name, options, (lock) => {
      if (!lock) {
        resolve(null);
        return undefined;
      }
      return new Promise<void>((done) => {
        resolve({
          release: () => {
            released = true;
            done();
          },
          onLost: (listener) => lostListeners.push(listener),
        });
      });
    });
    // A lock taken by force ends the held request with an error we did not ask for.
    held.catch(() => {
      if (!released) for (const listener of lostListeners) listener();
    });
    held.catch(reject);
  });
}

/** Web Locks. Tests use a fake. */
export function browserLockPort(): LockPort {
  return {
    tryAcquire: (name) => request(name, { ifAvailable: true }),
    async steal(name) {
      const handle = await request(name, { steal: true });
      if (!handle) throw new Error('The lock could not be taken');
      return handle;
    },
  };
}

/** BroadcastChannel never delivers a tab's own messages back to it. */
export function browserChannelPort(): ChannelPort {
  const channel = new BroadcastChannel(CHANNEL_NAME);
  return {
    post: (message) => {
      channel.postMessage(message);
    },
    onMessage(listener) {
      const handler = (event: MessageEvent<TabMessage>) => {
        listener(event.data);
      };
      channel.addEventListener('message', handler);
      return () => {
        channel.removeEventListener('message', handler);
      };
    },
    close: () => {
      channel.close();
    },
  };
}
