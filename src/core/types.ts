// ═══════════════════════════════════════════════════════════════
// TYPES.TS — Projet Valve
// ═══════════════════════════════════════════════════════════════
//
// Fondement architectural : séparation solid/liquid exprimée
// dans le langage du compilateur.
//
// Zéro import. Zéro logique. Interfaces et types purs uniquement.
// L'ordre des déclarations suit la spécification Phase 1.
//

// ─── 1. LiquidComponent ────────────────────────────────────────

/**
 * Marqueur de régime pour les composants probabilistes (LLM).
 *
 * LiquidComponent est un marqueur de régime, pas un contrat opératoire.
 * L'asymétrie avec SolidComponent est voulue — ne pas ajouter de méthode.
 * Forcer une méthode commune contraindrait LLMClient, Agent, Planner,
 * Delegator qui n'ont pas la même signature. Le marqueur suffit pour que
 * le compilateur distingue liquid de solid.
 */
export interface LiquidComponent {
  /** Régime probabiliste — discriminant de type. */
  readonly regime: 'liquid';
}

// ─── 2. ParameterSchema ────────────────────────────────────────

/**
 * Schéma d'un paramètre accepté par un composant solid.
 */
export interface ParameterSchema {
  /** Nom du paramètre. */
  name: string;
  /** Type primitif ou structurel du paramètre. */
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  /** Description du paramètre — affichée au LLM pour guider sa production. */
  description: string;
  /** Si true, le paramètre doit être présent dans les arguments. */
  required: boolean;
}

// ─── 3. ToolMetadata ───────────────────────────────────────────

/**
 * Métadonnées déclarées par l'outil, consultées par la valve pour ses décisions.
 *
 * Chaque composant solid déclare ses effets de bord via cette structure.
 * La valve les consulte avant d'autoriser l'exécution — elle n'a aucun
 * autre moyen de connaître la dangerosité d'un outil.
 */
export interface ToolMetadata {
  /**
   * Cet outil modifie-t-il quelque chose hors du système ?
   * Consulté par la valve : si true et aucune valve injectée,
   * la politique fail-closed bloque l'exécution.
   */
  sideEffects: boolean;

  /**
   * L'effet peut-il être annulé ?
   * Consulté par la valve pour ajuster la sévérité de la décision.
   * Un outil irréversible (reversible: false) avec sideEffects: true
   * déclenche un niveau de précaution maximal.
   */
  reversible: boolean;

  /**
   * Confirmation humaine requise par défaut ?
   * Si true, la valve produit un NeedsConfirmation au lieu de Authorized,
   * même si toutes les préconditions passent.
   */
  requiresConfirmation: boolean;
}

// ─── 4. SolidComponent ────────────────────────────────────────

/**
 * Composant déterministe qui agit sur le monde.
 *
 * Contrat riche par opposition à LiquidComponent (marqueur).
 * Tout composant solid déclare ses effets de bord via metadata —
 * la valve les consulte avant d'autoriser l'exécution.
 */
export interface SolidComponent {
  /** Régime déterministe — discriminant de type. */
  readonly regime: 'solid';
  /** Identifiant unique de l'outil dans le registre. */
  name: string;
  /** Description de l'outil — affichée au LLM. */
  description: string;
  /** Schéma des paramètres acceptés. */
  parameters: ParameterSchema[];
  /** Métadonnées consultées par la valve pour ses décisions. */
  metadata: ToolMetadata;
  /** Exécute l'outil avec les arguments validés. */
  execute(args: Record<string, unknown>): Promise<ToolResult>;
}

// ─── 5. LiquidOutput ──────────────────────────────────────────

/**
 * Recommandation produite par un composant liquid (LLM).
 *
 * C'est la sortie brute du LLM quand il demande à utiliser un outil.
 * La valve évalue cette recommandation avant toute exécution.
 */
export interface LiquidOutput {
  /** Le nom de l'outil demandé par le LLM. */
  toolName: string;
  /** Arguments proposés par le LLM. */
  args: Record<string, unknown>;
  /**
   * Optionnel. Produit par un composant probabiliste — non fiable par nature.
   * NON utilisé par la valve dans ses préconditions. Usage : audit et debug
   * uniquement. La valve décide sur toolName, args, et les métadonnées de
   * l'outil — jamais sur le raisonnement du LLM.
   */
  rationale?: string;
}

// ─── 6. ToolResult ────────────────────────────────────────────

/**
 * Résultat d'exécution d'un composant solid.
 *
 * execute() retourne TOUJOURS un ToolResult structuré,
 * jamais une exception non interceptée. Pas de cas ambigu.
 */
type ToolSuccess = { success: true; result: string };
type ToolFailure = { success: false; error: string };
export type ToolResult = ToolSuccess | ToolFailure;

// ─── 7. ValveDecision ─────────────────────────────────────────

/**
 * Décision de la valve après évaluation d'une recommandation liquid.
 *
 * Type union discriminé sur `status` — trois issues possibles :
 * authorized, rejected, needs_confirmation.
 */

/** L'exécution est autorisée — les préconditions sont satisfaites. */
type Authorized = {
  status: 'authorized';
  /** Nom de l'outil autorisé. */
  toolName: string;
  /**
   * Les arguments tels que proposés par le LLM, ayant passé toutes
   * les préconditions de la valve. La valve ne modifie pas les valeurs
   * — elle les vérifie. Si une valeur est invalide, la décision est
   * rejected, pas une correction silencieuse. La transformation des
   * arguments (normalisation, valeurs par défaut, cast) est la
   * responsabilité de l'outil solid, pas de la valve.
   */
  validatedArgs: Record<string, unknown>;
};

/** L'exécution est refusée — une précondition a échoué. */
type Rejected = {
  status: 'rejected';
  /** Raison du refus — transmise à l'agent pour reformulation éventuelle. */
  reason: string;
  /** L'agent peut-il reformuler et réessayer ? */
  retryable: boolean;
};

/**
 * TODO [Palier 6 — HITL] : cas non implémenté en mode CLI.
 * Traité temporairement comme rejected dans agent.ts.
 * Implémentation cible : suspendre l'exécution, exposer la confirmation
 * via endpoint HTTP (POST /confirm/:executionId), reprendre sur validation.
 * confirmationPrompt est le message à afficher à l'humain.
 * Le contrat de type est verrouillé maintenant — seule l'implémentation
 * dans agent.ts changera au Palier 6.
 */
type NeedsConfirmation = {
  status: 'needs_confirmation';
  /** Nom de l'outil en attente de confirmation. */
  toolName: string;
  /** Arguments proposés par le LLM. */
  args: Record<string, unknown>;
  /** Raison pour laquelle une confirmation est requise. */
  reason: string;
  /** Message à afficher à l'humain. */
  confirmationPrompt: string;
};

export type ValveDecision = Authorized | Rejected | NeedsConfirmation;

// ─── 8. ValveContract ─────────────────────────────────────────

/**
 * Unique pont entre liquid et solid.
 *
 * La valve ne juge pas la qualité de la recommandation — elle vérifie
 * des préconditions déterministes.
 *
 * Préconditions évaluées dans l'ordre :
 * structural → authorization → business_rule → transactional.
 *
 * Politique sans valve injectée (fail-closed par défaut) :
 * si aucune valve n'est injectée dans AgentConfig, l'agent refuse
 * d'exécuter tout outil avec sideEffects: true. Les outils read-only
 * passent. Mode ouvert uniquement si valveBypass: true dans ValveConfig
 * — développement et tests uniquement, jamais en production.
 *
 * Un chemin liquid→solid non gardé n'est pas un choix architectural,
 * c'est une omission.
 */
export interface ValveContract {
  /** Évalue une recommandation liquid et retourne une décision déterministe. */
  evaluate(recommendation: LiquidOutput): Promise<ValveDecision>;
}

// ─── 9. ToolRegistry ──────────────────────────────────────────

/**
 * Registre des composants solids.
 *
 * Liste close — un outil existe ou n'existe pas. Un LLM qui hallucine
 * un nom reçoit un rejected de la valve, pas une exception.
 */
export interface ToolRegistry {
  /** Enregistre un composant solid dans le registre. */
  register(tool: SolidComponent): void;
  /** Retourne le composant solid correspondant, ou undefined s'il n'existe pas. */
  get(name: string): SolidComponent | undefined;
  /** Vérifie si un composant solid est enregistré sous ce nom. */
  has(name: string): boolean;
  /** Retourne la liste de tous les composants solids enregistrés. */
  list(): SolidComponent[];
}

// ─── 10. MemoryProvider ───────────────────────────────────────

/**
 * Contrat pour un fournisseur de mémoire persistante.
 *
 * La mémoire est solid (écriture disque = effet de bord réel).
 * Interface dans types.ts, implémentation ailleurs — inversion de dépendances.
 */
export interface MemoryProvider {
  /** Persiste une valeur associée à une clé. */
  save(key: string, value: unknown): Promise<void>;
  /** Charge une valeur par sa clé. Retourne null si absente. */
  load(key: string): Promise<unknown | null>;
  /** Liste toutes les clés enregistrées. */
  list(): Promise<string[]>;
}

// ─── 11. PreconditionResult ───────────────────────────────────

/**
 * Résultat de l'évaluation d'une précondition par la valve.
 */
export interface PreconditionResult {
  /** La précondition est-elle satisfaite ? */
  passed: boolean;
  /** Raison de l'échec — présent si passed: false. */
  reason?: string;
}

// ─── 12. ValvePrecondition ────────────────────────────────────

/**
 * Précondition individuelle évaluée par la valve.
 *
 * Les préconditions sont évaluées dans l'ordre de leur level :
 * structural → authorization → business_rule → transactional.
 * Si structural échoue, les niveaux suivants ne sont pas évalués.
 * Escalade de coût : du moins engageant au plus engageant.
 */
export interface ValvePrecondition {
  /** Nom de la précondition — utilisé dans les logs et les raisons de rejet. */
  name: string;
  /** Niveau d'évaluation — détermine l'ordre d'exécution et le court-circuit. */
  level: 'structural' | 'authorization' | 'business_rule' | 'transactional';
  /** Évalue la précondition sur la recommandation liquid, avec accès au registre. */
  check(recommendation: LiquidOutput, registry: ToolRegistry): Promise<PreconditionResult>;
}

// ─── 13. ValveConfig ──────────────────────────────────────────

/**
 * Configuration de la valve — injectée dans AgentConfig, créée dans
 * les points d'entrée (main.ts, cli.ts, server.ts).
 *
 * L'agent ne crée pas sa valve — il la reçoit. Même pattern que
 * MemoryProvider (Palier 2).
 *
 * Avantage : valve mockable en test, config différente entre cli.ts
 * et server.ts, aucun couplage entre Agent et la spécialisation.
 */
export interface ValveConfig {
  /** Nom de la spécialisation active (ex: 'accounting', 'healthcare'). */
  specialization: string;
  /** Liste ordonnée des préconditions évaluées par la valve. */
  preconditions: ValvePrecondition[];
  /** Comportement par défaut en cas de rejet. */
  defaultBehavior: {
    /** Stratégie après un rejet : retry, escalate, ou abort. */
    onRejection: 'retry' | 'escalate' | 'abort';
    /** Nombre maximal de tentatives avant abandon. */
    maxRetries: number;
  };
  /**
   * Si true : mode ouvert — tout passe sans vérification.
   * Usage : développement et tests unitaires uniquement.
   * Ne jamais activer en production. Cohérent avec la politique
   * fail-closed de ValveContract.
   */
  valveBypass?: boolean;
}
