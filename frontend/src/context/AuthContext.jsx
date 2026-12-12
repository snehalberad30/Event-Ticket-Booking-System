import { createContext, useContext, useEffect, useState } from "react";
import { authApi } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("eventhub_user");
    return saved ? JSON.parse(saved) : null;
  });
  const [token, setToken] = useState(() => localStorage.getItem("eventhub_token"));
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem("eventhub_token")));

  useEffect(() => {
    let active = true;
    async function verifySession() {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const profile = await authApi.me();
        if (active) {
          setUser(profile);
          localStorage.setItem("eventhub_user", JSON.stringify(profile));
        }
      } catch {
        if (active) {
          localStorage.removeItem("eventhub_token");
          localStorage.removeItem("eventhub_user");
          setToken(null);
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    verifySession();
    return () => {
      active = false;
    };
  }, [token]);

  const login = async (email, password) => {
    const data = await authApi.login({ email, password });
    localStorage.setItem("eventhub_token", data.access_token);
    localStorage.setItem("eventhub_user", JSON.stringify(data.user));
    setToken(data.access_token);
    setUser(data.user);
    return data.user;
  };

  const register = async (name, email, password) => {
    return authApi.register({ name, email, password });
  };

  const logout = () => {
    localStorage.removeItem("eventhub_token");
    localStorage.removeItem("eventhub_user");
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
