export function LoadingSkeleton({ type = "table" }: { type?: "table" | "card" | "page" }) {
  if (type === "card") {
    return (
      <div className="p-6 bg-card rounded-xl shadow-xs border border-border animate-pulse">
        <div className="h-4 bg-muted rounded w-1/3 mb-4"></div>
        <div className="h-8 bg-muted rounded w-1/2"></div>
      </div>
    );
  }

  if (type === "page") {
    return (
      <div className="w-full space-y-6 animate-pulse">
        <div className="h-8 bg-muted rounded w-1/4"></div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <div className="h-24 bg-muted/70 rounded-xl col-span-1"></div>
          <div className="h-24 bg-muted/70 rounded-xl col-span-1"></div>
          <div className="h-24 bg-muted/70 rounded-xl col-span-1"></div>
          <div className="h-24 bg-muted/70 rounded-xl col-span-1"></div>
        </div>
        <div className="h-96 bg-card rounded-xl border border-border"></div>
      </div>
    );
  }

  return (
    <div className="w-full bg-card rounded-xl shadow-xs border border-border overflow-hidden animate-pulse">
      <div className="p-4 border-b border-border bg-muted/40 flex justify-between">
         <div className="w-64 h-9 bg-muted rounded-md"></div>
         <div className="w-24 h-9 bg-muted rounded-md"></div>
      </div>
      <div className="p-4 space-y-4">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="w-full h-12 bg-muted/60 rounded-md"></div>
        ))}
      </div>
    </div>
  );
}
