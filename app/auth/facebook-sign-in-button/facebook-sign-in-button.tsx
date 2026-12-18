import { useEffect, useRef, useState } from 'react';
import { environment } from '../../../src/environments/environment';
import { moduleClasses } from '../../shared/class-names';
import styles from './facebook-sign-in-button.module.css';

const cx = moduleClasses(styles);

interface FacebookLoginResponse {
  authResponse?: { accessToken: string };
}

/** The part of Facebook's JavaScript SDK the button uses. */
interface FacebookSdk {
  init(config: { appId: string; cookie?: boolean; xfbml?: boolean; version: string }): void;
  login(callback: (response: FacebookLoginResponse) => void, options?: { scope: string }): void;
}

/** The window as Facebook's SDK leaves it: the SDK, and the hook it calls once it has loaded. */
const facebookWindow = (): Window & { FB?: FacebookSdk; fbAsyncInit?: () => void } => window;

const FB_SDK_SRC = 'https://connect.facebook.net/en_US/sdk.js';
const FB_GRAPH_VERSION = 'v21.0';

/** Loads Facebook's SDK once per document, and initialises it with the app id. */
function loadSdk(appId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const win = facebookWindow();
    if (win.FB) {
      resolve();
      return;
    }
    if (document.querySelector<HTMLScriptElement>(`script[src="${FB_SDK_SRC}"]`)) {
      resolve();
      return;
    }
    win.fbAsyncInit = () => {
      win.FB?.init({ appId, cookie: false, xfbml: false, version: FB_GRAPH_VERSION });
      resolve();
    };
    const script = document.createElement('script');
    script.src = FB_SDK_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener('error', () => reject(new Error('Failed to load the Facebook SDK')));
    document.head.appendChild(script);
  });
}

/**
 * "Continue with Facebook": Angular's `<app-facebook-sign-in-button>`. Facebook's SDK loads once
 * the button has rendered, and the access token its login hands back goes to `onAccessToken`.
 * Nothing without an app id in the build.
 */
export function FacebookSignInButton({
  onAccessToken,
}: {
  readonly onAccessToken: (token: string) => void;
}) {
  const appId = environment.facebookAppId;
  const [loading, setLoading] = useState(false);
  // Angular drops what a destroyed component emits: a popup finished after the visitor moved on
  // (from /login to /register, say) signs nobody in.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Angular's afterNextRender. A failed load is left unhandled, as there, for error reporting.
  useEffect(() => {
    if (appId) {
      void loadSdk(appId);
    }
  }, [appId]);

  function onLogin() {
    const fb = facebookWindow().FB;
    if (!fb) {
      return;
    }
    setLoading(true);
    fb.login(
      (response) => {
        if (!mounted.current) {
          return;
        }
        setLoading(false);
        const token = response.authResponse?.accessToken;
        if (token) {
          onAccessToken(token);
        }
      },
      { scope: 'email' },
    );
  }

  return (
    <app-facebook-sign-in-button className={styles['host']}>
      {appId && (
        <button type="button" className={cx('fb-sign-in-btn')} onClick={onLogin} disabled={loading}>
          <svg className={cx('fb-logo')} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path
              fill="currentColor"
              d="M24 12.073C24 5.404 18.627 0 12 0S0 5.404 0 12.073c0 6.026 4.388 11.025 10.125 11.927v-8.437H7.078v-3.49h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.313 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.49h-2.796V24C19.612 23.098 24 18.099 24 12.073Z"
            />
          </svg>
          Continue with Facebook
        </button>
      )}
    </app-facebook-sign-in-button>
  );
}
