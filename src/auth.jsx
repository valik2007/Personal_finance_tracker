import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "./lib/supabase.js";

const AuthContext = createContext({ user: null, loading: true });

function toAppUser(authUser) {
  if (!authUser) return null;
  return {
    id: authUser.id,
    email: authUser.email,
    fullName: authUser.user_metadata?.full_name || "",
  };
}

export function AuthProvider({ children }) {
  const [state, setState] = useState({ user: null, loading: Boolean(supabase) });

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (active) setState({ user: toAppUser(data.session?.user), loading: false });
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // Keep the same object while the user is unchanged so effects keyed on it don't re-run
      // on every token refresh.
      setState((current) => {
        const next = toAppUser(session?.user);
        const same =
          current.user?.id === next?.id && current.user?.fullName === next?.fullName;
        return same && !current.loading ? current : { user: next, loading: false };
      });
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
