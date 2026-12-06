import { createContext, useContext } from "react";

// Holds the logged-in user (or null). App.jsx fills it.
export const UserContext = createContext(null);

// Any component can call useUser() to read it.
export function useUser() {
  return useContext(UserContext);
}