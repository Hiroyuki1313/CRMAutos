import { Home, ClipboardList, Users, HandCoins, Car, BarChart3, PieChart, LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/**
 * @name NavigationConfig
 * @description Centralized configuration for the app's navigation.
 * Implements role-based visibility rules (RBAC).
 * Following SRP: Only handles the metadata and filtering of navigation items.
 */
export const allNavItems: NavItem[] = [
  { href: "/inicio", label: "Inicio", icon: Home },
  { href: "/avaluos", label: "Avalúos", icon: ClipboardList },
  { href: "/clientes", label: "Directorio", icon: Users },
  { href: "/apartados", label: "Seguimientos", icon: HandCoins },
  { href: "/ventas", label: "Ventas", icon: BarChart3 },
  { href: "/", label: "Inventario", icon: Car },
];

/**
 * Filters the navigation items based on the user's role.
 * @param role The user's role (e.g., 'director', 'vendedor').
 * @returns An array of visible NavItems.
 */
export function getNavItemsForRole(role?: string): NavItem[] {
  return allNavItems.filter((item) => {
    // Directorio restricted to manager/director
    if (item.href === "/clientes" && !['director', 'gerente'].includes(role || '')) return false;

    // Ventas restricted to director and gerente
    if (item.href === "/ventas" && !['director', 'gerente'].includes(role || '')) return false;

    // Business Rule: 'Avalúos' is restricted for 'vendedor'
    if (item.href === "/avaluos" && role === "vendedor") return false;

    return true;
  });
}
