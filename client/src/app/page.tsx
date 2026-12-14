import HealthStatus from "./health-status";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-24 font-sans">
      <h1 className="text-3xl font-semibold">Gym App</h1>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium">Server health</h2>
        <HealthStatus />
      </section>
    </main>
  );
}
