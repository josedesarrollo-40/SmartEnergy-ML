// Se vuelve a montar en cada navegación: transición de entrada suave entre páginas.
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <div className="animate-in duration-300 fade-in-0 slide-in-from-bottom-1 motion-reduce:animate-none">
      {children}
    </div>
  );
}
