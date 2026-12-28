import { BarChart3, FileText, Gauge, LayoutDashboard, Zap } from "lucide-react";

export const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/lecturas", label: "Lecturas", icon: Gauge },
  { href: "/tarifas", label: "Tarifas", icon: Zap },
  { href: "/analitica", label: "Analítica", icon: BarChart3 },
  { href: "/facturas", label: "Facturas", icon: FileText },
] as const;
