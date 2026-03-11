// ═══════════════════════════════════════════════════════════════
// TOOL-REGISTRY.TS — Registre des composants solids
// ═══════════════════════════════════════════════════════════════
//
// Stockage pur — ce fichier ne décide de rien.
// La valve consulte le registre, le registre ne consulte personne.
//

import type { SolidComponent, ToolRegistry } from './types.js';

/**
 * Implémentation concrète du registre d'outils.
 * Map<string, SolidComponent> — même pattern que l'orchestrateur.
 */
export class ToolRegistryImpl implements ToolRegistry {
  private tools = new Map<string, SolidComponent>();

  /** Enregistre un composant solid. Avertit si le nom est déjà pris. */
  register(tool: SolidComponent): void {
    if (this.tools.has(tool.name)) {
      console.warn(`[ToolRegistry] outil "${tool.name}" déjà enregistré — écrasement.`);
    }
    this.tools.set(tool.name, tool);
  }

  /** Retourne le composant solid correspondant, ou undefined. */
  get(name: string): SolidComponent | undefined {
    return this.tools.get(name);
  }

  /** Vérifie si un composant solid est enregistré sous ce nom. */
  has(name: string): boolean {
    return this.tools.has(name);
  }

  /** Retourne un tableau stable de tous les composants enregistrés. */
  list(): SolidComponent[] {
    return Array.from(this.tools.values());
  }
}
