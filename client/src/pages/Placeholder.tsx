// Stand-in for screens that later increments will build. Each names its A7 screen and spec.
export function Placeholder({ screen, spec }: { screen: string; spec: string }) {
  return (
    <div className="rounded-lg border border-dashed bg-white p-8 text-center">
      <h1 className="text-xl font-semibold">{screen}</h1>
      <p className="mt-2 text-gray-500">Not built yet — see {spec}.</p>
    </div>
  );
}
