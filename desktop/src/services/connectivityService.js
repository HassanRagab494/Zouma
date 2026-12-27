const listeners = new Set();

let currentStatus = typeof navigator === "undefined" ? true : navigator.onLine;
let started = false;

function notify() {
  listeners.forEach((listener) => listener(currentStatus));
}

export const connectivityService = {
  isOnline() {
    return currentStatus;
  },

  start() {
    if (typeof window === "undefined") {
      return;
    }

    if (started) {
      return;
    }

    started = true;
    window.addEventListener("online", () => {
      currentStatus = true;
      console.info("[connectivity] online");
      notify();
    });

    window.addEventListener("offline", () => {
      currentStatus = false;
      console.info("[connectivity] offline");
      notify();
    });
  },

  subscribe(listener) {
    listeners.add(listener);
    listener(currentStatus);
    return () => listeners.delete(listener);
  },
};
