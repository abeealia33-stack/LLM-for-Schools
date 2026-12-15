export function StatTiles({ stats }: { stats: { label: string; value: string | number }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="stat-tiles">
      {stats.map((stat) => (
        <div key={stat.label} className="card text-center">
          <div className="text-2xl font-semibold">{stat.value}</div>
          <div className="text-sm text-gray-600">{stat.label}</div>
        </div>
      ))}
    </div>
  )
}
