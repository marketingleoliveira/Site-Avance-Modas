import { useEffect, useState } from "react";
import { Users } from "lucide-react";

const STORAGE_KEY = "avance-online-counter-v1";
const UPDATE_INTERVAL = 5 * 60 * 1000;
const MAX_USERS = 56;

const HOURLY_VALUES = [
  5, 5, 5, 5, 5, 5, 5,
  15, 25,
  40, 40, 40, 40, 40, 40, 40, 40, 40,
  20, 20, 20, 20, 20, 20,
];

type CounterData = {
  value: number;
  timestamp: number;
};

let memoryCache: CounterData | null = null;

function getScheduledValue(): number {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date())
  );

  return Math.min(MAX_USERS, HOURLY_VALUES[hour] ?? 5);
}

function getStableValue(): number {
  const now = Date.now();
  let cached = memoryCache;

  try {
    const stored = localStorage.getItem(STORAGE_KEY);

    if (stored) {
      cached = JSON.parse(stored);
    }
  } catch {
    // Fallback em memória.
  }

  if (
    cached &&
    Number.isInteger(cached.value) &&
    cached.value >= 0 &&
    cached.value <= MAX_USERS &&
    Number.isFinite(cached.timestamp) &&
    cached.timestamp <= now &&
    now - cached.timestamp < UPDATE_INTERVAL
  ) {
    return cached.value;
  }

  const next: CounterData = {
    value: getScheduledValue(),
    timestamp: now,
  };

  memoryCache = next;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Continua funcionando sem localStorage.
  }

  return next.value;
}

export function OnlineUsersCounter() {
  const [onlineUsers, setOnlineUsers] = useState(getStableValue);

  useEffect(() => {
    const update = () => setOnlineUsers(getStableValue());

    update();

    const timer = window.setInterval(update, 15000);

    window.addEventListener("focus", update);
    window.addEventListener("storage", update);
    document.addEventListener("visibilitychange", update);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
      window.removeEventListener("storage", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return (
    <div className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-2.5 py-1 shadow-sm">
      <Users className="h-3.5 w-3.5 text-gray-500" />

      <span className="h-1.5 w-1.5 rounded-full bg-green-500" />

      <span className="whitespace-nowrap text-[11px] leading-none text-gray-700">
        <strong className="font-bold">{onlineUsers}</strong>
        {" Online agora"}
      </span>
    </div>
  );
}

export default OnlineUsersCounter;
