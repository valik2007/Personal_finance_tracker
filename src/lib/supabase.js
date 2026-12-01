import { createClient } from "@supabase/supabase-js";

const env = import.meta.env ?? {};
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

const REMEMBER_KEY = "velto.rememberSession";

function safeStorage(getStorage) {
  try {
    return getStorage();
  } catch {
    return null;
  }
}

/** "Remember me" decides whether the session survives closing the browser. */
export function setRememberSession(remember) {
  safeStorage(() => localStorage)?.setItem(REMEMBER_KEY, remember ? "1" : "0");
}

function shouldRemember() {
  return safeStorage(() => localStorage)?.getItem(REMEMBER_KEY) !== "0";
}

const sessionStore = {
  getItem(key) {
    return (
      safeStorage(() => sessionStorage)?.getItem(key) ??
      safeStorage(() => localStorage)?.getItem(key) ??
      null
    );
  },
  setItem(key, value) {
    const local = safeStorage(() => localStorage);
    const session = safeStorage(() => sessionStorage);
    if (shouldRemember()) {
      session?.removeItem(key);
      local?.setItem(key, value);
    } else {
      local?.removeItem(key);
      session?.setItem(key, value);
    }
  },
  removeItem(key) {
    safeStorage(() => localStorage)?.removeItem(key);
    safeStorage(() => sessionStorage)?.removeItem(key);
  },
};

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        storage: sessionStore,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export async function signOut() {
  await supabase?.auth.signOut();
}
