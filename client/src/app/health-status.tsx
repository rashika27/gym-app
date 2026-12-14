"use client";

import { useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

type Health = { status: string; timestamp: string };

export default function HealthStatus() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/health`)
      .then((res) => {
        if (!res.ok) throw new Error(`Server responded with ${res.status}`);
        return res.json() as Promise<Health>;
      })
      .then(setHealth)
      .catch((err: Error) => setError(err.message));
  }, []);

  if (error) {
    return <p className="text-red-600">Could not reach the server: {error}</p>;
  }

  if (!health) {
    return <p className="text-zinc-500">Checking server…</p>;
  }

  return (
    <pre className="rounded-lg bg-zinc-100 p-4 text-sm dark:bg-zinc-900">
      {JSON.stringify(health, null, 2)}
    </pre>
  );
}
