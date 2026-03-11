// ═══════════════════════════════════════════════════════════════
// VALVE.TS — Unique pont entre liquid et solid
// ═══════════════════════════════════════════════════════════════
//
// Évalue des préconditions déterministes sur les recommandations
// du LLM. Ne juge pas la qualité — vérifie la conformité.
//
// Analogie clinique : la valve est le pharmacien qui contrôle
// l'ordonnance avant de délivrer le médicament. Il ne remet pas
// en question le diagnostic — il vérifie les contre-indications.
//

import type {
  LiquidOutput,
  ToolRegistry,
  ValveConfig,
  ValveContract,
  ValveDecision,
  ValvePrecondition,
} from './types.js';

/**
 * Ordre d'évaluation des niveaux de préconditions.
 * Si un niveau échoue, les suivants ne sont pas évalués.
 * Escalade de coût : du moins engageant au plus engageant.
 */
const LEVEL_ORDER: ValvePrecondition['level'][] = [
  'structural',
  'authorization',
  'business_rule',
  'transactional',
];

/**
 * Implémentation concrète de ValveContract.
 *
 * Reçoit sa configuration et le registre par injection —
 * l'agent ne crée pas sa valve, il la reçoit.
 */
export class ValveImpl implements ValveContract {
  constructor(
    private readonly config: ValveConfig,
    private readonly registry: ToolRegistry,
  ) {}

  /** Évalue une recommandation liquid et retourne une décision déterministe. */
  async evaluate(recommendation: LiquidOutput): Promise<ValveDecision> {
    // Mode ouvert — développement et tests uniquement
    if (this.config.valveBypass) {
      return {
        status: 'authorized',
        toolName: recommendation.toolName,
        validatedArgs: recommendation.args,
      };
    }

    // Vérification structurelle intégrée : l'outil existe-t-il ?
    const tool = this.registry.get(recommendation.toolName);
    if (!tool) {
      return {
        status: 'rejected',
        reason: `Outil "${recommendation.toolName}" inconnu du registre.`,
        retryable: true,
      };
    }

    // Évaluation des préconditions par niveau croissant
    const preconditionsByLevel = this.groupByLevel(this.config.preconditions);

    for (const level of LEVEL_ORDER) {
      const preconditions = preconditionsByLevel.get(level);
      if (!preconditions) continue;

      for (const precondition of preconditions) {
        const result = await precondition.check(recommendation, this.registry);
        if (!result.passed) {
          return {
            status: 'rejected',
            reason: `[${precondition.name}] ${result.reason ?? 'Précondition échouée.'}`,
            retryable: level !== 'transactional',
          };
        }
      }
    }

    // Toutes les préconditions passent — vérifier si confirmation humaine requise
    if (tool.metadata.requiresConfirmation) {
      return {
        status: 'needs_confirmation',
        toolName: recommendation.toolName,
        args: recommendation.args,
        reason: `L'outil "${tool.name}" requiert une confirmation humaine.`,
        confirmationPrompt: `Autoriser l'exécution de "${tool.name}" ?`,
      };
    }

    /**
     * Règle structurelle du socle — non configurable, non désactivable.
     * Tout outil avec sideEffects: true et reversible: false déclenche
     * needs_confirmation, quelle que soit la spécialisation.
     * Raison : un chemin liquid→solid irréversible sans confirmation
     * n'est pas une option de configuration, c'est une violation de
     * la thèse. Voir ValveContract JSDoc.
     */
    if (tool.metadata.sideEffects && !tool.metadata.reversible) {
      return {
        status: 'needs_confirmation',
        toolName: recommendation.toolName,
        args: recommendation.args,
        reason: 'Action irréversible avec effets de bord',
        confirmationPrompt: `"${recommendation.toolName}" est irréversible. Confirmer l'exécution ?`,
      };
    }

    // Autorisé — les arguments passent tels quels, sans modification
    return {
      status: 'authorized',
      toolName: recommendation.toolName,
      validatedArgs: recommendation.args,
    };
  }

  /** Regroupe les préconditions par niveau pour évaluation ordonnée. */
  private groupByLevel(
    preconditions: ValvePrecondition[],
  ): Map<ValvePrecondition['level'], ValvePrecondition[]> {
    const grouped = new Map<ValvePrecondition['level'], ValvePrecondition[]>();
    for (const p of preconditions) {
      const group = grouped.get(p.level);
      if (group) {
        group.push(p);
      } else {
        grouped.set(p.level, [p]);
      }
    }
    return grouped;
  }
}
