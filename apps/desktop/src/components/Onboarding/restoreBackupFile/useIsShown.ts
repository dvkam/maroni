import { useEffect, useRef } from "react";

/**
 * Whether the step is still on screen, read when a submission that started on it goes on after
 * an await. Back and Close stay active while a backup file is read, decrypted and checked; a
 * restore whose step was left by then stops before it writes anything or reloads the app.
 */
export const useIsShown = () => {
  const isShown = useRef(false);
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);
  return () => isShown.current;
};
